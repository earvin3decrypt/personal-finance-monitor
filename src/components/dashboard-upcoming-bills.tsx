import Link from "next/link";
import { CalendarClock, ChevronRight, Plus } from "lucide-react";
import { resolveCategoryIcon } from "@/components/category-icon";
import { MerchantIcon } from "@/components/merchant-icon";
import { Card } from "@/components/ui";
import { Money } from "@/components/money";
import type { BillRow } from "@/lib/bills";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

const VISIBLE_LIMIT = 5;

function formatShortDueDate(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
  }).format(d);
}

function resolveBillFallbackIcon(bill: BillRow): string {
  const icon = bill.categoryIcon ?? "tag";
  const byName = resolveCategoryIcon(icon, bill.name);
  if (byName !== "tag") return byName;
  if (bill.categoryName) {
    const byCategory = resolveCategoryIcon(icon, bill.categoryName);
    if (byCategory !== "tag") return byCategory;
  }
  return "receipt";
}

function renderDueText(bill: BillRow) {
  const shortDate = formatShortDueDate(bill.nextDueDate);

  if (bill.status === "overdue") {
    return (
      <p className="text-xs font-medium leading-4 text-loss">
        {shortDate ? `${shortDate} · Overdue` : "Overdue"}
      </p>
    );
  }
  if (bill.status === "due-soon") {
    const label =
      bill.daysUntilDue === 0
        ? "Due today"
        : bill.daysUntilDue === 1
          ? "Tomorrow"
          : (shortDate ?? "Due soon");
    return (
      <p className="text-xs font-medium leading-4 text-amber-600 dark:text-amber-400">
        {label}
      </p>
    );
  }
  return (
    <p className="text-xs leading-4 text-muted-foreground">
      {shortDate ?? "No due date"}
    </p>
  );
}

export function DashboardUpcomingBills({
  bills,
  baseCurrency,
  monthlyTotalBase,
  dueInSevenDays,
}: {
  bills: BillRow[];
  baseCurrency: string;
  monthlyTotalBase: number;
  dueInSevenDays: number;
}) {
  const activeBills = bills.filter((b) => b.status !== "ended");
  const visible = activeBills.slice(0, VISIBLE_LIMIT);
  const overdueCount = activeBills.filter((b) => b.status === "overdue").length;

  return (
    <Card className="flex h-full flex-col">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Upcoming bills</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {activeBills.length === 0 ? (
              "Track recurring bills and due dates"
            ) : overdueCount > 0 ? (
              `${overdueCount} overdue · ${dueInSevenDays} due in 7 days`
            ) : dueInSevenDays > 0 ? (
              `${dueInSevenDays} due in the next 7 days`
            ) : (
              <>
                {activeBills.length} scheduled ·{" "}
                <Money>
                  {formatMoney(monthlyTotalBase, baseCurrency)} / mo
                </Money>
              </>
            )}
          </p>
        </div>
        <Link
          href="/bills"
          className="flex shrink-0 items-center gap-0.5 text-xs font-medium text-primary hover:underline"
        >
          View all
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <CalendarClock className="h-5 w-5" aria-hidden />
          </span>
          <p className="mt-3 text-sm font-medium text-foreground">
            No upcoming bills
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Add subscriptions or recurring expenses to get due reminders.
          </p>
          <Link
            href="/bills?new=1"
            className="mt-3 inline-flex items-center gap-1 rounded-md text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/10"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            Add bill
          </Link>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-border/70">
            {visible.map((bill) => {
              const meta = [
                bill.categoryName,
                bill.subcategoryName,
                bill.billingCycle === "year" ? "Yearly" : "Monthly",
              ]
                .filter(Boolean)
                .join(" · ");
              const isIncome = bill.type === "income";

              return (
                <li key={bill.id}>
                  <Link
                    href="/bills"
                    className="-mx-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl px-2 py-2.5 transition-colors duration-200 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/10"
                  >
                    <MerchantIcon
                      name={bill.name}
                      fallbackIcon={resolveBillFallbackIcon(bill)}
                      color={bill.categoryColor ?? undefined}
                      size={16}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium leading-5 text-foreground">
                        {bill.name}
                      </p>
                      <p className="truncate text-xs leading-4 text-muted-foreground">
                        {meta}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p
                        className={cn(
                          "text-sm font-medium tabular-nums leading-5",
                          isIncome ? "text-gain" : "text-foreground",
                        )}
                      >
                        <Money>
                          {isIncome ? "+" : "−"}
                          {formatMoney(bill.amount, bill.currency)}
                        </Money>
                      </p>
                      {renderDueText(bill)}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-3 text-xs">
            <span className="tabular-nums text-muted-foreground">
              {activeBills.length > visible.length ? (
                <>
                  Showing {visible.length} of {activeBills.length} ·{" "}
                  <Money>{formatMoney(monthlyTotalBase, baseCurrency)} / mo</Money>
                </>
              ) : (
                <>
                  Monthly total{" "}
                  <span className="font-semibold text-foreground">
                    <Money amount={monthlyTotalBase} currency={baseCurrency} />
                  </span>
                </>
              )}
            </span>
            <Link
              href="/bills?new=1"
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              Add bill
            </Link>
          </div>
        </>
      )}
    </Card>
  );
}
