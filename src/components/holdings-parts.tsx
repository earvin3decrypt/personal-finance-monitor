"use client";

import type { ReactNode } from "react";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export const ALLOCATION_COLORS = [
  "oklch(0.74 0.1 55)",
  "oklch(0.68 0.1 250)",
  "oklch(0.74 0.07 230)",
  "oklch(0.7 0.1 145)",
  "oklch(0.72 0.09 30)",
  "oklch(0.68 0.08 290)",
];

export function allocationColor(index: number): string {
  return ALLOCATION_COLORS[index % ALLOCATION_COLORS.length]!;
}

export function formatSignedMoney(amount: number, currency: string): string {
  const formatted = formatMoney(Math.abs(amount), currency);
  if (amount > 0) return `+${formatted}`;
  if (amount < 0) return `−${formatted}`;
  return formatted;
}

export function SummaryMetric({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="min-w-0 text-right">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-semibold tabular-nums">{value}</p>
    </div>
  );
}

export type AllocationItem = {
  id: number;
  symbol: string;
  color: string;
  weight: number;
};

export function AllocationBar({
  items,
  hoveredId,
  onHover,
  filterIds,
  onToggleFilter,
  onClearFilter,
}: {
  items: AllocationItem[];
  hoveredId: number | null;
  onHover: (id: number | null) => void;
  filterIds: number[];
  onToggleFilter: (id: number) => void;
  onClearFilter: () => void;
}) {
  const filterActive = filterIds.length > 0;
  const filterSet = new Set(filterIds);

  return (
    <div className="mb-6" onMouseLeave={() => onHover(null)}>
      <div className="flex h-3 items-end overflow-hidden rounded-full bg-muted">
        {items.map(({ id, symbol, color, weight }) => {
          if (weight <= 0) return null;
          const hovered = hoveredId === id;
          const filtered = filterSet.has(id);
          const dimmed =
            (hoveredId != null && !hovered) || (filterActive && !filtered);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={filtered}
              aria-label={`${symbol}, ${weight.toFixed(1)}%`}
              title={`${symbol} ${weight.toFixed(1)}%`}
              className={cn(
                "min-w-0 origin-bottom rounded-none transition-[opacity,height,transform] duration-200 first:rounded-l-full last:rounded-r-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                hovered ? "h-3.5" : "h-3",
                dimmed ? "opacity-35" : "opacity-100",
                filtered && "ring-1 ring-inset ring-foreground/30",
              )}
              style={{
                width: `${Math.max(weight, 0.4)}%`,
                backgroundColor: color,
              }}
              onMouseEnter={() => onHover(id)}
              onFocus={() => onHover(id)}
              onBlur={() => onHover(null)}
              onClick={() => onToggleFilter(id)}
            />
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {items.map(({ id, symbol, color, weight }) => {
          const hovered = hoveredId === id;
          const filtered = filterSet.has(id);
          const dimmed =
            (hoveredId != null && !hovered) || (filterActive && !filtered);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={filtered}
              aria-label={`${symbol}, ${weight.toFixed(1)}%`}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-1 py-0.5 text-xs transition-opacity duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                dimmed ? "opacity-40" : "opacity-100",
                hovered || filtered
                  ? "text-foreground"
                  : "text-muted-foreground",
              )}
              onMouseEnter={() => onHover(id)}
              onFocus={() => onHover(id)}
              onBlur={() => onHover(null)}
              onClick={() => onToggleFilter(id)}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: color }}
                aria-hidden
              />
              <span
                className={cn(
                  "font-medium",
                  (hovered || filtered) && "text-foreground",
                )}
              >
                {symbol}
              </span>
              <span className="tabular-nums">{weight.toFixed(1)}%</span>
            </button>
          );
        })}
        {filterActive && (
          <button
            type="button"
            onClick={onClearFilter}
            className="rounded-md text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            Show all
          </button>
        )}
      </div>
    </div>
  );
}
