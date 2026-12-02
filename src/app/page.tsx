import type { Metadata } from "next";
import Link from "next/link";
import { unstable_noStore as noStore } from "next/cache";
import { ChevronRight } from "lucide-react";
import { db } from "@/db";
import { categories, expenses, accounts } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { ensureTodaySnapshot, getPortfolioHistory } from "@/lib/snapshot";
import { applyDueInterest } from "@/lib/interest";
import { getPortfolioSummary } from "@/lib/portfolio";
import {
  buildNetWorthChartData,
  computeSnapshotTrend,
  filterMultiSeriesForRange,
} from "@/lib/chart-data";
import {
  displayTransactionTitle,
  formatMoney,
  formatRelativeDate,
  todayISO,
} from "@/lib/format";
import {
  Card,
  OfflineBanner,
  PageHeader,
  StatCard,
} from "@/components/ui";
import { BreakdownDonut, NetWorthChart } from "@/components/charts";
import { BREAKDOWN_COLORS, NET_WORTH_COLOR } from "@/lib/chart-colors";
import { CategoryIcon } from "@/components/category-icon";
import { DashboardCashFlow } from "@/components/dashboard-cash-flow";
import { DashboardUpcomingBills } from "@/components/dashboard-upcoming-bills";
import { DashboardRefreshButton } from "@/components/dashboard-refresh-button";
import { BillAlertsBell } from "@/components/bill-alerts-bell";
import { Money } from "@/components/money";
import { getBills } from "@/lib/bills";
import { getDashboardCashFlow } from "@/lib/cash-flow";

export const metadata: Metadata = {
  title: "Dashboard | Personal Finance Monitor",
  description: "Net worth, portfolio trend, and recent activity",
};

export default async function DashboardPage() {
  noStore();
  await applyDueInterest();
  await ensureTodaySnapshot();
  const summary = await getPortfolioSummary();
  const history = getPortfolioHistory();
  const today = todayISO();

  const [billsData, cashFlow] = await Promise.all([
    getBills(),
    getDashboardCashFlow(),
  ]);
  const alertBills = billsData.bills.filter(
    (b) => b.status === "overdue" || b.status === "due-soon",
  );

  const recentExpenses = db
    .select({
      id: expenses.id,
      amount: expenses.amount,
      currency: expenses.currency,
      description: expenses.description,
      date: expenses.date,
      type: expenses.type,
      categoryName: categories.name,
      categoryColor: categories.color,
      categoryIcon: categories.icon,
      accountName: accounts.name,
    })
    .from(expenses)
    .innerJoin(categories, eq(expenses.categoryId, categories.id))
    .innerJoin(accounts, eq(expenses.accountId, accounts.id))
    .orderBy(desc(expenses.date), desc(expenses.id))
    .limit(5)
    .all();

  const chartData = buildNetWorthChartData(history, summary, today);
  const chartData1M = filterMultiSeriesForRange(chartData, "1M");

  const sparklines = {
    netWorth: chartData1M.map((d) => d.total),
    investments: chartData1M.map((d) => d.investments),
    cash: chartData1M.map((d) => d.cash),
    crypto: chartData1M.map((d) => d.crypto),
  };

  const breakdown = [
    { name: "Cash", value: summary.cashTotalBase },
    { name: "Investments", value: summary.investmentsTotalBase },
    ...(summary.cryptoTotalBase > 0
      ? [{ name: "Crypto", value: summary.cryptoTotalBase }]
      : []),
  ];

  const netWorthTrend = computeSnapshotTrend(
    history,
    summary.netWorthBase,
    (row) => row.totalValueBase,
  );
  const investmentsTrend = computeSnapshotTrend(
    history,
    summary.investmentsTotalBase,
    (row) => row.investmentsValueBase,
  );
  const cashTrend = computeSnapshotTrend(
    history,
    summary.cashTotalBase,
    (row) => row.cashValueBase,
  );
  const cryptoTrend = computeSnapshotTrend(
    history,
    summary.cryptoTotalBase,
    (row) => row.cryptoValueBase,
  );

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Your net worth and recent activity"
        action={
          <div className="flex items-center gap-2">
            <BillAlertsBell bills={alertBills} />
            <DashboardRefreshButton />
          </div>
        }
      />
      <OfflineBanner
        fxStale={summary.fxStale}
        pricesStale={summary.pricesStale}
        refreshAction={<DashboardRefreshButton />}
      />

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total net worth"
          value={formatMoney(summary.netWorthBase, summary.baseCurrency)}
          trend={netWorthTrend}
          sparklineData={sparklines.netWorth}
          accentColor={NET_WORTH_COLOR}
        />
        <StatCard
          label="Investments"
          value={formatMoney(
            summary.investmentsTotalBase,
            summary.baseCurrency,
          )}
          href="/portfolio"
          trend={investmentsTrend}
          sparklineData={sparklines.investments}
          accentColor={BREAKDOWN_COLORS.Investments}
        />
        <StatCard
          label="Cash balance"
          value={formatMoney(summary.cashTotalBase, summary.baseCurrency)}
          href="/accounts"
          trend={cashTrend}
          sparklineData={sparklines.cash}
          accentColor={BREAKDOWN_COLORS.Cash}
        />
        <StatCard
          label="Crypto balance"
          value={formatMoney(summary.cryptoTotalBase, summary.baseCurrency)}
          href="/crypto"
          trend={cryptoTrend}
          sparklineData={sparklines.crypto}
          accentColor={BREAKDOWN_COLORS.Crypto}
        />
      </div>

      <div className="mb-8 grid gap-6 lg:grid-cols-3">
        <Card className="flex flex-col lg:col-span-2">
          <NetWorthChart
            data={chartData}
            currency={summary.baseCurrency}
            title="Portfolio performance"
          />
        </Card>
        <Card className="flex h-full flex-col">
          <h2 className="mb-4 text-sm font-medium text-muted-foreground">
            Asset allocation
          </h2>
          <BreakdownDonut data={breakdown} currency={summary.baseCurrency} />
          <Link
            href="/accounts"
            className="mt-auto flex items-center gap-0.5 pt-8 text-xs font-medium text-primary hover:underline"
          >
            View full allocation
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </Card>
      </div>

      <DashboardCashFlow data={cashFlow} />

      <div className="grid items-stretch gap-6 lg:grid-cols-2">
        <Card className="flex h-full flex-col">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Recent transactions</h2>
            <Link
              href="/expenses"
              className="flex items-center gap-0.5 text-xs font-medium text-primary hover:underline"
            >
              View all
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {recentExpenses.length === 0 ? (
            <p className="text-sm text-muted-foreground">No transactions yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {recentExpenses.map((e) => (
                <li
                  key={e.id}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 py-3 first:pt-0 last:pb-0"
                >
                  <CategoryIcon
                    icon={e.categoryIcon}
                    color={e.categoryColor}
                    size={16}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium leading-5">
                      {displayTransactionTitle(e.description, e.categoryName)}
                    </p>
                    <p className="truncate text-xs leading-4 text-muted-foreground">
                      {e.categoryName}
                      {e.accountName ? ` · ${e.accountName}` : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p
                      className={`text-sm font-medium tabular-nums leading-5 ${
                        e.type === "income" ? "text-gain" : "text-foreground"
                      }`}
                    >
                      <Money>
                        {e.type === "income" ? "+" : "−"}
                        {formatMoney(e.amount, e.currency)}
                      </Money>
                    </p>
                    <p className="text-xs leading-4 text-muted-foreground">
                      {formatRelativeDate(e.date, today)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <DashboardUpcomingBills
          bills={billsData.bills}
          baseCurrency={billsData.baseCurrency}
          monthlyTotalBase={billsData.monthlyTotalBase}
          dueInSevenDays={billsData.dueInSevenDays}
        />
      </div>
    </>
  );
}
