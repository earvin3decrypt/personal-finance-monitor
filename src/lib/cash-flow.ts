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
  kind: "income" | "group" | "expense" | "savings";
  column: 0 | 1 | 2;
  /** Parent group id for leaf nodes (column 2). */
  parentId?: string;
  /** Top-level expense category id in the DB, when this node maps to one. */
  categoryId?: number;
};

export type CashFlowLink = {
  source: string;
  target: string;
  amount: number;
};

export type CashFlowPeriodData = {
  range: CashFlowRange;
  periodLabel: string;
  totalIncome: number;
  totalExpense: number;
  totalSavingsContrib: number;
  netCashFlow: number;
  totalFlow: number;
  nodes: CashFlowNode[];
  links: CashFlowLink[];
};

export type DashboardCashFlow = {
  baseCurrency: string;
  defaultRange: CashFlowRange;
  periods: Record<CashFlowRange, CashFlowPeriodData>;
};

const SALARY_COLOR = "#0f766e";
const SAVINGS_COLOR = "#22c55e";
const RETAINED_COLOR = "#10b981";
const OTHER_COLOR = "#64748b";
const SALARY_PATTERN = /\b(salaire|salary)\b/i;

const MAX_GROUPS = 5;
const MAX_TOTAL_LEAVES = 14;
const GENERAL_LEAF_ID = "general";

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
  /** Parent/group category id. */
  groupId: number;
  groupName: string;
  groupColor: string;
  /**
   * Subcategory leaf id when known; null means uncategorized under the group
   * (rendered as "{Group}" or "{Group} (general)").
   */
  leafId: number | null;
  leafName: string | null;
  leafColor: string | null;
  amountBase: number;
  description: string | null;
};

type SavingsTransferRow = {
  date: string;
  /** Positive = into savings, negative = out of savings. */
  amountBase: number;
};

type IncomeBucket = {
  groupId: number;
  leafId: number | null;
  amount: number;
};

type LeafBucket = {
  id: string;
  name: string;
  color: string;
  amount: number;
  /** True when this is a real subcategory (not the general bucket). */
  isSubcategory: boolean;
};

type GroupBucket = {
  id: number;
  name: string;
  color: string;
  amount: number;
  leaves: Map<string, LeafBucket>;
};

function isSalary(op: ConvertedOp): boolean {
  return op.type === "income" && SALARY_PATTERN.test(op.description ?? "");
}

function leafKey(leafId: number | null): string {
  return leafId == null ? GENERAL_LEAF_ID : String(leafId);
}

function buildPeriodData(
  range: CashFlowRange,
  startDate: string,
  periodLabel: string,
  ops: ConvertedOp[],
  savingsTransfers: SavingsTransferRow[],
): CashFlowPeriodData {
  let salaryTotal = 0;
  /** Non-salary income keyed for refund netting. */
  const incomeBuckets: IncomeBucket[] = [];
  const leafExpenseMap = new Map<string, number>();
  const groupMap = new Map<number, GroupBucket>();

  for (const op of ops) {
    if (op.date < startDate) continue;
    if (op.type === "income") {
      if (isSalary(op)) {
        salaryTotal += op.amountBase;
        continue;
      }
      incomeBuckets.push({
        groupId: op.groupId,
        leafId: op.leafId,
        amount: op.amountBase,
      });
    } else {
      const key = `${op.groupId}:${leafKey(op.leafId)}`;
      leafExpenseMap.set(key, (leafExpenseMap.get(key) ?? 0) + op.amountBase);

      const group =
        groupMap.get(op.groupId) ??
        ({
          id: op.groupId,
          name: op.groupName,
          color: op.groupColor,
          amount: 0,
          leaves: new Map(),
        } satisfies GroupBucket);

      const lKey = leafKey(op.leafId);
      const isSubcategory = op.leafId != null;
      const leaf =
        group.leaves.get(lKey) ??
        ({
          id: lKey,
          name: isSubcategory
            ? (op.leafName ?? op.groupName)
            : op.groupName,
          color: isSubcategory
            ? (op.leafColor ?? op.groupColor)
            : op.groupColor,
          amount: 0,
          isSubcategory,
        } satisfies LeafBucket);
      leaf.amount += op.amountBase;
      group.leaves.set(lKey, leaf);
      group.amount += op.amountBase;
      groupMap.set(op.groupId, group);
    }
  }

  // Rename general leaves once we know whether the group has real subcategories.
  for (const group of groupMap.values()) {
    const general = group.leaves.get(GENERAL_LEAF_ID);
    if (!general) continue;
    const hasSubs = [...group.leaves.values()].some((l) => l.isSubcategory);
    general.name = hasSubs ? `${group.name} (general)` : group.name;
    general.color = group.color;
  }

  // Refunds: non-salary income netted against matching group+leaf expense.
  for (const income of incomeBuckets) {
    const key = `${income.groupId}:${leafKey(income.leafId)}`;
    const expenseAmount = leafExpenseMap.get(key) ?? 0;
    if (expenseAmount <= 0 || income.amount > expenseAmount) continue;

    const refund = income.amount;
    leafExpenseMap.set(key, round2(expenseAmount - refund));

    const group = groupMap.get(income.groupId);
    if (!group) continue;
    const leaf = group.leaves.get(leafKey(income.leafId));
    if (!leaf) continue;
    leaf.amount = round2(leaf.amount - refund);
    group.amount = round2(group.amount - refund);
    if (leaf.amount < 0.01) group.leaves.delete(leafKey(income.leafId));
    if (group.amount < 0.01) groupMap.delete(group.id);
  }

  let totalExpense = 0;
  for (const group of groupMap.values()) totalExpense += group.amount;

  let netSavingsTransfers = 0;
  for (const row of savingsTransfers) {
    if (row.date < startDate) continue;
    netSavingsTransfers += row.amountBase;
  }

  const totalIncome = round2(salaryTotal);
  totalExpense = round2(totalExpense);
  netSavingsTransfers = round2(netSavingsTransfers);
  const totalSavingsContrib = Math.max(0, netSavingsTransfers);

  const nodes: CashFlowNode[] = [];
  const links: CashFlowLink[] = [];

  if (totalIncome > 0) {
    nodes.push({
      id: "inc-salary",
      name: "Salaire",
      color: SALARY_COLOR,
      amount: totalIncome,
      kind: "income",
      column: 0,
    });
  }

  type BuiltGroup = {
    node: CashFlowNode;
    leaves: CashFlowNode[];
  };

  const sortedGroups = [...groupMap.values()]
    .map((g) => ({
      ...g,
      amount: round2(g.amount),
      leaves: [...g.leaves.values()]
        .map((l) => ({ ...l, amount: round2(l.amount) }))
        .filter((l) => l.amount > 0)
        .sort((a, b) => b.amount - a.amount),
    }))
    .filter((g) => g.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const topGroups = sortedGroups.slice(0, MAX_GROUPS);
  const overflowGroups = sortedGroups.slice(MAX_GROUPS);

  const builtGroups: BuiltGroup[] = [];

  for (const g of topGroups) {
    const groupId = `grp-${g.id}`;
    const leaves: CashFlowNode[] = g.leaves.map((child) => ({
      id: `leaf-${g.id}-${child.id}`,
      name: child.name,
      color: child.color,
      amount: child.amount,
      kind: "expense" as const,
      column: 2 as const,
      parentId: groupId,
      categoryId: g.id,
    }));

    if (leaves.length === 0 && g.amount > 0) {
      leaves.push({
        id: `leaf-${g.id}-all`,
        name: g.name,
        color: g.color,
        amount: g.amount,
        kind: "expense",
        column: 2,
        parentId: groupId,
        categoryId: g.id,
      });
    }

    const leafSum = round2(leaves.reduce((s, l) => s + l.amount, 0));
    builtGroups.push({
      node: {
        id: groupId,
        name: g.name,
        color: g.color,
        amount: leafSum > 0 ? leafSum : g.amount,
        kind: "group",
        column: 1,
        categoryId: g.id,
      },
      leaves,
    });
  }

  if (overflowGroups.length > 0) {
    const otherAmount = round2(
      overflowGroups.reduce((s, g) => s + g.amount, 0),
    );
    if (otherAmount > 0) {
      const groupId = "grp-other";
      builtGroups.push({
        node: {
          id: groupId,
          name: "Other",
          color: OTHER_COLOR,
          amount: otherAmount,
          kind: "group",
          column: 1,
        },
        leaves: overflowGroups.map((g) => ({
          id: `leaf-other-${g.id}`,
          name: g.name,
          color: g.color,
          amount: g.amount,
          kind: "expense" as const,
          column: 2 as const,
          parentId: groupId,
          categoryId: g.id,
        })),
      });
    }
  }

  const savingsLeaves: CashFlowNode[] = [];
  if (totalSavingsContrib > 0) {
    savingsLeaves.push({
      id: "leaf-sav-transfers",
      name: "Transfers to savings",
      color: SAVINGS_COLOR,
      amount: totalSavingsContrib,
      kind: "savings",
      column: 2,
      parentId: "grp-savings",
    });
  }
  const recordedOutflow = round2(totalExpense + totalSavingsContrib);
  let retained = 0;
  if (totalIncome > recordedOutflow && totalIncome > 0) {
    retained = round2(totalIncome - recordedOutflow);
    if (retained < 0.01) retained = 0;
  }
  if (retained > 0) {
    savingsLeaves.push({
      id: "leaf-sav-surplus",
      name: totalSavingsContrib > 0 ? "Net surplus" : "Savings",
      color: totalSavingsContrib > 0 ? RETAINED_COLOR : SAVINGS_COLOR,
      amount: retained,
      kind: "savings",
      column: 2,
      parentId: "grp-savings",
    });
  }
  if (savingsLeaves.length > 0) {
    const savAmount = round2(
      savingsLeaves.reduce((s, l) => s + l.amount, 0),
    );
    builtGroups.push({
      node: {
        id: "grp-savings",
        name: "Savings",
        color: SAVINGS_COLOR,
        amount: savAmount,
        kind: "group",
        column: 1,
      },
      leaves: savingsLeaves,
    });
  }

  let allLeaves = builtGroups.flatMap((g) => g.leaves);
  while (allLeaves.length > MAX_TOTAL_LEAVES) {
    let victim: { group: BuiltGroup; leaf: CashFlowNode; idx: number } | null =
      null;
    for (const group of builtGroups) {
      if (group.leaves.length <= 1) continue;
      for (let idx = 0; idx < group.leaves.length; idx++) {
        const leaf = group.leaves[idx]!;
        if (leaf.id.includes("-other") || leaf.id.endsWith(`-${GENERAL_LEAF_ID}`)) {
          continue;
        }
        if (!victim || leaf.amount < victim.leaf.amount) {
          victim = { group, leaf, idx };
        }
      }
    }
    if (!victim) break;

    const { group, leaf, idx } = victim;
    group.leaves.splice(idx, 1);
    const otherId = `leaf-${group.node.id.replace("grp-", "")}-other`;
    const existing = group.leaves.find((l) => l.id === otherId);
    if (existing) {
      existing.amount = round2(existing.amount + leaf.amount);
    } else {
      group.leaves.push({
        id: otherId,
        name: `Other ${group.node.name}`,
        color: OTHER_COLOR,
        amount: leaf.amount,
        kind: leaf.kind,
        column: 2,
        parentId: group.node.id,
        categoryId: group.node.categoryId,
      });
    }
    group.node.amount = round2(
      group.leaves.reduce((s, l) => s + l.amount, 0),
    );
    allLeaves = builtGroups.flatMap((g) => g.leaves);
  }

  for (const group of builtGroups) {
    nodes.push(group.node);
    nodes.push(...group.leaves);
    if (totalIncome > 0) {
      links.push({
        source: "inc-salary",
        target: group.node.id,
        amount: group.node.amount,
      });
    }
    for (const leaf of group.leaves) {
      links.push({
        source: group.node.id,
        target: leaf.id,
        amount: leaf.amount,
      });
    }
  }

  const totalFlow = round2(
    Math.max(
      totalIncome,
      builtGroups.reduce((s, g) => s + g.node.amount, 0),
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
    nodes,
    links,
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
      subcategoryId: expenses.subcategoryId,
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

    const categoryParent =
      row.categoryParentId != null
        ? catById.get(row.categoryParentId)
        : undefined;

    // Group = parent of category_id if it has one, otherwise category itself.
    const groupId = categoryParent?.id ?? row.categoryId;
    const groupName = categoryParent?.name ?? row.categoryName;
    const groupColor = categoryParent?.color ?? row.categoryColor;

    // Leaf = subcategory_id when set; else category_id if it is itself a child.
    let leafId: number | null = null;
    let leafName: string | null = null;
    let leafColor: string | null = null;

    if (row.subcategoryId != null) {
      const sub = catById.get(row.subcategoryId);
      leafId = row.subcategoryId;
      leafName = sub?.name ?? null;
      leafColor = sub?.color ?? null;
    } else if (categoryParent != null) {
      leafId = row.categoryId;
      leafName = row.categoryName;
      leafColor = row.categoryColor;
    }

    ops.push({
      date: row.date,
      type: row.type,
      groupId,
      groupName,
      groupColor,
      leafId,
      leafName,
      leafColor,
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
    order.find(
      (r) => periods[r].totalIncome > 0 && periods[r].totalExpense > 0,
    ) ??
    order.find((r) => periods[r].totalFlow > 0) ??
    "1M";

  return {
    baseCurrency,
    defaultRange,
    periods,
  };
}
