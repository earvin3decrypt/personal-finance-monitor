"use client";

import {
  Fragment,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ArrowRightLeft, Pencil, Plus } from "lucide-react";
import { AccountBrandIcon } from "@/components/account-brand-icon";
import {
  AllocationBar,
  allocationColor,
  formatSignedMoney,
  SummaryMetric,
} from "@/components/holdings-parts";
import { Money } from "@/components/money";
import { Button } from "@/components/ui";
import type { AccountActivityRow } from "@/lib/account-metrics";
import { formatDate, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

export const TYPE_LABELS: Record<string, string> = {
  checking: "Checking",
  savings: "Savings",
  cash: "Cash",
};

const TYPE_ORDER = ["checking", "savings", "cash"] as const;

export type AccountRow = {
  id: number;
  name: string;
  type: string;
  currency: string;
  balance: number;
  balanceBase: number;
  note: string | null;
  interestRate: number | null;
  interestPeriod: "month" | "day";
  updatedAt: string;
  change30dAmount?: number;
  change30dBase?: number;
  change30dPercent?: number | null;
  lastActivityDate?: string | null;
};

export function AccountsHoldingsTable({
  accounts,
  activityByAccount,
  baseCurrency,
  cashTotalBase,
  onEdit,
  onAddAccount,
  onAddCash,
  onTransfer,
  onTransferFrom,
}: {
  accounts: AccountRow[];
  activityByAccount: Record<number, AccountActivityRow[]>;
  baseCurrency: string;
  cashTotalBase: number;
  onEdit: (account: AccountRow) => void;
  onAddAccount: () => void;
  onAddCash: () => void;
  onTransfer: () => void;
  onTransferFrom: (accountId: number) => void;
}) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [filterIds, setFilterIds] = useState<number[]>([]);
  const [hoveredId, setHoveredId] = useState<number | null>(null);

  useEffect(() => {
    const ids = new Set(accounts.map((a) => a.id));
    if (expandedId != null && !ids.has(expandedId)) {
      setExpandedId(null);
    }
    setFilterIds((current) => {
      const next = current.filter((id) => ids.has(id));
      return next.length === current.length ? current : next;
    });
  }, [accounts, expandedId]);

  const change30dBaseTotal = useMemo(
    () => accounts.reduce((sum, a) => sum + (a.change30dBase ?? 0), 0),
    [accounts],
  );
  const pastTotal = cashTotalBase - change30dBaseTotal;
  const change30dPercent =
    Math.abs(pastTotal) < 0.005
      ? Math.abs(cashTotalBase) < 0.005
        ? 0
        : null
      : (change30dBaseTotal / Math.abs(pastTotal)) * 100;

  const typeTotals = useMemo(() => {
    const map: Record<string, number> = {
      checking: 0,
      savings: 0,
      cash: 0,
    };
    for (const a of accounts) {
      map[a.type] = (map[a.type] ?? 0) + a.balanceBase;
    }
    return map;
  }, [accounts]);

  const positiveTotal = useMemo(
    () =>
      accounts.reduce(
        (sum, a) => sum + (a.balanceBase > 0 ? a.balanceBase : 0),
        0,
      ),
    [accounts],
  );

  const rows = useMemo(() => {
    return accounts.map((a, index) => {
      const weight =
        positiveTotal > 0 && a.balanceBase > 0
          ? (a.balanceBase / positiveTotal) * 100
          : 0;
      return {
        account: a,
        color: allocationColor(index),
        weight,
      };
    });
  }, [accounts, positiveTotal]);

  const legend = useMemo(
    () =>
      [...rows]
        .filter((r) => r.weight > 0)
        .sort((a, b) => b.weight - a.weight)
        .map(({ account, color, weight }) => ({
          id: account.id,
          symbol: account.name,
          color,
          weight,
        })),
    [rows],
  );

  const filterActive = filterIds.length > 0;
  const filterSet = useMemo(() => new Set(filterIds), [filterIds]);

  const visibleRows = useMemo(() => {
    if (!filterActive) return rows;
    return rows.filter((row) => filterSet.has(row.account.id));
  }, [rows, filterActive, filterSet]);

  const groups = useMemo(() => {
    type Row = (typeof rows)[number];
    const byType = new Map<string, Row[]>();
    for (const row of visibleRows) {
      const type = row.account.type;
      const list = byType.get(type);
      if (list) list.push(row);
      else byType.set(type, [row]);
    }

    const ordered: { type: string; label: string; rows: Row[] }[] = [];
    for (const type of TYPE_ORDER) {
      const list = byType.get(type);
      if (!list || list.length === 0) continue;
      byType.delete(type);
      ordered.push({
        type,
        label: TYPE_LABELS[type] ?? type,
        rows: [...list].sort(
          (a, b) => b.account.balanceBase - a.account.balanceBase,
        ),
      });
    }
    for (const [type, list] of byType) {
      if (list.length === 0) continue;
      ordered.push({
        type,
        label: TYPE_LABELS[type] ?? type,
        rows: [...list].sort(
          (a, b) => b.account.balanceBase - a.account.balanceBase,
        ),
      });
    }
    return ordered;
  }, [visibleRows]);

  const currencyBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of accounts) {
      if (a.balanceBase === 0) continue;
      map.set(a.currency, (map.get(a.currency) ?? 0) + a.balanceBase);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [accounts]);

  function toggleFilter(id: number) {
    setFilterIds((current) =>
      current.includes(id)
        ? current.filter((x) => x !== id)
        : [...current, id],
    );
  }

  function typeTotal(type: string) {
    const hasType = accounts.some((a) => a.type === type);
    if (!hasType) return null;
    return typeTotals[type] ?? 0;
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          Accounts
          {accounts.length > 0 && (
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
              {accounts.length}
            </span>
          )}
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onTransfer}
            disabled={accounts.length < 2}
            title={
              accounts.length < 2
                ? "Add at least two accounts to transfer"
                : "Transfer between accounts"
            }
          >
            Transfer
          </Button>
          <Button type="button" variant="secondary" onClick={onAddCash}>
            Add cash
          </Button>
          <Button type="button" onClick={onAddAccount}>
            <Plus className="h-4 w-4" />
            Add account
          </Button>
        </div>
      </div>

      {accounts.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No accounts yet. Add a bank account or cash wallet to get started.
        </p>
      ) : (
        <>
          <div className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
                <Money amount={cashTotalBase} currency={baseCurrency} />
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {change30dPercent != null && (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
                      change30dPercent >= 0
                        ? "bg-gain/15 text-gain"
                        : "bg-loss/15 text-loss",
                    )}
                  >
                    {formatPercent(change30dPercent)}
                  </span>
                )}
                <span className="text-xs text-muted-foreground">
                  last 30 days
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 sm:gap-6">
              {(["checking", "savings", "cash"] as const).map((type) => {
                const total = typeTotal(type);
                return (
                  <SummaryMetric
                    key={type}
                    label={TYPE_LABELS[type]!}
                    value={
                      total == null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <Money amount={total} currency={baseCurrency} />
                      )
                    }
                  />
                );
              })}
            </div>
          </div>

          {positiveTotal > 0 && (
            <AllocationBar
              items={legend}
              hoveredId={hoveredId}
              onHover={setHoveredId}
              filterIds={filterIds}
              onToggleFilter={toggleFilter}
              onClearFilter={() => setFilterIds([])}
            />
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  <th className="pb-2.5 pr-4">Account</th>
                  <th className="pb-2.5 pr-4 text-right">Interest</th>
                  <th className="pb-2.5 pr-4 text-right">Balance</th>
                  <th className="pb-2.5 pr-4 text-right">Share</th>
                  <th className="pb-2.5 text-right">30D</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => {
                  const groupSubtotal = group.rows.reduce(
                    (sum, r) => sum + r.account.balanceBase,
                    0,
                  );
                  const groupShare =
                    cashTotalBase !== 0
                      ? (Math.abs(groupSubtotal) /
                          Math.abs(cashTotalBase || 1)) *
                        100
                      : 0;

                  return (
                    <Fragment key={group.type}>
                      <tr className="border-b border-border/60 bg-muted/30">
                        <td colSpan={5} className="px-0 py-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 px-1 sm:px-0">
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                                {group.label}
                              </span>
                              <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
                                {group.rows.length}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
                              <Money
                                amount={groupSubtotal}
                                currency={baseCurrency}
                              />
                              <span>· {groupShare.toFixed(0)}%</span>
                            </div>
                          </div>
                        </td>
                      </tr>
                      {group.rows.map(({ account: a }) => {
                        const isExpanded = expandedId === a.id;
                        const isHovered = hoveredId === a.id;
                        const share =
                          positiveTotal > 0 && a.balanceBase > 0
                            ? (a.balanceBase / positiveTotal) * 100
                            : a.balanceBase < 0
                              ? null
                              : 0;
                        const changeAmount = a.change30dAmount ?? 0;
                        const changePercent = a.change30dPercent;
                        const showConversion = a.currency !== baseCurrency;

                        return (
                          <Fragment key={a.id}>
                            <tr
                              className={cn(
                                "cursor-pointer border-b border-border/50 transition-colors duration-150 hover:bg-muted/40",
                                isExpanded && "bg-muted/40",
                                isHovered && !isExpanded && "bg-muted/30",
                              )}
                              onMouseEnter={() => setHoveredId(a.id)}
                              onMouseLeave={() => setHoveredId(null)}
                              onClick={() =>
                                setExpandedId((current) =>
                                  current === a.id ? null : a.id,
                                )
                              }
                            >
                              <td className="py-3.5 pr-4">
                                <div className="flex items-start gap-3">
                                  <AccountBrandIcon
                                    name={a.name}
                                    type={a.type}
                                    currency={a.currency}
                                  />
                                  <div className="min-w-0">
                                    <span className="font-semibold">
                                      {a.name}
                                    </span>
                                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                      {a.note?.trim()
                                        ? a.note
                                        : a.lastActivityDate
                                          ? `Last activity ${formatDate(a.lastActivityDate)}`
                                          : "No recent activity"}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3.5 pr-4 text-right tabular-nums text-muted-foreground">
                                {a.interestRate != null &&
                                a.interestRate > 0 ? (
                                  <span>
                                    {a.interestRate.toFixed(2)}% APY
                                    {a.interestPeriod === "day" ? (
                                      <span className="block text-[10px]">
                                        · daily
                                      </span>
                                    ) : null}
                                  </span>
                                ) : (
                                  "—"
                                )}
                              </td>
                              <td className="py-3.5 pr-4 text-right">
                                <div className="flex flex-col items-end">
                                  <span className="tabular-nums font-medium">
                                    <Money
                                      amount={a.balance}
                                      currency={a.currency}
                                    />
                                  </span>
                                  {showConversion && (
                                    <span className="text-xs tabular-nums text-muted-foreground">
                                      ≈{" "}
                                      <Money
                                        amount={a.balanceBase}
                                        currency={baseCurrency}
                                      />
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3.5 pr-4 text-right tabular-nums text-muted-foreground">
                                {share == null
                                  ? "—"
                                  : `${share.toFixed(1)}%`}
                              </td>
                              <td className="py-3.5 text-right">
                                <div className="flex flex-col items-end">
                                  <span
                                    className={cn(
                                      "tabular-nums font-medium",
                                      changeAmount > 0
                                        ? "text-gain"
                                        : changeAmount < 0
                                          ? "text-loss"
                                          : "text-muted-foreground",
                                    )}
                                  >
                                    <Money>
                                      {formatSignedMoney(
                                        changeAmount,
                                        a.currency,
                                      )}
                                    </Money>
                                  </span>
                                  {changePercent != null && (
                                    <span
                                      className={cn(
                                        "text-xs tabular-nums",
                                        changePercent > 0
                                          ? "text-gain"
                                          : changePercent < 0
                                            ? "text-loss"
                                            : "text-muted-foreground",
                                      )}
                                    >
                                      {formatPercent(changePercent)}
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                            {isExpanded && (
                              <tr className="border-b border-border/50">
                                <td
                                  colSpan={5}
                                  className="bg-muted/10 px-2 py-3 sm:px-3"
                                >
                                  <AccountDetailPanel
                                    account={a}
                                    activity={
                                      activityByAccount[a.id] ?? []
                                    }
                                    canTransfer={accounts.length >= 2}
                                    onEdit={() => onEdit(a)}
                                    onTransferFrom={() =>
                                      onTransferFrom(a.id)
                                    }
                                  />
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2">
              {currencyBreakdown.map(([cur, val]) => {
                const share =
                  cashTotalBase !== 0
                    ? (Math.abs(val) / Math.abs(cashTotalBase || 1)) * 100
                    : 0;
                return (
                  <span
                    key={cur}
                    className="rounded-md bg-muted/60 px-2.5 py-1 text-xs text-muted-foreground"
                  >
                    {cur} · <Money amount={val} currency={baseCurrency} /> (
                    {share.toFixed(0)}%)
                  </span>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground sm:text-right">
              Total cash{" "}
              <Money amount={cashTotalBase} currency={baseCurrency} />
            </p>
          </div>
        </>
      )}
    </>
  );
}

function AccountDetailPanel({
  account,
  activity,
  canTransfer,
  onEdit,
  onTransferFrom,
}: {
  account: AccountRow;
  activity: AccountActivityRow[];
  canTransfer: boolean;
  onEdit: () => void;
  onTransferFrom: () => void;
}) {
  const changeAmount = account.change30dAmount ?? 0;
  const changePercent = account.change30dPercent;

  return (
    <div
      className="rounded-xl bg-muted/20 px-4 py-4"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        <Button type="button" className="h-9" onClick={onEdit}>
          <Pencil className="h-3.5 w-3.5" />
          Edit
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="h-9"
          onClick={onTransferFrom}
          disabled={!canTransfer}
          title={
            canTransfer
              ? "Transfer from this account"
              : "Add another account to transfer"
          }
        >
          <ArrowRightLeft className="h-3.5 w-3.5" />
          Transfer from here
        </Button>
      </div>

      <div className="mb-4 flex flex-wrap divide-x divide-border/70 rounded-lg border border-border/60 bg-card/60">
        <CompactStat
          label="Balance"
          value={
            <Money amount={account.balance} currency={account.currency} />
          }
        />
        <CompactStat
          label="30-day change"
          value={
            <span
              className={cn(
                changeAmount > 0
                  ? "text-gain"
                  : changeAmount < 0
                    ? "text-loss"
                    : undefined,
              )}
            >
              <Money>
                {formatSignedMoney(changeAmount, account.currency)}
              </Money>
              {changePercent != null && (
                <span className="ml-1 text-xs">
                  ({formatPercent(changePercent)})
                </span>
              )}
            </span>
          }
        />
        <CompactStat
          label="Interest rate"
          value={
            account.interestRate != null && account.interestRate > 0 ? (
              <span>
                {account.interestRate.toFixed(2)}% APY
                {account.interestPeriod === "day" ? " · daily" : ""}
              </span>
            ) : (
              "—"
            )
          }
        />
        <CompactStat
          label="Last activity"
          value={
            account.lastActivityDate
              ? formatDate(account.lastActivityDate)
              : "—"
          }
        />
        <CompactStat label="Currency" value={account.currency} />
      </div>

      {activity.length === 0 ? (
        <p className="text-sm text-muted-foreground">No transfers yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
                <th className="pb-2 pr-3 font-medium">Date</th>
                <th className="pb-2 pr-3 font-medium">Type</th>
                <th className="pb-2 pr-3 font-medium">Label</th>
                <th className="pb-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {activity.map((row) => (
                <tr key={row.id} className="border-b border-border/40">
                  <td className="py-2 pr-3 tabular-nums text-muted-foreground">
                    {formatDate(row.date)}
                  </td>
                  <td className="py-2 pr-3">
                    <ActivityKindPill kind={row.kind} />
                  </td>
                  <td className="py-2 pr-3 text-muted-foreground">
                    {row.label}
                  </td>
                  <td
                    className={cn(
                      "py-2 text-right tabular-nums font-medium",
                      row.amount > 0
                        ? "text-gain"
                        : row.amount < 0
                          ? "text-foreground"
                          : "text-muted-foreground",
                    )}
                  >
                    <Money>
                      {formatSignedMoney(row.amount, row.currency)}
                    </Money>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ActivityKindPill({ kind }: { kind: AccountActivityRow["kind"] }) {
  const isIn = kind === "transfer-in";
  return (
    <span
      className={cn(
        "rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
        isIn ? "bg-gain/10 text-gain" : "bg-muted text-muted-foreground",
      )}
    >
      {isIn ? "Transfer in" : "Transfer out"}
    </span>
  );
}

function CompactStat({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="min-w-[7.5rem] flex-1 px-3 py-2.5">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-medium tabular-nums">{value}</p>
    </div>
  );
}
