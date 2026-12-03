"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { CategoryIcon, safeHexColor } from "@/components/category-icon";
import { Money } from "@/components/money";
import {
  Button,
  Card,
  Input,
  Label,
  Modal,
  Select,
  StatCard,
} from "@/components/ui";
import {
  deleteBudget,
  rolloverAllBudgets,
  rolloverBudget,
  saveBudget,
} from "@/app/actions/budgets";
import { pastelHex } from "@/lib/chart-colors";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CategoryWithChildren } from "@/lib/categories";
import type { BudgetWithSpending } from "@/lib/budgets";

type BudgetRow = BudgetWithSpending;

function currencySymbol(currency: string, locale = "en-US"): string {
  return (
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      maximumFractionDigits: 0,
    })
      .formatToParts(0)
      .find((p) => p.type === "currency")?.value ?? currency
  );
}

function renewLabel(month: string): string {
  const today = new Date();
  const current = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  if (month !== current) {
    const [y, m] = month.split("-").map(Number);
    return new Intl.DateTimeFormat("en-GB", {
      month: "long",
      year: "numeric",
    }).format(new Date(y, m - 1, 1));
  }
  const [y, m] = month.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const daysLeft = lastDay - today.getDate();
  if (daysLeft <= 0) return "Renews today";
  if (daysLeft === 1) return "Renews in 1 day";
  return `Renews in ${daysLeft} days`;
}

function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
  }).format(new Date(y, m - 1, 1));
}

export function GoalsView({
  budgets,
  categoryTree,
  defaultCurrency,
  month,
}: {
  budgets: BudgetRow[];
  categoryTree: CategoryWithChildren[];
  defaultCurrency: string;
  month: string;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editBudget, setEditBudget] = useState<BudgetRow | null>(null);
  const selected = budgets.find((b) => b.id === selectedId) ?? null;
  const rollableCount = budgets.filter(
    (b) => b.previousLeftover > 0 && !b.previousRolledIn,
  ).length;

  const previousMonthLabel = (() => {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(y, m - 2, 1);
    return new Intl.DateTimeFormat("en-GB", {
      month: "short",
      year: "numeric",
    }).format(d);
  })();

  const stats = useMemo(() => {
    const totalBudgeted = budgets.reduce((sum, b) => sum + b.limit, 0);
    const totalSpent = budgets.reduce((sum, b) => sum + b.spent, 0);
    const totalCarried = budgets.reduce((sum, b) => sum + b.carriedIn, 0);
    const remaining = totalBudgeted - totalSpent;
    const percentUsed =
      totalBudgeted > 0 ? (totalSpent / totalBudgeted) * 100 : 0;
    const overCount = budgets.filter((b) => b.spent > b.limit).length;
    const onTrack = budgets.length - overCount;
    return {
      totalBudgeted,
      totalSpent,
      totalCarried,
      remaining,
      percentUsed,
      overCount,
      onTrack,
    };
  }, [budgets]);

  useEffect(() => {
    if (selectedId != null && !budgets.some((b) => b.id === selectedId)) {
      setSelectedId(null);
    }
  }, [budgets, selectedId]);

  return (
    <div>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Money
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-[-0.02em]">
            Budgets
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Limit spending by category
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {rollableCount > 0 && (
            <form action={rolloverAllBudgets}>
              <input type="hidden" name="targetMonth" value={month} />
              <Button type="submit" variant="secondary">
                Roll all from {previousMonthLabel} ({rollableCount})
              </Button>
            </form>
          )}
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New budget
          </Button>
        </div>
      </header>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total budgeted"
          value={
            <Money amount={stats.totalBudgeted} currency={defaultCurrency} />
          }
          sub={
            <>
              {budgets.length}{" "}
              {budgets.length === 1 ? "category" : "categories"} ·{" "}
              {monthLabel(month)}
              {stats.totalCarried > 0 ? (
                <>
                  {" "}
                  ·{" "}
                  <Money
                    amount={stats.totalCarried}
                    currency={defaultCurrency}
                  />{" "}
                  carried in
                </>
              ) : null}
            </>
          }
        />
        <StatCard
          label="Spent"
          value={
            <Money amount={stats.totalSpent} currency={defaultCurrency} />
          }
          sub={
            <span
              className={cn(
                stats.percentUsed > 100 ? "text-loss" : undefined,
              )}
            >
              {Math.round(stats.percentUsed)}% of budget
            </span>
          }
        />
        <StatCard
          label="Remaining"
          value={
            <span
              className={cn(
                stats.remaining >= 0 ? "text-gain" : "text-loss",
              )}
            >
              <Money
                amount={Math.abs(stats.remaining)}
                currency={defaultCurrency}
              />
              {stats.remaining < 0 ? " over" : null}
            </span>
          }
          sub={renewLabel(month)}
        />
        <StatCard
          label="On track"
          value={
            budgets.length === 0
              ? "—"
              : `${stats.onTrack} / ${budgets.length}`
          }
          sub={
            stats.overCount > 0
              ? `${stats.overCount} over limit`
              : budgets.length > 0
                ? "All within limit"
                : "No budgets yet"
          }
        />
      </div>

      {budgets.length === 0 ? (
        <Card className="py-12 text-center">
          <p className="text-sm text-muted-foreground">
            No budgets yet. Create your first limit to start tracking spending.
          </p>
          <Button
            type="button"
            className="mt-4"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="h-4 w-4" />
            New budget
          </Button>
        </Card>
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2">
            {budgets.map((b) => (
              <BudgetCard
                key={b.id}
                budget={b}
                month={month}
                previousMonthLabel={previousMonthLabel}
                selected={selectedId === b.id}
                onSelect={() =>
                  setSelectedId((current) =>
                    current === b.id ? null : b.id,
                  )
                }
                onEdit={() => setEditBudget(b)}
              />
            ))}
          </div>

          {!selected && (
            <p className="mb-4 text-center text-sm text-muted-foreground">
              Select a budget to view history and manage it
            </p>
          )}

          {selected && (
            <HistoryCard
              key={selected.id}
              title="History"
              subtitle={`Expenditure for ${selected.name}${selected.parentName ? ` (${selected.parentName})` : ""}`}
              items={selected.history}
              currency={selected.currency}
            />
          )}
        </>
      )}

      <BudgetFormModal
        open={createOpen}
        categoryTree={categoryTree}
        defaultCurrency={defaultCurrency}
        onClose={() => setCreateOpen(false)}
      />
      <BudgetFormModal
        open={editBudget != null}
        budget={editBudget ?? undefined}
        categoryTree={categoryTree}
        defaultCurrency={defaultCurrency}
        onClose={() => setEditBudget(null)}
      />
    </div>
  );
}

const HISTORY_PREVIEW_COUNT = 3;

function BudgetCard({
  budget,
  month,
  previousMonthLabel,
  selected,
  onSelect,
  onEdit,
}: {
  budget: BudgetRow;
  month: string;
  previousMonthLabel: string;
  selected: boolean;
  onSelect: () => void;
  onEdit: () => void;
}) {
  const percent = Math.round(budget.percent);
  const overBudget = budget.spent > budget.limit;
  const progressWidth = Math.min(100, budget.percent);
  const hasPendingRollover =
    budget.previousLeftover > 0 && !budget.previousRolledIn;

  return (
    <Card
      className={cn(
        "overflow-hidden p-0 transition",
        selected
          ? "border-primary/50 ring-2 ring-primary/15"
          : "hover:border-primary/30",
      )}
    >
      <div
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect();
          }
        }}
        className="cursor-pointer p-5 outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
      >
        <div className="mb-4 flex items-start gap-3">
          <CategoryIcon icon={budget.icon} color={budget.color} size={16} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{budget.name}</p>
                {budget.parentName && (
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {budget.parentName}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
                    overBudget
                      ? "bg-loss/15 text-loss"
                      : "bg-gain/15 text-gain",
                  )}
                >
                  {percent}% used
                </span>
                <ChevronRight
                  className={cn(
                    "h-4 w-4 text-muted-foreground transition",
                    selected && "text-primary",
                  )}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-end justify-between gap-3">
          <p className="text-2xl font-semibold tabular-nums tracking-tight">
            <Money amount={budget.spent} currency={budget.currency} />
            <span className="ml-1.5 text-sm font-medium text-muted-foreground">
              <Money>
                of {formatMoney(budget.limit, budget.currency)}
              </Money>
            </span>
          </p>
          <p
            className={cn(
              "shrink-0 text-sm font-medium tabular-nums",
              overBudget
                ? "text-loss"
                : budget.leftover > 0
                  ? "text-gain"
                  : "text-muted-foreground",
            )}
          >
            {overBudget ? (
              <Money>
                {formatMoney(budget.spent - budget.limit, budget.currency)}{" "}
                over
              </Money>
            ) : (
              <Money>
                {formatMoney(budget.leftover, budget.currency)} left
              </Money>
            )}
          </p>
        </div>

        <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: `${progressWidth}%`,
              backgroundColor: overBudget
                ? "var(--loss)"
                : pastelHex(safeHexColor(budget.color)),
            }}
          />
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="tabular-nums">
            {budget.carriedIn > 0 ? (
              <Money>
                {formatMoney(budget.carriedIn, budget.currency)} carried over
              </Money>
            ) : (
              <Money>
                Base {formatMoney(budget.baseLimit, budget.currency)}
              </Money>
            )}
          </span>
          <span className="shrink-0">{renewLabel(month)}</span>
        </div>

        {!selected && hasPendingRollover && (
          <p className="mt-2 text-xs font-medium text-amber-600 dark:text-amber-400">
            Leftover from last month available to roll in
          </p>
        )}
      </div>

      {selected && (
        <div className="space-y-3 border-t border-border px-5 pb-5 pt-3">
          {budget.previousRolledIn ? (
            <p className="text-xs text-muted-foreground">
              Leftover from {previousMonthLabel} already rolled into this month
              {budget.carriedIn > 0 ? (
                <Money>
                  {" "}
                  ({formatMoney(budget.carriedIn, budget.currency)})
                </Money>
              ) : null}
              .
            </p>
          ) : budget.previousLeftover > 0 ? (
            <form action={rolloverBudget}>
              <input type="hidden" name="id" value={budget.id} />
              <input type="hidden" name="targetMonth" value={month} />
              <Button type="submit" className="w-full">
                Roll leftover from {previousMonthLabel} (
                <Money
                  amount={budget.previousLeftover}
                  currency={budget.currency}
                />
                )
              </Button>
            </form>
          ) : null}

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              className="h-8 px-2 text-xs text-primary"
              onClick={onEdit}
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit budget
            </Button>
            <form action={deleteBudget}>
              <input type="hidden" name="id" value={budget.id} />
              <Button
                type="submit"
                variant="ghost"
                className="h-8 px-2 text-xs text-loss hover:bg-loss/10 hover:text-loss"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete budget
              </Button>
            </form>
          </div>
        </div>
      )}
    </Card>
  );
}

function HistoryCard({
  title,
  subtitle,
  items,
  currency,
}: {
  title: string;
  subtitle: string;
  items: { amount: number; date: string; time: string }[];
  currency: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasMore = items.length > HISTORY_PREVIEW_COUNT;
  const visible = expanded ? items : items.slice(0, HISTORY_PREVIEW_COUNT);
  const hiddenCount = items.length - HISTORY_PREVIEW_COUNT;

  return (
    <Card>
      <div className="mb-4">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No entries yet.</p>
      ) : (
        <>
          <ul className="divide-y divide-border">
            {visible.map((item, i) => (
              <li
                key={`${item.date}-${item.time}-${i}`}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium tabular-nums leading-5">
                    <Money amount={item.amount} currency={currency} />
                  </p>
                  <p className="text-xs text-muted-foreground">{item.date}</p>
                </div>
                <p className="text-xs text-muted-foreground">{item.time}</p>
              </li>
            ))}
          </ul>
          {hasMore && (
            <Button
              type="button"
              variant="ghost"
              className="mt-2 w-full"
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? "Show less" : `Show ${hiddenCount} more`}
            </Button>
          )}
        </>
      )}
    </Card>
  );
}

function BudgetFormModal({
  open,
  budget,
  categoryTree,
  defaultCurrency,
  onClose,
}: {
  open: boolean;
  budget?: BudgetRow;
  categoryTree: CategoryWithChildren[];
  defaultCurrency: string;
  onClose: () => void;
}) {
  const isEditing = budget != null;
  const currency = budget?.budgetCurrency ?? defaultCurrency;
  const symbol = currencySymbol(currency);
  const [pending, startTransition] = useTransition();
  const [parentId, setParentId] = useState<number>(
    budget?.categoryId ?? categoryTree[0]?.id ?? 0,
  );
  const [subcategoryId, setSubcategoryId] = useState(
    budget?.subcategoryId != null ? String(budget.subcategoryId) : "",
  );
  const selectedParent = categoryTree.find((c) => c.id === parentId);
  const subcategories = selectedParent?.children ?? [];

  useEffect(() => {
    if (!open) return;
    setParentId(budget?.categoryId ?? categoryTree[0]?.id ?? 0);
    setSubcategoryId(
      budget?.subcategoryId != null ? String(budget.subcategoryId) : "",
    );
  }, [open, budget, categoryTree]);

  function handleParentChange(id: number) {
    setParentId(id);
    setSubcategoryId("");
  }

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      await saveBudget(formData);
      onClose();
    });
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? "Edit budget" : "New budget"}
      footer={
        <Button
          type="submit"
          form="budget-form"
          className="w-full"
          disabled={pending}
        >
          {pending
            ? isEditing
              ? "Saving…"
              : "Creating…"
            : isEditing
              ? "Save changes"
              : "Create budget"}
        </Button>
      }
    >
      <form id="budget-form" action={handleSubmit} className="space-y-4">
        {isEditing && <input type="hidden" name="id" value={budget.id} />}
        <input type="hidden" name="currency" value={currency} />
        {isEditing && (
          <input type="hidden" name="startDate" value={budget.startDate} />
        )}

        <div>
          <Label htmlFor="budget-form-category">Category</Label>
          <Select
            id="budget-form-category"
            name="categoryId"
            required
            value={parentId || ""}
            onChange={(e) => handleParentChange(Number(e.target.value))}
            className="mt-1.5"
          >
            {categoryTree.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <Label htmlFor="budget-form-subcategory">
            Subcategory{" "}
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </Label>
          <Select
            id="budget-form-subcategory"
            name="subcategoryId"
            value={subcategoryId}
            onChange={(e) => setSubcategoryId(e.target.value)}
            className="mt-1.5"
          >
            <option value="">Whole category</option>
            {subcategories.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.name}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <Label htmlFor="budget-form-amount">Limit amount</Label>
          <div className="mt-1.5 flex overflow-hidden rounded-[10px] border border-border focus-within:ring-4 focus-within:ring-primary/10">
            <span className="flex shrink-0 items-center border-r border-border bg-muted/40 px-3 text-sm tabular-nums text-muted-foreground">
              {symbol}
            </span>
            <Input
              id="budget-form-amount"
              name="limitAmount"
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              required
              defaultValue={budget?.limitAmount}
              className="rounded-none border-0 shadow-none focus-visible:ring-0"
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}
