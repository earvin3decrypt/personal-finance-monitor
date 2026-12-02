"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { safeHexColor } from "@/components/category-icon";
import { Card } from "@/components/ui";
import { Money } from "@/components/money";
import { pastelHex } from "@/lib/chart-colors";
import { formatMoney, formatProgressPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  CashFlowNode,
  CashFlowRange,
  DashboardCashFlow as DashboardCashFlowData,
} from "@/lib/cash-flow";

const RANGES: CashFlowRange[] = ["1M", "3M", "12M"];
const RANGE_LABELS: Record<CashFlowRange, string> = {
  "1M": "1M",
  "3M": "3M",
  "12M": "12M",
};

const SVG_W = 500;
const SVG_H = 264;
const PAD_Y = 6;

type LayoutNode = CashFlowNode & {
  y: number;
  h: number;
  paint: string;
};

type SankeyLink = {
  id: string;
  source: LayoutNode;
  target: LayoutNode;
  amount: number;
  y0: number;
  h0: number;
  y1: number;
  h1: number;
};

function layoutSide(nodes: CashFlowNode[]): LayoutNode[] {
  const n = nodes.length;
  if (n === 0) return [];
  const gap = n >= 7 ? 10 : 12;
  const minH = n >= 7 ? 20 : 24;
  const usable = SVG_H - PAD_Y * 2 - (n - 1) * gap;
  const flexBudget = Math.max(0, usable - n * minH);
  const sum = nodes.reduce((s, node) => s + node.amount, 0);

  let y = PAD_Y;
  return nodes.map((node) => {
    const share = sum > 0 ? node.amount / sum : 1 / n;
    const h = minH + share * flexBudget;
    const item: LayoutNode = {
      ...node,
      y,
      h,
      paint: pastelHex(safeHexColor(node.color)),
    };
    y += h + gap;
    return item;
  });
}

function ribbonPath(link: SankeyLink): string {
  const x0 = 0;
  const x1 = SVG_W;
  const c0 = SVG_W * 0.44;
  const c1 = SVG_W * 0.56;
  const y0Top = link.y0;
  const y0Bot = link.y0 + link.h0;
  const y1Top = link.y1;
  const y1Bot = link.y1 + link.h1;

  return [
    `M ${x0} ${y0Top}`,
    `C ${c0} ${y0Top}, ${c1} ${y1Top}, ${x1} ${y1Top}`,
    `L ${x1} ${y1Bot}`,
    `C ${c1} ${y1Bot}, ${c0} ${y0Bot}, ${x0} ${y0Bot}`,
    "Z",
  ].join(" ");
}

function SankeyLabelColumn({
  nodes,
  align,
  activeNodeId,
  selectedId,
  baseCurrency,
  onSelect,
  onHover,
}: {
  nodes: LayoutNode[];
  align: "left" | "right";
  activeNodeId: string | null;
  selectedId: string | null;
  baseCurrency: string;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  return (
    <div
      className="relative w-[108px] shrink-0 sm:w-[152px]"
      style={{ height: SVG_H }}
    >
      {nodes.map((node) => {
        const dimmed = activeNodeId != null && activeNodeId !== node.id;
        const active = activeNodeId === node.id;
        return (
          <button
            key={node.id}
            type="button"
            onClick={() => onSelect(node.id)}
            onMouseEnter={() => onHover(node.id)}
            onFocus={() => onHover(node.id)}
            onBlur={() => onHover(null)}
            aria-pressed={selectedId === node.id}
            style={{ top: node.y + node.h / 2 }}
            className={cn(
              "absolute right-0 left-0 -translate-y-1/2 rounded-lg px-2 py-1 transition-opacity duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
              align === "right" ? "text-right" : "text-left",
              dimmed ? "opacity-35" : "opacity-100",
              active && "bg-muted/60",
            )}
          >
            <span className="block truncate text-xs font-medium leading-4 text-foreground">
              {node.name}
            </span>
            <span className="block truncate text-[11px] leading-3.5 tabular-nums text-muted-foreground">
              <Money amount={node.amount} currency={baseCurrency} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

function SankeyBarColumn({
  nodes,
  activeNodeId,
  onSelect,
  onHover,
}: {
  nodes: LayoutNode[];
  activeNodeId: string | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  return (
    <div
      className="relative w-2 shrink-0"
      style={{ height: SVG_H }}
      aria-hidden
    >
      {nodes.map((node) => {
        const dimmed = activeNodeId != null && activeNodeId !== node.id;
        return (
          <div
            key={node.id}
            onClick={() => onSelect(node.id)}
            onMouseEnter={() => onHover(node.id)}
            className={cn(
              "absolute right-0 left-0 cursor-pointer rounded-full transition-opacity duration-200",
              dimmed ? "opacity-35" : "opacity-100",
            )}
            style={{
              top: node.y,
              height: node.h,
              backgroundColor: node.paint,
            }}
          />
        );
      })}
    </div>
  );
}

export function DashboardCashFlow({ data }: { data: DashboardCashFlowData }) {
  const gradPrefix = useId().replace(/:/g, "");
  const [range, setRange] = useState<CashFlowRange>(data.defaultRange);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoveredLinkId, setHoveredLinkId] = useState<string | null>(null);

  const period = data.periods[range];
  const { baseCurrency } = data;

  const { leftNodes, rightNodes, links } = useMemo(() => {
    const left = layoutSide(period.sources);
    const right = layoutSide(period.targets);
    const total = period.totalFlow;

    if (left.length === 0 || right.length === 0 || total <= 0) {
      return { leftNodes: left, rightNodes: right, links: [] as SankeyLink[] };
    }

    const leftOffsets = new Map<string, number>(left.map((n) => [n.id, n.y]));
    const rightOffsets = new Map<string, number>(right.map((n) => [n.id, n.y]));
    const builtLinks: SankeyLink[] = [];

    for (const src of left) {
      for (const tgt of right) {
        const amount = (src.amount * tgt.amount) / total;
        if (amount <= 0) continue;
        const h0 = src.h * (amount / src.amount);
        const h1 = tgt.h * (amount / tgt.amount);
        const y0 = leftOffsets.get(src.id)!;
        const y1 = rightOffsets.get(tgt.id)!;
        leftOffsets.set(src.id, y0 + h0);
        rightOffsets.set(tgt.id, y1 + h1);

        builtLinks.push({
          id: `${src.id}__${tgt.id}`,
          source: src,
          target: tgt,
          amount,
          y0,
          h0,
          y1,
          h1,
        });
      }
    }

    return { leftNodes: left, rightNodes: right, links: builtLinks };
  }, [period]);

  const activeNodeId = hoveredId ?? selectedId;
  const activeNode =
    leftNodes.find((n) => n.id === activeNodeId) ??
    rightNodes.find((n) => n.id === activeNodeId) ??
    null;
  const activeLink =
    hoveredLinkId != null
      ? (links.find((l) => l.id === hoveredLinkId) ?? null)
      : null;

  const savingsRate =
    period.totalIncome > 0
      ? Math.max(0, (period.netCashFlow / period.totalIncome) * 100)
      : null;

  function toggleSelect(id: string) {
    setSelectedId((cur) => (cur === id ? null : id));
  }

  return (
    <Card className="mb-8 flex min-w-0 flex-col">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Cash flow</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {period.periodLabel} · How income flows into spending and savings
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {leftNodes.length > 0 && (
            <div className="hidden items-center gap-3 text-xs text-muted-foreground md:flex">
              {leftNodes.map((node) => {
                const isSelected = selectedId === node.id;
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => toggleSelect(node.id)}
                    onMouseEnter={() => setHoveredId(node.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-full px-2 py-0.5 transition-colors hover:bg-muted/60 hover:text-foreground",
                      isSelected && "bg-muted text-foreground font-medium",
                    )}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: node.paint }}
                      aria-hidden
                    />
                    <span className="max-w-[7rem] truncate">{node.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div
            className="flex items-center gap-1 rounded-lg bg-muted/50 p-1"
            role="group"
            aria-label="Cash flow range"
          >
            {RANGES.map((r) => {
              const hasData = data.periods[r].totalFlow > 0;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRange(r);
                    setSelectedId(null);
                    setHoveredId(null);
                    setHoveredLinkId(null);
                  }}
                  aria-pressed={range === r}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                    range === r
                      ? "bg-background text-foreground shadow-sm ring-1 ring-border/50"
                      : hasData
                        ? "text-muted-foreground hover:text-foreground"
                        : "text-muted-foreground/50 hover:text-muted-foreground",
                  )}
                >
                  {RANGE_LABELS[r]}
                </button>
              );
            })}
          </div>

          <Link
            href="/expenses"
            className="flex items-center gap-0.5 text-xs font-medium text-primary hover:underline"
          >
            View in expenses
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>
      </div>

      <dl className="mb-5 grid grid-cols-2 gap-x-8 gap-y-3 text-sm sm:flex sm:flex-wrap">
        <div>
          <dt className="text-xs text-muted-foreground">Inflow</dt>
          <dd className="font-semibold tabular-nums">
            <Money amount={period.totalIncome} currency={baseCurrency} />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Outflow</dt>
          <dd className="font-semibold tabular-nums">
            <Money amount={period.totalExpense} currency={baseCurrency} />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Net</dt>
          <dd
            className={cn(
              "font-semibold tabular-nums",
              period.netCashFlow > 0
                ? "text-gain"
                : period.netCashFlow < 0
                  ? "text-loss"
                  : "text-foreground",
            )}
          >
            <Money>
              {period.netCashFlow > 0 ? "+" : period.netCashFlow < 0 ? "−" : ""}
              {formatMoney(Math.abs(period.netCashFlow), baseCurrency)}
            </Money>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Savings rate</dt>
          <dd className="font-semibold tabular-nums">
            {savingsRate != null ? (
              `${Math.round(savingsRate)}%`
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </dd>
        </div>
      </dl>

      {period.totalFlow <= 0 ||
      leftNodes.length === 0 ||
      rightNodes.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 px-4 py-10 text-center">
          <p className="text-sm font-medium text-foreground">
            No cash flow activity in {period.periodLabel}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Log income and expenses to see how money moves across categories.
          </p>
          <Link
            href="/expenses"
            className="mt-3 text-xs font-medium text-primary hover:underline"
          >
            Go to Expenses
          </Link>
        </div>
      ) : (
        <>
          <div
            className="flex items-stretch gap-2 select-none"
            role="img"
            aria-label={`Cash flow for ${period.periodLabel}: ${formatMoney(period.totalIncome, baseCurrency)} in, ${formatMoney(period.totalExpense, baseCurrency)} out`}
            onMouseLeave={() => {
              setHoveredId(null);
              setHoveredLinkId(null);
            }}
          >
            <SankeyLabelColumn
              nodes={leftNodes}
              align="right"
              activeNodeId={activeNodeId}
              selectedId={selectedId}
              baseCurrency={baseCurrency}
              onSelect={toggleSelect}
              onHover={(id) => {
                if (id) setHoveredLinkId(null);
                setHoveredId(id);
              }}
            />

            <SankeyBarColumn
              nodes={leftNodes}
              activeNodeId={activeNodeId}
              onSelect={toggleSelect}
              onHover={(id) => {
                if (id) setHoveredLinkId(null);
                setHoveredId(id);
              }}
            />

            {/* Sankey ribbons */}
            <svg
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              preserveAspectRatio="none"
              className="min-w-0 flex-1 overflow-visible"
              style={{ height: SVG_H }}
              aria-hidden
            >
              <defs>
                {links.map((link) => (
                  <linearGradient
                    key={link.id}
                    id={`${gradPrefix}-${link.id}`}
                    gradientUnits="userSpaceOnUse"
                    x1="0"
                    y1="0"
                    x2={SVG_W}
                    y2="0"
                  >
                    <stop offset="0%" stopColor={link.source.paint} />
                    <stop offset="100%" stopColor={link.target.paint} />
                  </linearGradient>
                ))}
              </defs>

              {links.map((link) => {
                const isLinkHovered = hoveredLinkId === link.id;
                const matchesActiveNode =
                  activeNodeId != null &&
                  (link.source.id === activeNodeId ||
                    link.target.id === activeNodeId);

                let opacity = 0.2;
                if (hoveredLinkId != null) {
                  opacity = isLinkHovered ? 0.58 : 0.06;
                } else if (activeNodeId != null) {
                  opacity = matchesActiveNode ? 0.48 : 0.05;
                }

                return (
                  <path
                    key={link.id}
                    d={ribbonPath(link)}
                    fill={`url(#${gradPrefix}-${link.id})`}
                    fillOpacity={opacity}
                    className="cursor-pointer transition-[fill-opacity] duration-200"
                    onMouseEnter={() => {
                      setHoveredId(null);
                      setHoveredLinkId(link.id);
                    }}
                    onMouseLeave={() => setHoveredLinkId(null)}
                  />
                );
              })}
            </svg>

            <SankeyBarColumn
              nodes={rightNodes}
              activeNodeId={activeNodeId}
              onSelect={toggleSelect}
              onHover={(id) => {
                if (id) setHoveredLinkId(null);
                setHoveredId(id);
              }}
            />

            <SankeyLabelColumn
              nodes={rightNodes}
              align="left"
              activeNodeId={activeNodeId}
              selectedId={selectedId}
              baseCurrency={baseCurrency}
              onSelect={toggleSelect}
              onHover={(id) => {
                if (id) setHoveredLinkId(null);
                setHoveredId(id);
              }}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
            <span className="text-muted-foreground tabular-nums">
              {activeLink ? (
                <>
                  <span className="font-medium text-foreground">
                    {activeLink.source.name} → {activeLink.target.name}:
                  </span>{" "}
                  <Money amount={activeLink.amount} currency={baseCurrency} />{" "}
                  ({formatProgressPercent(
                    (activeLink.amount / period.totalFlow) * 100,
                  )}{" "}
                  of total flow)
                </>
              ) : activeNode ? (
                <>
                  <span className="font-medium text-foreground">
                    {activeNode.name}:
                  </span>{" "}
                  <Money amount={activeNode.amount} currency={baseCurrency} />{" "}
                  ({formatProgressPercent(
                    (activeNode.amount / period.totalFlow) * 100,
                  )}{" "}
                  of{" "}
                  {activeNode.kind === "income" || activeNode.kind === "reserve"
                    ? "inflow"
                    : "outflow"}
                  )
                </>
              ) : (
                "Select or hover a category or stream to inspect its share"
              )}
            </span>

            {selectedId && (
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="font-medium text-primary hover:underline"
              >
                Clear highlight
              </button>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
