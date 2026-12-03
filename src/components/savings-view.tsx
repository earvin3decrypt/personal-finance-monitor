"use client";

import { useId, useMemo, useState, useTransition } from "react";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowDownUp, Plus, Trash2 } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { Money } from "@/components/money";
import { TogglePill } from "@/components/operation-form-parts";
import {
  Button,
  Card,
  Input,
  Label,
  Modal,
  StatCard,
} from "@/components/ui";
import {
  addSavingsContribution,
  deleteSavingsGoal,
  saveSavingsGoal,
} from "@/app/actions/savings";
import { formatMoney, todayISO } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SavingsGoalRow, SavingsOverview } from "@/lib/savings";

const GOAL_ACCENTS = [
  "oklch(0.68 0.1 250)",
  "oklch(0.74 0.1 55)",
  "oklch(0.7 0.1 300)",
  "oklch(0.68 0.09 180)",
] as const;

const QUICK_AMOUNTS = [25, 50, 100, 250];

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

export function SavingsView({
  goals,
  overview,
  defaultCurrency,
}: {
  goals: SavingsGoalRow[];
  overview: SavingsOverview;
  defaultCurrency: string;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [addGoal, setAddGoal] = useState<SavingsGoalRow | null>(null);

  const completedCount = useMemo(
    () => goals.filter((g) => g.percent >= 100).length,
    [goals],
  );
  const remainingToTarget = Math.max(
    0,
    overview.totalTarget - overview.totalCurrent,
  );
  const sparklineData = overview.monthlySeries.map((p) => p.total);

  return (
    <div>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Money
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-[-0.02em]">
            Savings
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track targets and contributions
          </p>
        </div>
        <Button type="button" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New goal
        </Button>
      </header>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total saved"
          value={
            <Money
              amount={overview.totalCurrent}
              currency={overview.baseCurrency}
            />
          }
          sub={
            <Money>
              {Math.round(overview.overallPercent)}% of{" "}
              {formatMoney(overview.totalTarget, overview.baseCurrency)}
            </Money>
          }
          sparklineData={sparklineData}
          accentColor="oklch(0.62 0.14 155)"
        />
        <StatCard
          label="Combined target"
          value={
            <Money
              amount={overview.totalTarget}
              currency={overview.baseCurrency}
            />
          }
          sub={
            <Money>
              {formatMoney(remainingToTarget, overview.baseCurrency)} to go
            </Money>
          }
        />
        <StatCard
          label="This month"
          value={
            <Money
              amount={overview.monthContributions}
              currency={overview.baseCurrency}
            />
          }
          trend={overview.monthDeltaPercent}
          trendLabel="vs last month"
        />
        <StatCard
          label="Goals"
          value={goals.length === 0 ? "—" : String(goals.length)}
          sub={
            completedCount > 0
              ? `${completedCount} complete`
              : goals.length > 0
                ? "Active targets"
                : "No goals yet"
          }
        />
      </div>

      <ContributionsCard overview={overview} />

      {goals.length === 0 ? (
        <Card className="py-12 text-center">
          <p className="text-sm text-muted-foreground">
            No savings goals yet. Create your first target to get started.
          </p>
          <Button
            type="button"
            className="mt-4"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="h-4 w-4" />
            New goal
          </Button>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {goals.map((goal, index) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              accent={GOAL_ACCENTS[index % GOAL_ACCENTS.length]}
              onAddMoney={() => setAddGoal(goal)}
            />
          ))}
        </div>
      )}

      <CreateGoalModal
        open={createOpen}
        defaultCurrency={defaultCurrency}
        onClose={() => setCreateOpen(false)}
      />
      <AddMoneyModal
        open={addGoal != null}
        goal={addGoal}
        defaultCurrency={defaultCurrency}
        onClose={() => setAddGoal(null)}
      />
    </div>
  );
}

function ContributionsCard({ overview }: { overview: SavingsOverview }) {
  const currency = overview.baseCurrency;
  const gradientId = useId().replace(/:/g, "");
  const chartData = overview.monthlySeries;
  const empty = chartData.every((p) => p.total === 0);

  return (
    <Card className="mb-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Contributions</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Last 6 months</p>
        </div>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
          {Math.round(overview.overallPercent)}% of target
        </span>
      </div>

      <div className="mb-5 h-2.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${Math.min(100, overview.overallPercent)}%` }}
        />
      </div>

      <div className="h-44 w-full min-w-0">
        {empty ? (
          <div className="flex h-full items-center justify-center rounded-xl bg-muted/40 text-sm text-muted-foreground">
            Contributions will appear here
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={chartData}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    stopColor="oklch(0.62 0.14 155)"
                    stopOpacity={0.45}
                  />
                  <stop
                    offset="95%"
                    stopColor="oklch(0.62 0.14 155)"
                    stopOpacity={0}
                  />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              />
              <YAxis hide domain={["dataMin", "dataMax"]} />
              <Tooltip
                contentStyle={{
                  borderRadius: 12,
                  border: "0.5px solid var(--border)",
                  background: "var(--card)",
                  color: "var(--foreground)",
                }}
                formatter={(value: number) => [
                  <Money key="v" amount={value} currency={currency} />,
                  "Contributions",
                ]}
              />
              <Area
                type="monotone"
                dataKey="total"
                stroke="oklch(0.62 0.14 155)"
                strokeWidth={2.5}
                fill={`url(#${gradientId})`}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
}

function GoalCard({
  goal,
  accent,
  onAddMoney,
}: {
  goal: SavingsGoalRow;
  accent: string;
  onAddMoney: () => void;
}) {
  const paceLabel =
    goal.monthlyPace != null ? (
      <Money>
        {formatMoney(goal.monthlyPace, goal.currency)}/mo
      </Money>
    ) : goal.monthContribution !== 0 ? (
      <Money>
        {formatMoney(goal.monthContribution, goal.currency)} this month
      </Money>
    ) : null;

  return (
    <Card className="flex flex-col p-5">
      <div className="mb-4 flex items-start gap-3">
        <CategoryIcon icon={goal.icon} color={accent} size={16} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{goal.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {Math.round(goal.percent)}% saved
                {goal.deadlineMonthLabel ? (
                  <>
                    <span className="mx-1">·</span>
                    {goal.deadlineMonthLabel}
                  </>
                ) : null}
              </p>
            </div>
            <form action={deleteSavingsGoal}>
              <input type="hidden" name="id" value={goal.id} />
              <Button
                type="submit"
                variant="ghost"
                className="h-8 w-8 p-0 text-muted-foreground hover:text-loss"
                title="Delete goal"
                aria-label={`Delete ${goal.name}`}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </div>
      </div>

      <p className="text-2xl font-semibold tabular-nums tracking-tight">
        <Money amount={goal.current} currency={goal.currency} />
        <span className="ml-1.5 text-sm font-medium text-muted-foreground">
          <Money>
            of {formatMoney(goal.target, goal.currency)}
          </Money>
        </span>
      </p>

      <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full transition-all"
          style={{
            width: `${Math.min(100, goal.percent)}%`,
            backgroundColor: accent,
          }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">
          <Money>
            {formatMoney(goal.remaining, goal.currency)} to go
          </Money>
        </span>
        {paceLabel && (
          <span className="tabular-nums font-medium" style={{ color: accent }}>
            {paceLabel}
          </span>
        )}
      </div>

      <Button
        type="button"
        variant="secondary"
        className="mt-5 w-full"
        onClick={onAddMoney}
      >
        <ArrowDownUp className="h-4 w-4" />
        Adjust
      </Button>
    </Card>
  );
}

function CreateGoalModal({
  open,
  defaultCurrency,
  onClose,
}: {
  open: boolean;
  defaultCurrency: string;
  onClose: () => void;
}) {
  const symbol = currencySymbol(defaultCurrency);
  const [pending, startTransition] = useTransition();

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      await saveSavingsGoal(formData);
      onClose();
    });
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New goal"
      footer={
        <Button
          type="submit"
          form="create-goal-form"
          className="w-full"
          disabled={pending}
        >
          {pending ? "Creating…" : "Create goal"}
        </Button>
      }
    >
      <form id="create-goal-form" action={handleSubmit} className="space-y-4">
        <input type="hidden" name="currency" value={defaultCurrency} />
        <input type="hidden" name="icon" value="target" />

        <div>
          <Label htmlFor="create-goal-name">Goal name</Label>
          <Input
            id="create-goal-name"
            name="name"
            required
            placeholder="e.g. Summer vacation"
          />
        </div>

        <div>
          <Label htmlFor="create-goal-target">Target amount</Label>
          <div className="flex overflow-hidden rounded-[10px] border border-border focus-within:ring-4 focus-within:ring-primary/10">
            <span className="flex shrink-0 items-center border-r border-border bg-muted/40 px-3 text-sm tabular-nums text-muted-foreground">
              {symbol}
            </span>
            <Input
              id="create-goal-target"
              name="targetAmount"
              type="number"
              step="0.01"
              min="0.01"
              required
              placeholder="5,000"
              className="rounded-none border-0 shadow-none focus-visible:ring-0"
            />
          </div>
        </div>

        <div>
          <Label htmlFor="create-goal-deadline">
            Target date{" "}
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </Label>
          <Input
            id="create-goal-deadline"
            name="deadline"
            type="date"
            min={todayISO()}
          />
        </div>
      </form>
    </Modal>
  );
}

function AddMoneyModal({
  open,
  goal,
  defaultCurrency,
  onClose,
}: {
  open: boolean;
  goal: SavingsGoalRow | null;
  defaultCurrency: string;
  onClose: () => void;
}) {
  const symbol = currencySymbol(defaultCurrency);
  const [direction, setDirection] = useState<"add" | "withdraw">("add");
  const [amount, setAmount] = useState("100");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const maxWithdraw = goal?.current ?? 0;
  const parsedAmount = Number(amount);
  const canSubmit =
    goal != null &&
    parsedAmount > 0 &&
    !pending &&
    (direction === "add" || parsedAmount <= maxWithdraw);

  function handleSubmit(formData: FormData) {
    formData.set("direction", direction);
    setError(null);
    startTransition(async () => {
      try {
        await addSavingsContribution(formData);
        onClose();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Could not update balance",
        );
      }
    });
  }

  return (
    <Modal
      open={open && goal != null}
      onClose={onClose}
      title={
        goal ? (
          <div className="flex min-w-0 items-center gap-2.5">
            <CategoryIcon
              icon={goal.icon}
              color="oklch(0.62 0.16 250)"
              size={16}
            />
            <div className="min-w-0">
              <p className="truncate text-sm text-muted-foreground">
                {goal.name}
              </p>
              <h2 className="text-lg font-semibold tracking-tight">
                {direction === "withdraw" ? "Withdraw" : "Add money"}
              </h2>
            </div>
          </div>
        ) : (
          "Adjust"
        )
      }
      footer={
        <Button
          type="submit"
          form="add-money-form"
          className="w-full"
          disabled={!canSubmit}
        >
          {pending
            ? direction === "withdraw"
              ? "Withdrawing…"
              : "Adding…"
            : direction === "withdraw"
              ? "Withdraw from goal"
              : "Add to goal"}
        </Button>
      }
    >
      {goal && (
        <form id="add-money-form" action={handleSubmit} className="space-y-4">
          <input type="hidden" name="goalId" value={goal.id} />
          <input type="hidden" name="currency" value={defaultCurrency} />

          <div
            className="flex w-fit gap-1 rounded-full bg-muted p-0.5"
            role="group"
            aria-label="Adjustment type"
          >
            <TogglePill
              active={direction === "add"}
              onClick={() => {
                setDirection("add");
                setError(null);
              }}
            >
              Add
            </TogglePill>
            <TogglePill
              active={direction === "withdraw"}
              onClick={() => {
                setDirection("withdraw");
                setError(null);
              }}
            >
              Withdraw
            </TogglePill>
          </div>

          <div>
            <Label htmlFor="add-money-amount">
              {direction === "withdraw"
                ? "Amount to withdraw"
                : "Amount to add"}
            </Label>
            <div className="flex overflow-hidden rounded-[10px] border border-border focus-within:ring-4 focus-within:ring-primary/10">
              <span className="flex shrink-0 items-center border-r border-border bg-muted/40 px-3 text-sm tabular-nums text-muted-foreground">
                {symbol}
              </span>
              <Input
                id="add-money-amount"
                name="amount"
                type="number"
                step="0.01"
                min="0.01"
                max={direction === "withdraw" ? maxWithdraw : undefined}
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="rounded-none border-0 shadow-none focus-visible:ring-0"
              />
            </div>
            {direction === "withdraw" && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                Available{" "}
                <span className="tabular-nums">
                  {formatMoney(maxWithdraw, defaultCurrency)}
                </span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {QUICK_AMOUNTS.map((quick) => {
              const disabled =
                direction === "withdraw" && quick > maxWithdraw;
              return (
                <button
                  key={quick}
                  type="button"
                  disabled={disabled}
                  onClick={() => setAmount(String(quick))}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-sm tabular-nums transition disabled:cursor-not-allowed disabled:opacity-40",
                    Number(amount) === quick
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:bg-muted",
                  )}
                >
                  {symbol}
                  {quick}
                </button>
              );
            })}
            {direction === "withdraw" && maxWithdraw > 0 && (
              <button
                type="button"
                onClick={() =>
                  setAmount(String(Math.round(maxWithdraw * 100) / 100))
                }
                className="rounded-full border border-border px-3 py-1.5 text-sm text-muted-foreground transition hover:bg-muted"
              >
                All
              </button>
            )}
          </div>

          {error && <p className="text-xs text-loss">{error}</p>}
        </form>
      )}
    </Modal>
  );
}
