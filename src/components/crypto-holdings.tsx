"use client";

import {
  Fragment,
  useEffect,
  useMemo,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { Pencil, Plus } from "lucide-react";
import { deleteCryptoHolding } from "@/app/actions/crypto";
import { CryptoEditModal } from "@/components/crypto-edit-modal";
import { CryptoIcon } from "@/components/crypto-icon";
import {
  CryptoTradeModal,
  type TradeMode,
} from "@/components/crypto-trade-modal";
import {
  AllocationBar,
  allocationColor,
  formatSignedMoney,
  SummaryMetric,
} from "@/components/holdings-parts";
import { Money } from "@/components/money";
import { Button, PlValue } from "@/components/ui";
import type { CryptoTradeRow } from "@/lib/crypto-trades";
import { formatDate, formatMoney, formatPercent } from "@/lib/format";
import type { CryptoWithMetrics } from "@/lib/portfolio";
import { cn } from "@/lib/utils";

export type CryptoRow = CryptoWithMetrics & {
  updatedAt?: string;
  firstPurchaseDate?: string;
};

type AccountOption = { id: number; name: string; currency: string };

export function CryptoHoldingsTable({
  holdings,
  tradesBySymbol,
  accounts,
  baseCurrency,
  cryptoTotalBase,
  netWorthBase,
}: {
  holdings: CryptoRow[];
  tradesBySymbol: Record<string, CryptoTradeRow[]>;
  accounts: AccountOption[];
  baseCurrency: string;
  cryptoTotalBase: number;
  netWorthBase: number;
}) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [filterIds, setFilterIds] = useState<number[]>([]);
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [editing, setEditing] = useState<CryptoRow | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [tradeMode, setTradeMode] = useState<TradeMode | null>(null);
  const [tradePreset, setTradePreset] = useState<CryptoRow | null>(null);

  useEffect(() => {
    const ids = new Set(holdings.map((h) => h.id));
    if (expandedId != null && !ids.has(expandedId)) {
      setExpandedId(null);
    }
    setFilterIds((current) => {
      const next = current.filter((id) => ids.has(id));
      return next.length === current.length ? current : next;
    });
  }, [holdings, expandedId]);

  const invested = useMemo(
    () =>
      holdings.reduce((sum, h) => sum + (h.costTotalBase ?? 0), 0),
    [holdings],
  );
  const unrealizedPl = cryptoTotalBase - invested;
  const totalReturnPercent =
    invested > 0 ? ((cryptoTotalBase - invested) / invested) * 100 : null;
  const netWorthShare =
    netWorthBase > 0 ? (cryptoTotalBase / netWorthBase) * 100 : null;

  const rows = useMemo(() => {
    return holdings.map((h, index) => {
      const weight =
        cryptoTotalBase > 0 && h.marketValueBase != null
          ? (h.marketValueBase / cryptoTotalBase) * 100
          : 0;
      return {
        holding: h,
        color: allocationColor(index),
        weight,
      };
    });
  }, [holdings, cryptoTotalBase]);

  const legend = useMemo(
    () =>
      [...rows]
        .sort((a, b) => b.weight - a.weight)
        .map(({ holding, color, weight }) => ({
          id: holding.id,
          symbol: holding.symbol,
          color,
          weight,
        })),
    [rows],
  );

  const filterActive = filterIds.length > 0;
  const filterSet = useMemo(() => new Set(filterIds), [filterIds]);

  const visibleRows = useMemo(() => {
    if (!filterActive) return rows;
    return rows.filter((row) => filterSet.has(row.holding.id));
  }, [rows, filterActive, filterSet]);

  const currencyBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const h of holdings) {
      if (h.marketValueBase == null) continue;
      const key = h.priceCurrency ?? h.currency;
      map.set(key, (map.get(key) ?? 0) + h.marketValueBase);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [holdings]);

  function toggleFilter(id: number) {
    setFilterIds((current) =>
      current.includes(id)
        ? current.filter((x) => x !== id)
        : [...current, id],
    );
  }

  function openTrade(mode: TradeMode, holding: CryptoRow | null = null) {
    setTradePreset(holding);
    setTradeMode(mode);
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          Holdings
          {holdings.length > 0 && (
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
              {holdings.length}
            </span>
          )}
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => openTrade("buy")}
          >
            Buy
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => openTrade("sell")}
            disabled={holdings.length === 0}
          >
            Sell
          </Button>
          <Button type="button" onClick={() => setIsAdding(true)}>
            <Plus className="h-4 w-4" />
            Add crypto
          </Button>
        </div>
      </div>

      {holdings.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No crypto yet. Buy or add a coin to start tracking.
        </p>
      ) : (
        <>
          <div className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
                <Money amount={cryptoTotalBase} currency={baseCurrency} />
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {totalReturnPercent != null && (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
                      totalReturnPercent >= 0
                        ? "bg-gain/15 text-gain"
                        : "bg-loss/15 text-loss",
                    )}
                  >
                    {formatPercent(totalReturnPercent)}
                  </span>
                )}
                <span className="text-xs text-muted-foreground">
                  total return
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 sm:gap-6">
              <SummaryMetric
                label="Invested"
                value={<Money amount={invested} currency={baseCurrency} />}
              />
              <SummaryMetric
                label="Unrealized P/L"
                value={
                  <span
                    className={cn(
                      "tabular-nums",
                      unrealizedPl >= 0 ? "text-gain" : "text-loss",
                    )}
                  >
                    <Money>
                      {formatSignedMoney(unrealizedPl, baseCurrency)}
                    </Money>
                  </span>
                }
              />
              <SummaryMetric
                label="Share of net worth"
                value={
                  <span className="tabular-nums">
                    {netWorthShare != null
                      ? `${netWorthShare.toFixed(1)}%`
                      : "—"}
                  </span>
                }
              />
            </div>
          </div>

          {cryptoTotalBase > 0 && (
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
                  <th className="pb-2.5 pr-4">Holding</th>
                  <th className="pb-2.5 pr-4 text-right">Qty</th>
                  <th className="pb-2.5 pr-4 text-right">Avg cost / Price</th>
                  <th className="pb-2.5 pr-4 text-right">Value</th>
                  <th className="pb-2.5 text-right">P/L</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map(({ holding: h }) => {
                  const trades =
                    tradesBySymbol[h.symbol.toUpperCase()] ?? [];
                  const firstBuyDate =
                    h.firstPurchaseDate ??
                    trades
                      .filter((t) => t.side === "buy")
                      .map((t) => t.date)
                      .sort()[0];
                  const isExpanded = expandedId === h.id;
                  const isHovered = hoveredId === h.id;
                  const priceCurrency = h.priceCurrency ?? h.currency;

                  return (
                    <Fragment key={h.id}>
                      <tr
                        className={cn(
                          "cursor-pointer border-b border-border/50 transition-colors duration-150 hover:bg-muted/40",
                          isExpanded && "bg-muted/40",
                          isHovered && !isExpanded && "bg-muted/30",
                        )}
                        onMouseEnter={() => setHoveredId(h.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        onClick={() =>
                          setExpandedId((current) =>
                            current === h.id ? null : h.id,
                          )
                        }
                      >
                        <td className="py-3.5 pr-4">
                          <div className="flex items-start gap-3">
                            <CryptoIcon symbol={h.symbol} size="md" />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold">
                                  {h.symbol}
                                </span>
                                <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                                  Crypto
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                {h.name}
                              </p>
                              {(firstBuyDate || trades.length > 0) && (
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  {firstBuyDate && (
                                    <span>
                                      Since {formatDate(firstBuyDate)}
                                    </span>
                                  )}
                                  {firstBuyDate && trades.length > 0 && " · "}
                                  {trades.length > 0 && (
                                    <span>
                                      {trades.length}{" "}
                                      {trades.length === 1
                                        ? "trade"
                                        : "trades"}
                                    </span>
                                  )}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 pr-4 text-right tabular-nums">
                          {h.quantity}
                        </td>
                        <td className="py-3.5 pr-4 text-right">
                          <div className="flex flex-col items-end">
                            <span className="tabular-nums font-medium">
                              {h.currentPrice != null ? (
                                <Money
                                  amount={h.currentPrice}
                                  currency={priceCurrency}
                                />
                              ) : (
                                "—"
                              )}
                              {h.priceStale && h.currentPrice != null && (
                                <span className="ml-1 text-xs text-amber-600">
                                  *
                                </span>
                              )}
                            </span>
                            <span className="text-xs tabular-nums text-muted-foreground">
                              cost{" "}
                              {h.costBasis != null ? (
                                <Money
                                  amount={h.costBasis}
                                  currency={h.currency}
                                />
                              ) : (
                                "—"
                              )}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 pr-4 text-right tabular-nums font-medium">
                          {h.marketValueBase != null ? (
                            <Money
                              amount={h.marketValueBase}
                              currency={baseCurrency}
                            />
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-3.5 text-right">
                          <div className="flex flex-col items-end">
                            {h.pl != null ? (
                              <span
                                className={cn(
                                  "tabular-nums font-medium",
                                  h.pl >= 0 ? "text-gain" : "text-loss",
                                )}
                              >
                                <Money>
                                  {formatSignedMoney(h.pl, baseCurrency)}
                                </Money>
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                            {h.plPercent != null && (
                              <span
                                className={cn(
                                  "text-xs tabular-nums",
                                  h.pl != null && h.pl >= 0
                                    ? "text-gain"
                                    : "text-loss",
                                )}
                              >
                                {formatPercent(h.plPercent)}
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
                            <CryptoDetailPanel
                              holding={h}
                              trades={trades}
                              onBuy={() => openTrade("buy", h)}
                              onSell={() => openTrade("sell", h)}
                              onEdit={() => setEditing(h)}
                            />
                          </td>
                        </tr>
                      )}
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
                  cryptoTotalBase > 0 ? (val / cryptoTotalBase) * 100 : 0;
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
              Market value{" "}
              <Money amount={cryptoTotalBase} currency={baseCurrency} />
            </p>
          </div>
        </>
      )}

      <CryptoEditModal
        holding={editing}
        open={editing !== null || isAdding}
        onClose={() => {
          setEditing(null);
          setIsAdding(false);
        }}
      />

      {tradeMode && (
        <CryptoTradeModal
          mode={tradeMode}
          holdings={holdings}
          accounts={accounts}
          presetHolding={tradePreset}
          open={tradeMode !== null}
          onClose={() => {
            setTradeMode(null);
            setTradePreset(null);
          }}
        />
      )}
    </>
  );
}

function CryptoDetailPanel({
  holding,
  trades,
  onBuy,
  onSell,
  onEdit,
}: {
  holding: CryptoRow;
  trades: CryptoTradeRow[];
  onBuy: () => void;
  onSell: () => void;
  onEdit: () => void;
}) {
  const [pendingDelete, startDeleteTransition] = useTransition();
  const priceCurrency = holding.priceCurrency ?? holding.currency;
  const avgCost = holding.costBasis;
  const totalCost = holding.costTotal;
  const marketValue = holding.marketValue;
  const totalGains = holding.pl;
  const totalGainsPercent = holding.plPercent;

  function handleDelete(formData: FormData) {
    if (
      !confirm(
        `Delete holding “${holding.symbol}”? This also removes its opening trade history.`,
      )
    ) {
      return;
    }
    startDeleteTransition(async () => {
      await deleteCryptoHolding(formData);
    });
  }

  return (
    <div
      className="rounded-xl bg-muted/20 px-4 py-4"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        <Button type="button" className="h-9" onClick={onBuy}>
          Buy
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="h-9"
          onClick={onSell}
        >
          Sell
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="h-9"
          onClick={onEdit}
        >
          <Pencil className="h-3.5 w-3.5" />
          Edit
        </Button>
        <form action={handleDelete}>
          <input type="hidden" name="id" value={holding.id} />
          <button
            type="submit"
            disabled={pendingDelete}
            className="rounded-md px-2 py-1.5 text-xs font-medium text-loss/80 transition hover:text-loss disabled:opacity-50"
          >
            Delete holding
          </button>
        </form>
      </div>

      <div className="mb-4 flex flex-wrap divide-x divide-border/70 rounded-lg border border-border/60 bg-card/60">
        <CompactStat
          label="Total cost"
          value={
            totalCost != null ? (
              <Money amount={totalCost} currency={holding.currency} />
            ) : (
              "—"
            )
          }
        />
        <CompactStat
          label="Avg purchase"
          value={
            avgCost != null ? (
              <Money amount={avgCost} currency={holding.currency} />
            ) : (
              "—"
            )
          }
        />
        <CompactStat
          label="Current price"
          value={
            holding.currentPrice != null ? (
              <>
                <Money
                  amount={holding.currentPrice}
                  currency={priceCurrency}
                />
                {holding.priceStale && (
                  <span className="ml-1 text-xs text-amber-600">*</span>
                )}
              </>
            ) : (
              "—"
            )
          }
        />
        <CompactStat
          label="Market value"
          value={
            marketValue != null ? (
              <Money amount={marketValue} currency={priceCurrency} />
            ) : (
              "—"
            )
          }
        />
        <CompactStat
          label="Total gains"
          value={
            totalGains != null ? (
              <PlValue value={totalGains} percent={totalGainsPercent} />
            ) : (
              "—"
            )
          }
        />
        <CompactStat label="Transactions" value={String(trades.length)} />
      </div>

      {trades.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No trades yet. Use Buy or Sell to record your first trade.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
                <th className="pb-2 pr-3 font-medium">Date</th>
                <th className="pb-2 pr-3 font-medium">Side</th>
                <th className="pb-2 pr-3 text-right font-medium">Qty</th>
                <th className="pb-2 pr-3 text-right font-medium">Amount</th>
                <th className="pb-2 font-medium">Account</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((trade) => (
                <tr
                  key={`${trade.source}-${trade.id}`}
                  className="border-b border-border/40"
                >
                  <td className="py-2 pr-3 tabular-nums text-muted-foreground">
                    {formatDate(trade.date)}
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={cn(
                        "rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                        trade.side === "buy"
                          ? "bg-loss/10 text-loss"
                          : "bg-gain/10 text-gain",
                      )}
                    >
                      {trade.side}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {trade.quantity ?? "—"}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    <Money>
                      {trade.side === "buy" ? "−" : "+"}
                      {formatMoney(trade.amount, trade.currency)}
                    </Money>
                  </td>
                  <td className="py-2 text-muted-foreground">
                    {trade.accountName}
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
