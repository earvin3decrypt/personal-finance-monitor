import { db } from "@/db";
import { accountTransfers, accounts, expenses } from "@/db/schema";
import { alias } from "drizzle-orm/sqlite-core";
import { desc, eq } from "drizzle-orm";
import { todayISO } from "@/lib/format";

export type AccountLineMetrics = {
  change30dAmount: number;
  change30dPercent: number | null;
  lastActivityDate: string | null;
};

export type AccountActivityRow = {
  id: string;
  kind: "transfer-in" | "transfer-out";
  label: string;
  amount: number;
  currency: string;
  date: string;
};

function daysAgoISO(days: number, today = todayISO()): string {
  const d = new Date(`${today}T00:00:00`);
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function maxDate(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a >= b ? a : b;
}

/**
 * Per-account 30-day balance change (amount + %) and last activity date.
 * Change is reconstructed from expenses + transfers over the last 30 days.
 * Last activity is the latest expense/transfer date, falling back to updatedAt.
 */
export function getAccountLineMetrics(
  accountRows: { id: number; balance: number; updatedAt: string }[],
  daysBack = 30,
): Map<number, AccountLineMetrics> {
  const result = new Map<number, AccountLineMetrics>();
  for (const a of accountRows) {
    result.set(a.id, {
      change30dAmount: 0,
      change30dPercent: null,
      lastActivityDate: a.updatedAt.slice(0, 10),
    });
  }
  if (accountRows.length === 0) return result;

  const startDate = daysAgoISO(daysBack);
  const netChange = new Map<number, number>();

  const expenseRows = db
    .select({
      accountId: expenses.accountId,
      amount: expenses.amount,
      type: expenses.type,
      date: expenses.date,
    })
    .from(expenses)
    .all();

  for (const row of expenseRows) {
    const metrics = result.get(row.accountId);
    if (!metrics) continue;

    metrics.lastActivityDate = maxDate(metrics.lastActivityDate, row.date);

    if (row.date >= startDate) {
      const signed = row.type === "income" ? row.amount : -row.amount;
      netChange.set(row.accountId, (netChange.get(row.accountId) ?? 0) + signed);
    }
  }

  const transferRows = db
    .select({
      fromAccountId: accountTransfers.fromAccountId,
      toAccountId: accountTransfers.toAccountId,
      sentAmount: accountTransfers.sentAmount,
      receivedAmount: accountTransfers.receivedAmount,
      date: accountTransfers.date,
    })
    .from(accountTransfers)
    .all();

  for (const row of transferRows) {
    const fromMetrics = result.get(row.fromAccountId);
    const toMetrics = result.get(row.toAccountId);
    if (fromMetrics) {
      fromMetrics.lastActivityDate = maxDate(
        fromMetrics.lastActivityDate,
        row.date,
      );
    }
    if (toMetrics) {
      toMetrics.lastActivityDate = maxDate(toMetrics.lastActivityDate, row.date);
    }

    if (row.date >= startDate) {
      if (result.has(row.fromAccountId)) {
        netChange.set(
          row.fromAccountId,
          (netChange.get(row.fromAccountId) ?? 0) - row.sentAmount,
        );
      }
      if (result.has(row.toAccountId)) {
        netChange.set(
          row.toAccountId,
          (netChange.get(row.toAccountId) ?? 0) + row.receivedAmount,
        );
      }
    }
  }

  // Interest credits are logged as expenses (income), so already covered.

  for (const a of accountRows) {
    const change = netChange.get(a.id) ?? 0;
    const pastBalance = a.balance - change;
    const metrics = result.get(a.id)!;
    metrics.change30dAmount = change;

    if (Math.abs(pastBalance) < 0.005) {
      metrics.change30dPercent =
        Math.abs(a.balance) < 0.005 ? 0 : null;
    } else {
      metrics.change30dPercent = (change / Math.abs(pastBalance)) * 100;
    }
  }

  return result;
}

/** Convenience when you only need metrics for all accounts in the DB. */
export function getAllAccountLineMetrics(daysBack = 30) {
  const rows = db
    .select({
      id: accounts.id,
      balance: accounts.balance,
      updatedAt: accounts.updatedAt,
    })
    .from(accounts)
    .all();
  return getAccountLineMetrics(rows, daysBack);
}

/**
 * Recent transfers for each account, newest first.
 * Expenses and income are not included — those live on the Expenses page.
 */
export function getRecentAccountActivity(
  accountIds: number[],
  limit = 3,
): Record<number, AccountActivityRow[]> {
  const byAccount: Record<number, AccountActivityRow[]> = {};
  for (const id of accountIds) byAccount[id] = [];
  if (accountIds.length === 0) return byAccount;

  const idSet = new Set(accountIds);

  const fromAccounts = alias(accounts, "from_accounts");
  const toAccounts = alias(accounts, "to_accounts");

  const transferRows = db
    .select({
      id: accountTransfers.id,
      fromAccountId: accountTransfers.fromAccountId,
      toAccountId: accountTransfers.toAccountId,
      fromAccountName: fromAccounts.name,
      toAccountName: toAccounts.name,
      sentAmount: accountTransfers.sentAmount,
      sentCurrency: accountTransfers.sentCurrency,
      receivedAmount: accountTransfers.receivedAmount,
      receivedCurrency: accountTransfers.receivedCurrency,
      date: accountTransfers.date,
      note: accountTransfers.note,
    })
    .from(accountTransfers)
    .innerJoin(
      fromAccounts,
      eq(accountTransfers.fromAccountId, fromAccounts.id),
    )
    .innerJoin(toAccounts, eq(accountTransfers.toAccountId, toAccounts.id))
    .orderBy(desc(accountTransfers.date), desc(accountTransfers.id))
    .all();

  for (const row of transferRows) {
    if (idSet.has(row.fromAccountId)) {
      byAccount[row.fromAccountId]!.push({
        id: `tr-out-${row.id}`,
        kind: "transfer-out",
        label: row.note?.trim() || `To ${row.toAccountName}`,
        amount: -row.sentAmount,
        currency: row.sentCurrency,
        date: row.date,
      });
    }
    if (idSet.has(row.toAccountId)) {
      byAccount[row.toAccountId]!.push({
        id: `tr-in-${row.id}`,
        kind: "transfer-in",
        label: row.note?.trim() || `From ${row.fromAccountName}`,
        amount: row.receivedAmount,
        currency: row.receivedCurrency,
        date: row.date,
      });
    }
  }

  for (const id of accountIds) {
    byAccount[id]!.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.id.localeCompare(a.id);
    });
    byAccount[id] = byAccount[id]!.slice(0, limit);
  }

  return byAccount;
}
