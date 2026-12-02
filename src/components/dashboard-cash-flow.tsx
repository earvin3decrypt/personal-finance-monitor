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
  CashFlowLink,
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

const STAGE_W = 200;
const PAD_Y = 8;
const MIN_H = 264;
const MAX_H = 460;

type LayoutNode = CashFlowNode & {
  y: number;
  h: number;
  paint: string;
};

type LayoutLink = CashFlowLink & {
  id: string;
  sourceNode: LayoutNode;
  targetNode: LayoutNode;
  y0: number;
  h0: number;
  y1: number;
  h1: number;
};

function chartHeight(leafCount: number): number {
  return Math.min(MAX_H, Math.max(MIN_H, leafCount * 28 + PAD_Y * 2));
}

function layoutColumn(
  nodes: CashFlowNode[],
  height: number,
  opts: { minBar: number; gap: number },
): LayoutNode[] {
  const n = nodes.length;
  if (n === 0) return [];
  const usable = height - PAD_Y * 2 - (n - 1) * opts.gap;
  const flexBudget = Math.max(0, usable - n * opts.minBar);
  const sum = nodes.reduce((s, node) => s + node.amount, 0);

  let y = PAD_Y;
  return nodes.map((node) => {
    const share = sum > 0 ? node.amount / sum : 1 / n;
    const h = opts.minBar + share * flexBudget;
    const item: LayoutNode = {
      ...node,
      y,
      h,
      paint: pastelHex(safeHexColor(node.color)),
    };
    y += h + opts.gap;
    return item;
  });
}

function layoutChart(
  nodes: CashFlowNode[],
  links: CashFlowLink[],
  height: number,
): { layoutNodes: LayoutNode[]; layoutLinks: LayoutLink[] } {
  const byCol: CashFlowNode[][] = [[], [], []];
  for (const n of nodes) {
    byCol[n.column]?.push(n);
  }

  const groups = byCol[1] ?? [];
  const leaves = byCol[2] ?? [];
  const orderedLeaves: CashFlowNode[] = [];
  for (const g of groups) {
    orderedLeaves.push(...leaves.filter((l) => l.parentId === g.id));
  }
  for (const l of leaves) {
    if (!orderedLeaves.includes(l)) orderedLeaves.push(l);
  }

  const sourceNodes = layoutColumn(byCol[0] ?? [], height, {
    minBar: 36,
    gap: 10,
  });
  const groupNodes = layoutColumn(groups, height, { minBar: 28, gap: 10 });
  const leafNodes = layoutColumn(orderedLeaves, height, {
    minBar: 20,
    gap: 6,
  });

  const layoutNodes = [...sourceNodes, ...groupNodes, ...leafNodes];
  const nodeMap = new Map(layoutNodes.map((n) => [n.id, n]));

  const outSum = new Map<string, number>();
  const inSum = new Map<string, number>();
  for (const link of links) {
    outSum.set(link.source, (outSum.get(link.source) ?? 0) + link.amount);
    inSum.set(link.target, (inSum.get(link.target) ?? 0) + link.amount);
  }

  const srcOffsets = new Map<string, number>();
  const tgtOffsets = new Map<string, number>();
  for (const n of layoutNodes) {
    srcOffsets.set(n.id, n.y);
    tgtOffsets.set(n.id, n.y);
  }

  const layoutLinks: LayoutLink[] = [];
  for (const link of links) {
    const sourceNode = nodeMap.get(link.source);
    const targetNode = nodeMap.get(link.target);
    if (!sourceNode || !targetNode || link.amount <= 0) continue;

    const out = outSum.get(link.source) ?? 0;
    const inn = inSum.get(link.target) ?? 0;
    const h0 = out > 0 ? sourceNode.h * (link.amount / out) : 0;
    const h1 = inn > 0 ? targetNode.h * (link.amount / inn) : 0;
    const y0 = srcOffsets.get(sourceNode.id)!;
    const y1 = tgtOffsets.get(targetNode.id)!;
    srcOffsets.set(sourceNode.id, y0 + h0);
    tgtOffsets.set(targetNode.id, y1 + h1);

    layoutLinks.push({
      ...link,
      id: `${link.source}__${link.target}`,
      sourceNode,
      targetNode,
      y0,
      h0,
      y1,
      h1,
    });
  }

  return { layoutNodes, layoutLinks };
}

function ribbonPath(link: LayoutLink): string {
  const x0 = 0;
  const x1 = STAGE_W;
  const c0 = STAGE_W * 0.42;
  const c1 = STAGE_W * 0.58;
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

function pathNodeIds(
  startId: string,
  nodes: CashFlowNode[],
  links: CashFlowLink[],
): Set<string> {
  const out = new Map<string, string[]>();
  const inn = new Map<string, string[]>();
  for (const n of nodes) {
    out.set(n.id, []);
    inn.set(n.id, []);
  }
  for (const l of links) {
    if (!out.has(l.source)) out.set(l.source, []);
    if (!inn.has(l.target)) inn.set(l.target, []);
    out.get(l.source)!.push(l.target);
    inn.get(l.target)!.push(l.source);
  }

  const seen = new Set<string>([startId]);

  // Upstream only: ancestors up to Salaire.
  const upQueue = [startId];
  while (upQueue.length > 0) {
    const id = upQueue.shift()!;
    for (const prev of inn.get(id) ?? []) {
      if (seen.has(prev)) continue;
      seen.add(prev);
      upQueue.push(prev);
    }
  }

  // Downstream only: descendants down to leaves.
  const downQueue = [startId];
  while (downQueue.length > 0) {
    const id = downQueue.shift()!;
    for (const next of out.get(id) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      downQueue.push(next);
    }
  }

  return seen;
}

function SankeyLabelColumn({
  nodes,
  align,
  height,
  compact,
  activeNodeId,
  selectedId,
  highlightedIds,
  baseCurrency,
  onSelect,
  onHover,
}: {
  nodes: LayoutNode[];
  align: "left" | "right";
  height: number;
  compact?: boolean;
  activeNodeId: string | null;
  selectedId: string | null;
  highlightedIds: Set<string> | null;
  baseCurrency: string;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  return (
    <div
      className={cn(
        "relative shrink-0",
        align === "right"
          ? "w-[104px] sm:w-[132px]"
          : "w-[140px] sm:w-[190px]",
      )}
      style={{ height }}
    >
      {nodes.map((node) => {
        const dimmed =
          highlightedIds != null && !highlightedIds.has(node.id);
        const active = activeNodeId === node.id;
        return (
          <button
            key={node.id}
            type="button"
            onClick={() => onSelect(node.id)}
            onMouseEnter={() => onHover(node.id)}
            onMouseLeave={() => onHover(null)}
            onFocus={() => onHover(node.id)}
            onBlur={() => onHover(null)}
            aria-pressed={selectedId === node.id}
            style={{ top: node.y + node.h / 2 }}
            className={cn(
              "absolute right-0 left-0 -translate-y-1/2 rounded-lg px-1.5 py-0.5 transition-opacity duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
              align === "right" ? "text-right" : "text-left",
              dimmed ? "opacity-35" : "opacity-100",
              active && "bg-muted/60",
            )}
          >
            {compact ? (
              <span className="flex items-baseline justify-between gap-1.5">
                <span className="min-w-0 truncate text-xs font-medium leading-5 text-foreground">
                  {node.name}
                </span>
                <span className="shrink-0 text-[11px] leading-5 tabular-nums text-muted-foreground">
                  <Money amount={node.amount} currency={baseCurrency} />
                </span>
              </span>
            ) : (
              <>
                <span className="block truncate text-xs font-medium leading-4 text-foreground">
                  {node.name}
                </span>
                <span className="block truncate text-[11px] leading-3.5 tabular-nums text-muted-foreground">
                  <Money amount={node.amount} currency={baseCurrency} />
                </span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}

function SankeyBarColumn({
  nodes,
  height,
  activeNodeId,
  highlightedIds,
  onSelect,
  onHover,
  sideLabels,
}: {
  nodes: LayoutNode[];
  height: number;
  activeNodeId: string | null;
  highlightedIds: Set<string> | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  /** Compact labels drawn immediately left of each bar (for middle column). */
  sideLabels?: {
    baseCurrency: string;
    selectedId: string | null;
  };
}) {
  return (
    <div className="relative w-2 shrink-0" style={{ height }} aria-hidden={!sideLabels}>
      {nodes.map((node) => {
        const dimmed =
          highlightedIds != null && !highlightedIds.has(node.id);
        const active = activeNodeId === node.id;
        return (
          <div key={node.id}>
            {sideLabels && (
              <button
                type="button"
                onClick={() => onSelect(node.id)}
                onMouseEnter={() => onHover(node.id)}
                onMouseLeave={() => onHover(null)}
                aria-pressed={sideLabels.selectedId === node.id}
                style={{ top: node.y + node.h / 2 }}
                className={cn(
                  "absolute right-full mr-2 -translate-y-1/2 rounded-md bg-card/80 px-1.5 py-0.5 text-right shadow-sm backdrop-blur-[2px] transition-opacity duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
                  dimmed ? "opacity-35" : "opacity-100",
                  active && "ring-1 ring-border",
                )}
              >
                <span className="block max-w-[6.5rem] truncate text-xs font-medium leading-4 text-foreground">
                  {node.name}
                </span>
                <span className="block truncate text-[11px] leading-3.5 tabular-nums text-muted-foreground">
                  <Money
                    amount={node.amount}
                    currency={sideLabels.baseCurrency}
                  />
                </span>
              </button>
            )}
            <div
              onClick={() => onSelect(node.id)}
              onMouseEnter={() => onHover(node.id)}
              onMouseLeave={() => onHover(null)}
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
          </div>
        );
      })}
    </div>
  );
}

function RibbonStage({
  links,
  height,
  gradPrefix,
  stageKey,
  highlightedIds,
  hoveredLinkId,
  onHoverLink,
  onSelectTarget,
}: {
  links: LayoutLink[];
  height: number;
  gradPrefix: string;
  stageKey: string;
  highlightedIds: Set<string> | null;
  hoveredLinkId: string | null;
  onHoverLink: (id: string | null) => void;
  onSelectTarget: (targetId: string) => void;
}) {
  return (
    <svg
      viewBox={`0 0 ${STAGE_W} ${height}`}
      preserveAspectRatio="none"
      className="min-w-0 flex-1 overflow-visible"
      style={{ height }}
      aria-hidden
    >
      <defs>
        {links.map((link) => (
          <linearGradient
            key={link.id}
            id={`${gradPrefix}-${stageKey}-${link.id}`}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="0"
            x2={STAGE_W}
            y2="0"
          >
            <stop offset="0%" stopColor={link.sourceNode.paint} />
            <stop offset="100%" stopColor={link.targetNode.paint} />
          </linearGradient>
        ))}
      </defs>
      {links.map((link) => {
        const isLinkHovered = hoveredLinkId === link.id;
        const matchesActive =
          highlightedIds != null &&
          highlightedIds.has(link.source) &&
          highlightedIds.has(link.target);

        let opacity = 0.22;
        if (hoveredLinkId != null) {
          opacity = isLinkHovered ? 0.58 : 0.05;
        } else if (highlightedIds != null) {
          opacity = matchesActive ? 0.5 : 0.05;
        }

        return (
          <path
            key={link.id}
            d={ribbonPath(link)}
            fill={`url(#${gradPrefix}-${stageKey}-${link.id})`}
            fillOpacity={opacity}
            className="cursor-pointer transition-[fill-opacity] duration-200"
            onClick={() => onSelectTarget(link.target)}
            onMouseEnter={() => onHoverLink(link.id)}
            onMouseLeave={() => onHoverLink(null)}
          />
        );
      })}
    </svg>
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

  const leafCount = period.nodes.filter((n) => n.column === 2).length;
  const height = chartHeight(leafCount);

  const { layoutNodes, layoutLinks } = useMemo(
    () => layoutChart(period.nodes, period.links, height),
    [period, height],
  );

  const sourceNodes = layoutNodes.filter((n) => n.column === 0);
  const groupNodes = layoutNodes.filter((n) => n.column === 1);
  const leafNodes = layoutNodes.filter((n) => n.column === 2);

  const stage1Links = layoutLinks.filter(
    (l) => l.sourceNode.column === 0 && l.targetNode.column === 1,
  );
  const stage2Links = layoutLinks.filter(
    (l) => l.sourceNode.column === 1 && l.targetNode.column === 2,
  );

  const activeNodeId = hoveredId ?? selectedId;
  const highlightedIds = useMemo(() => {
    if (!activeNodeId) return null;
    return pathNodeIds(activeNodeId, period.nodes, period.links);
  }, [activeNodeId, period.nodes, period.links]);

  const activeNode =
    layoutNodes.find((n) => n.id === activeNodeId) ?? null;
  const selectedNode =
    selectedId != null
      ? (layoutNodes.find((n) => n.id === selectedId) ?? null)
      : null;
  const expensesHref = (() => {
    if (selectedNode?.categoryId == null) return "/expenses";
    const params = new URLSearchParams({
      category: String(selectedNode.categoryId),
    });
    if (range !== "1M") params.set("scope", "all");
    return `/expenses?${params.toString()}`;
  })();
  const activeLink =
    hoveredLinkId != null
      ? (layoutLinks.find((l) => l.id === hoveredLinkId) ?? null)
      : null;

  const savingsRate =
    period.totalIncome > 0
      ? Math.max(0, (period.netCashFlow / period.totalIncome) * 100)
      : null;

  const hasChart =
    period.totalFlow > 0 &&
    period.nodes.some((n) => n.column === 0) &&
    period.nodes.some((n) => n.column === 1 || n.column === 2);

  function toggleSelect(id: string) {
    setSelectedId((cur) => (cur === id ? null : id));
  }

  function hoverNode(id: string | null) {
    if (id) setHoveredLinkId(null);
    setHoveredId(id);
  }

  return (
    <Card className="mb-8 flex min-w-0 flex-col">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Cash flow</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {period.periodLabel} · How salary flows into categories and details
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {sourceNodes.length > 0 && (
            <div className="hidden items-center gap-3 text-xs text-muted-foreground md:flex">
              {sourceNodes.map((node) => {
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
                      isSelected && "bg-muted font-medium text-foreground",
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
            href={expensesHref}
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

      {!hasChart ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 px-4 py-10 text-center">
          <p className="text-sm font-medium text-foreground">
            No cash flow activity in {period.periodLabel}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Log salary and expenses to see how money moves across categories.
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
            className="flex min-w-0 items-stretch gap-0 select-none"
            role="img"
            aria-label={`Cash flow for ${period.periodLabel}: ${formatMoney(period.totalIncome, baseCurrency)} in, ${formatMoney(period.totalExpense, baseCurrency)} out`}
            onMouseLeave={() => {
              setHoveredId(null);
              setHoveredLinkId(null);
            }}
          >
            <SankeyLabelColumn
              nodes={sourceNodes}
              align="right"
              height={height}
              activeNodeId={activeNodeId}
              selectedId={selectedId}
              highlightedIds={highlightedIds}
              baseCurrency={baseCurrency}
              onSelect={toggleSelect}
              onHover={hoverNode}
            />

            <SankeyBarColumn
              nodes={sourceNodes}
              height={height}
              activeNodeId={activeNodeId}
              highlightedIds={highlightedIds}
              onSelect={toggleSelect}
              onHover={hoverNode}
            />

            <RibbonStage
              links={stage1Links}
              height={height}
              gradPrefix={gradPrefix}
              stageKey="s1"
              highlightedIds={highlightedIds}
              hoveredLinkId={hoveredLinkId}
              onHoverLink={(id) => {
                if (id) setHoveredId(null);
                setHoveredLinkId(id);
              }}
              onSelectTarget={toggleSelect}
            />

            <SankeyBarColumn
              nodes={groupNodes}
              height={height}
              activeNodeId={activeNodeId}
              highlightedIds={highlightedIds}
              onSelect={toggleSelect}
              onHover={hoverNode}
              sideLabels={{ baseCurrency, selectedId }}
            />

            <RibbonStage
              links={stage2Links}
              height={height}
              gradPrefix={gradPrefix}
              stageKey="s2"
              highlightedIds={highlightedIds}
              hoveredLinkId={hoveredLinkId}
              onHoverLink={(id) => {
                if (id) setHoveredId(null);
                setHoveredLinkId(id);
              }}
              onSelectTarget={toggleSelect}
            />

            <SankeyBarColumn
              nodes={leafNodes}
              height={height}
              activeNodeId={activeNodeId}
              highlightedIds={highlightedIds}
              onSelect={toggleSelect}
              onHover={hoverNode}
            />

            <SankeyLabelColumn
              nodes={leafNodes}
              align="left"
              height={height}
              compact
              activeNodeId={activeNodeId}
              selectedId={selectedId}
              highlightedIds={highlightedIds}
              baseCurrency={baseCurrency}
              onSelect={toggleSelect}
              onHover={hoverNode}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
            <span className="text-muted-foreground tabular-nums">
              {activeLink ? (
                <>
                  <span className="font-medium text-foreground">
                    {activeLink.sourceNode.name} → {activeLink.targetNode.name}:
                  </span>{" "}
                  <Money amount={activeLink.amount} currency={baseCurrency} />{" "}
                  ({formatProgressPercent(
                    (activeLink.amount / period.totalFlow) * 100,
                  )}{" "}
                  of flow)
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
                  {activeNode.kind === "income" ? "inflow" : "outflow"}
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
