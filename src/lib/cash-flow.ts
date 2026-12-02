import { db } from "@/db";
import { accounts, accountTransfers, categories, expenses } from "@/db/schema";
import { and, eq, gte, lte } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { convertToBase, getFxRates } from "@/lib/fx";
import { formatMonthLong, localTodayISO } from "@/lib/format";
import { getBaseCurrency } from "@/lib/settings";

export type CashFlowRange = "1M" | "3M" | "12M";

export type CashFlowNode = {
  id: string;
  name: string;
  color: string;
  amount: number;
  kind: "income" | "reserve" | "expense" | "savings";
};

export type CashFlowPeriodData = {
  range: CashFlowRange;
  periodLabel: string;
  totalIncome: number;
  totalExpense: number;
  totalSavingsContrib: number;
  netCashFlow: number;
  totalFlow: number;
  sources: CashFlowNode[];
  targets: CashFlowNode[];
};

export type DashboardCashFlow = {
  baseCurrency: string;
  defaultRange: CashFlowRange;
  periods: Record<CashFlowRange, CashFlowPeriodData>;
};

const SOURCE_FALLBACK_COLORS = [
  "#0f766e",
  "#3b82f6",
  "#6366f1",
  "#0ea5e9",
  "#8b5cf6",
];

const RESERVE_COLOR = "#64748b";
const SAVINGS_COLOR = "#22c55e";
const RETAINED_COLOR = "#10b981";
const OTHER_COLOR = "#64748b";
const DOMINANT_DESC_SHARE = 0.8;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

type ConvertedOp = {
  date: string;
  type: string;
  categoryId: number;
  name: string;
  color: string;
  amountBase: number;
  description: string | null;
};

type SavingsTransferRow = {
  date: string;
  /** Positive = into savings, negative = out of savings. */
  amountBase: number;
};

type IncomeGroup = {
  name: string;
  color: string;
  amount: number;
  byDescription: Map<string, number>;
};

function dominantDescription(group: IncomeGroup): string {
  let bestLabel = group.name;
  let bestAmount = 0;
  for (const [label, amount] of group.byDescription) {
    if (amount > bestAmount) {
      bestAmount = amount;
      bestLabel = label;
    }
  }
  if (group.amount > 0 && bestAmount / group.amount >= DOMINANT_DESC_SHARE) {
    return bestLabel;
  }
  return group.name;
}

function buildPeriodData(
  range: CashFlowRange,
  startDate: string,
  periodLabel: string,
  ops: ConvertedOp[],
  savingsTransfers: SavingsTransferRow[],
): CashFlowPeriodData {
  const incomeMap = new Map<number, IncomeGroup>();
  const expenseMap = new Map<
    number,
    { name: string; color: string; amount: number }
  >();

  for (const op of ops) {
    if (op.date < startDate) continue;
    if (op.type === "income") {
      const cur = incomeMap.get(op.categoryId) ?? {
        name: op.name,
        color: op.color,
        amount: 0,
        byDescription: new Map<string, number>(),
      };
      cur.amount += op.amountBase;
      const desc = op.description?.trim() || op.name;
      cur.byDescription.set(
        desc,
        (cur.byDescription.get(desc) ?? 0) + op.amountBase,
      );
      incomeMap.set(op.categoryId, cur);
    } else {
      const cur = expenseMap.get(op.categoryId) ?? {
        name: op.name,
        color: op.color,
        amount: 0,
      };
      cur.amount += op.amountBase;
      expenseMap.set(op.categoryId, cur);
    }
  }

  // Refunds: income in a category that also has spending is netted against
  // that spending when the refund total is <= spending. Real income (e.g.
  // salary filed under Bank) stays as income when it exceeds spending.
  for (const [categoryId, income] of [...incomeMap.entries()]) {
    const expense = expenseMap.get(categoryId);
    if (!expense || income.amount > expense.amount) continue;
    expense.amount = round2(expense.amount - income.amount);
    if (expense.amount < 0.01) expenseMap.delete(categoryId);
    else expenseMap.set(categoryId, expense);
    incomeMap.delete(categoryId);
  }

  let totalIncome = 0;
  for (const group of incomeMap.values()) totalIncome += group.amount;
  let totalExpense = 0;
  for (const group of expenseMap.values()) totalExpense += group.amount;

  let netSavingsTransfers = 0;
  for (const row of savingsTransfers) {
    if (row.date < startDate) continue;
    netSavingsTransfers += row.amountBase;
  }

  totalIncome = round2(totalIncome);
  totalExpense = round2(totalExpense);
  netSavingsTransfers = round2(netSavingsTransfers);
  const totalSavingsContrib = Math.max(0, netSavingsTransfers);

  const sortedIncomes = [...incomeMap.entries()]
    .map(([id, v]) => ({
      id: `inc-${id}`,
      name: dominantDescription(v),
      color: v.color,
      amount: round2(v.amount),
    }))
    .filter((n) => n.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const usedSourceColors = new Set<string>();
  let fallbackIdx = 0;
  const pickDistinctSourceColor = (preferred: string): string => {
    const normalized = preferred.toLowerCase();
    if (!usedSourceColors.has(normalized)) {
      usedSourceColors.add(normalized);
      return preferred;
    }
    while (fallbackIdx < SOURCE_FALLBACK_COLORS.length) {
      const candidate = SOURCE_FALLBACK_COLORS[fallbackIdx++];
      if (!usedSourceColors.has(candidate)) {
        usedSourceColors.add(candidate);
        return candidate;
      }
    }
    return preferred;
  };

  const MAX_SOURCES = 4;
  const sources: CashFlowNode[] = sortedIncomes
    .slice(0, MAX_SOURCES)
    .map((n) => ({
      id: n.id,
      name: n.name,
      color: pickDistinctSourceColor(n.color),
      amount: n.amount,
      kind: "income" as const,
    }));

  if (sortedIncomes.length > MAX_SOURCES) {
    const otherAmount = round2(
      sortedIncomes.slice(MAX_SOURCES).reduce((sum, n) => sum + n.amount, 0),
    );
    if (otherAmount > 0) {
      sources.push({
        id: "inc-other",
        name: "Other income",
        color: pickDistinctSourceColor(OTHER_COLOR),
        amount: otherAmount,
        kind: "income",
      });
    }
  }

  const sortedExpenses = [...expenseMap.entries()]
    .map(([id, v]) => ({
      id: `exp-${id}`,
      name: v.name,
      color: v.color,
      amount: round2(v.amount),
    }))
    .filter((n) => n.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const MAX_EXPENSE_TARGETS = 5;
  const targets: CashFlowNode[] = sortedExpenses
    .slice(0, MAX_EXPENSE_TARGETS)
    .map((n) => ({
      id: n.id,
      name: n.name,
      color: n.color,
      amount: n.amount,
      kind: "expense" as const,
    }));

  if (sortedExpenses.length > MAX_EXPENSE_TARGETS) {
    const otherExp = round2(
      sortedExpenses
        .slice(MAX_EXPENSE_TARGETS)
        .reduce((sum, n) => sum + n.amount, 0),
    );
    if (otherExp > 0) {
      targets.push({
        id: "exp-other",
        name: "Other",
        color: OTHER_COLOR,
        amount: otherExp,
        kind: "expense",
      });
    }
  }

  if (totalSavingsContrib > 0) {
    targets.push({
      id: "sav-contrib",
      name: "Savings",
      color: SAVINGS_COLOR,
      amount: totalSavingsContrib,
      kind: "savings",
    });
  } else if (netSavingsTransfers < -0.01) {
    sources.push({
      id: "src-from-savings",
      name: "From savings",
      color: pickDistinctSourceColor(RESERVE_COLOR),
      amount: round2(-netSavingsTransfers),
      kind: "reserve",
    });
  }

  const recordedOutflow = round2(totalExpense + totalSavingsContrib);
  if (totalIncome > recordedOutflow && totalIncome > 0) {
    const retained = round2(totalIncome - recordedOutflow);
    if (retained >= 0.01) {
      targets.push({
        id: "sav-retained",
        name: totalSavingsContrib > 0 ? "Net surplus" : "Savings",
        color: totalSavingsContrib > 0 ? RETAINED_COLOR : SAVINGS_COLOR,
        amount: retained,
        kind: "savings",
      });
    }
  } else if (recordedOutflow > totalIncome && recordedOutflow > 0) {
    const deficit = round2(recordedOutflow - totalIncome);
    if (deficit >= 0.01) {
      sources.push({
        id: "src-reserves",
        name: "Cash reserves",
        color: pickDistinctSourceColor(RESERVE_COLOR),
        amount: deficit,
        kind: "reserve",
      });
    }
  }

  const totalFlow = round2(
    Math.max(
      sources.reduce((s, n) => s + n.amount, 0),
      targets.reduce((s, n) => s + n.amount, 0),
    ),
  );

  return {
    range,
    periodLabel,
    totalIncome,
    totalExpense,
    totalSavingsContrib,
    netCashFlow: round2(totalIncome - totalExpense),
    totalFlow,
    sources,
    targets,
  };
}

export async function getDashboardCashFlow(): Promise<DashboardCashFlow> {
  const baseCurrency = await getBaseCurrency();
  const fx = await getFxRates(baseCurrency);
  const today = localTodayISO();
  const currentMonth = today.slice(0, 7);

  const start1M = `${currentMonth}-01`;
  const start3M = `${shiftMonth(currentMonth, -2)}-01`;
  const start12M = `${shiftMonth(currentMonth, -11)}-01`;

  const allCats = db.select().from(categories).all();
  const catById = new Map(allCats.map((c) => [c.id, c]));

  const rawExpenses = db
    .select({
      amount: expenses.amount,
      currency: expenses.currency,
      date: expenses.date,
      type: expenses.type,
      description: expenses.description,
      categoryId: expenses.categoryId,
      categoryName: categories.name,
      categoryColor: categories.color,
      categoryParentId: categories.parentId,
    })
    .from(expenses)
    .innerJoin(categories, eq(expenses.categoryId, categories.id))
    .where(and(gte(expenses.date, start12M), lte(expenses.date, today)))
    .all();

  const ops: ConvertedOp[] = [];
  for (const row of rawExpenses) {
    const amountBase = await convertToBase(
      row.amount,
      row.currency,
      baseCurrency,
      fx,
    );
    if (amountBase <= 0) continue;
    const parent =
      row.categoryParentId != null ? catById.get(row.categoryParentId) : undefined;
    ops.push({
      date: row.date,
      type: row.type,
      categoryId: parent?.id ?? row.categoryId,
      name: parent?.name ?? row.categoryName,
      color: parent?.color ?? row.categoryColor,
      amountBase,
      description: row.description,
    });
  }

  const fromAccounts = alias(accounts, "from_accounts");
  const toAccounts = alias(accounts, "to_accounts");

  const rawTransfers = db
    .select({
      date: accountTransfers.date,
      sentAmount: accountTransfers.sentAmount,
      sentCurrency: accountTransfers.sentCurrency,
      receivedAmount: accountTransfers.receivedAmount,
      receivedCurrency: accountTransfers.receivedCurrency,
      fromType: fromAccounts.type,
      toType: toAccounts.type,
    })
    .from(accountTransfers)
    .innerJoin(
      fromAccounts,
      eq(accountTransfers.fromAccountId, fromAccounts.id),
    )
    .innerJoin(toAccounts, eq(accountTransfers.toAccountId, toAccounts.id))
    .where(
      and(
        gte(accountTransfers.date, start12M),
        lte(accountTransfers.date, today),
      ),
    )
    .all();

  const savingsTransfers: SavingsTransferRow[] = [];
  for (const row of rawTransfers) {
    const fromSavings = row.fromType === "savings";
    const toSavings = row.toType === "savings";
    if (fromSavings === toSavings) continue;

    if (toSavings && !fromSavings) {
      const amountBase = await convertToBase(
        row.sentAmount,
        row.sentCurrency,
        baseCurrency,
        fx,
      );
      if (amountBase > 0) {
        savingsTransfers.push({ date: row.date, amountBase });
      }
    } else if (fromSavings && !toSavings) {
      const amountBase = await convertToBase(
        row.receivedAmount,
        row.receivedCurrency,
        baseCurrency,
        fx,
      );
      if (amountBase > 0) {
        savingsTransfers.push({ date: row.date, amountBase: -amountBase });
      }
    }
  }

  const periods: Record<CashFlowRange, CashFlowPeriodData> = {
    "1M": buildPeriodData(
      "1M",
      start1M,
      formatMonthLong(currentMonth),
      ops,
      savingsTransfers,
    ),
    "3M": buildPeriodData(
      "3M",
      start3M,
      "Last 3 months",
      ops,
      savingsTransfers,
    ),
    "12M": buildPeriodData(
      "12M",
      start12M,
      "Last 12 months",
      ops,
      savingsTransfers,
    ),
  };

  const order: CashFlowRange[] = ["1M", "3M", "12M"];
  const defaultRange =
    order.find((r) => periods[r].totalIncome > 0 && periods[r].totalExpense > 0) ??
    order.find((r) => periods[r].totalFlow > 0) ??
    "1M";

  return {
    baseCurrency,
    defaultRange,
    periods,
  };
}
