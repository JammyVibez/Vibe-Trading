import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { JournalEntry, JournalOutcome, JournalStats, SuggestedAction } from "../types";

interface PaperJournalViewProps {
  entries: JournalEntry[];
  stats: JournalStats;
  accountBalance: number;
  onRefresh: () => Promise<void>;
}

const OUTCOMES: JournalOutcome[] = [
  "OPEN",
  "WON",
  "LOST",
  "BREAKEVEN",
  "EXPIRED",
  "SAVED_BY_WAIT",
];

export const PaperJournalView: React.FC<PaperJournalViewProps> = ({
  entries,
  stats,
  accountBalance,
  onRefresh,
}) => {
  const [filter, setFilter] = useState<"ALL" | "OPEN" | "Buy" | "Sell" | "Wait">("ALL");
  const [showForm, setShowForm] = useState(false);

  const [symbol, setSymbol] = useState("BTCUSDT");
  const [timeframe, setTimeframe] = useState("4h");
  const [action, setAction] = useState<SuggestedAction>("Buy");
  const [entryZone, setEntryZone] = useState("");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [notes, setNotes] = useState("");

  const filtered = entries.filter((e) => {
    if (filter === "ALL") return true;
    if (filter === "OPEN") return e.outcome === "OPEN";
    return e.action === filter;
  });

  const handlePatch = async (id: string, patch: { outcome?: JournalOutcome; pnlPct?: number; notes?: string }) => {
    await fetch(`/api/journal/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/journal/${id}`, { method: "DELETE" });
    await onRefresh();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!symbol.trim()) return;
    await fetch("/api/journal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbol: symbol.trim().toUpperCase(),
        timeframe,
        action,
        confidence: "Medium",
        visualBias: action === "Buy" ? "Bullish" : action === "Sell" ? "Bearish" : "Neutral",
        quantBias: action === "Buy" ? "Bullish" : action === "Sell" ? "Bearish" : "Neutral",
        aligned: action !== "Wait",
        entryZone: entryZone || "Market / Limit",
        stopLoss: stopLoss || "1x ATR invalidation",
        takeProfit: takeProfit || "2R target",
        holdingPeriod: timeframe === "4h" ? "1 - 3 days" : "Intraday / Swing",
        riskUsd: Number((accountBalance * 0.01).toFixed(2)),
        outcome: "OPEN",
        pnlPct: 0,
        notes,
      }),
    });
    setShowForm(false);
    setEntryZone("");
    setStopLoss("");
    setTakeProfit("");
    setNotes("");
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* 2-4 Week Paper Audit KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-5 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Overall Win Rate</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {stats.winRate}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            {stats.closedTrades} closed · {stats.openTrades} open
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Expectancy / Trade</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              stats.expectancyPct >= 0
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {stats.expectancyPct >= 0 ? "+" : ""}
            {stats.expectancyPct}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">1% virtual risk model</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Aligned Signal Win Rate</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400 mt-1">
            {stats.alignedWinRate}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Visual + Quant agree</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Saved by "Wait"</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {stats.savedByWait}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            {stats.totalWaits} Wait calls logged
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Logged Setups</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {stats.totalLogged}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">2–4 week paper audit</div>
        </div>
      </div>

      {/* Filter & Add Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(["ALL", "OPEN", "Buy", "Sell", "Wait"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                filter === tab
                  ? "bg-slate-900 text-white border-slate-900 dark:bg-sky-500 dark:text-slate-950 dark:border-sky-500"
                  : "border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111722] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              {tab === "ALL" ? "All Setups" : tab}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {showForm ? "Cancel" : "Log Manual Paper Setup"}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] p-4 grid grid-cols-1 md:grid-cols-6 gap-3"
        >
          <input
            type="text"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder="Symbol"
            className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm font-mono"
          />
          <input
            type="text"
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            placeholder="Timeframe (4h)"
            className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm font-mono"
          />
          <select
            value={action}
            onChange={(e) => setAction(e.target.value as SuggestedAction)}
            className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-sm"
          >
            <option value="Buy">Buy</option>
            <option value="Sell">Sell</option>
            <option value="Wait">Wait</option>
          </select>
          <input
            type="text"
            value={entryZone}
            onChange={(e) => setEntryZone(e.target.value)}
            placeholder="Entry Zone"
            className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm"
          />
          <input
            type="text"
            value={stopLoss}
            onChange={(e) => setStopLoss(e.target.value)}
            placeholder="Stop Loss"
            className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm"
          />
          <button
            type="submit"
            className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
          >
            Save Entry
          </button>
          <input
            type="text"
            value={takeProfit}
            onChange={(e) => setTakeProfit(e.target.value)}
            placeholder="Take Profit"
            className="min-h-[44px] md:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm"
          />
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Setup reasoning / review notes..."
            className="min-h-[44px] md:col-span-4 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm"
          />
        </form>
      )}

      {/* Journal Cards (Mobile) + Table (Desktop) */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No paper journal entries yet. Analyze a chart in the <strong>AI Analyst Chat</strong> tab and click{" "}
            <strong>Log to Paper Journal</strong> to start your 2–4 week audit.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((item) => (
                <div key={item.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-semibold text-sm text-slate-900 dark:text-slate-100">
                        {item.symbol} · {item.timeframe}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        {item.createdAt.slice(0, 10)} · {item.visualBias}/{item.quantBias} ({item.aligned ? "Aligned" : "Mixed"})
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-sm font-bold ${
                          item.action === "Buy"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : item.action === "Sell"
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {item.action}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                        aria-label="Delete entry"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300 space-y-0.5">
                    <div>Entry: {item.entryZone}</div>
                    <div className="text-rose-600 dark:text-rose-400">SL: {item.stopLoss}</div>
                    <div className="text-emerald-600 dark:text-emerald-400">TP: {item.takeProfit}</div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={item.outcome}
                      onChange={(e) => handlePatch(item.id, { outcome: e.target.value as JournalOutcome })}
                      className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-base sm:text-xs"
                    >
                      {OUTCOMES.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.1"
                      defaultValue={item.pnlPct}
                      onBlur={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val) && val !== item.pnlPct) {
                          handlePatch(item.id, { pnlPct: val });
                        }
                      }}
                      aria-label="P&L percent"
                      className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono tabular-nums text-base sm:text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    defaultValue={item.notes}
                    placeholder="Add lesson..."
                    onBlur={(e) => {
                      if (e.target.value !== item.notes) {
                        handlePatch(item.id, { notes: e.target.value });
                      }
                    }}
                    className="w-full min-h-[44px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-transparent text-base sm:text-xs"
                  />
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                    <th className="py-3 px-4">Symbol · TF</th>
                    <th className="py-3 px-3">Action</th>
                    <th className="py-3 px-3">Visual / Quant</th>
                    <th className="py-3 px-3">Entry / Stop / TP</th>
                    <th className="py-3 px-3">Outcome</th>
                    <th className="py-3 px-3">P&L %</th>
                    <th className="py-3 px-3">Notes</th>
                    <th className="py-3 px-3 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filtered.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {item.symbol}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {item.timeframe} · {item.createdAt.slice(0, 10)}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            item.action === "Buy"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : item.action === "Sell"
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          {item.action}
                        </span>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.confidence} · ${item.riskUsd}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                        <div>
                          {item.visualBias} / {item.quantBias}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.aligned ? "Aligned" : "Mixed / Conflict"}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-[11px] text-slate-700 dark:text-slate-300 max-w-xs">
                        <div>E: {item.entryZone}</div>
                        <div className="text-rose-600 dark:text-rose-400">SL: {item.stopLoss}</div>
                        <div className="text-emerald-600 dark:text-emerald-400">TP: {item.takeProfit}</div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <select
                          value={item.outcome}
                          onChange={(e) => handlePatch(item.id, { outcome: e.target.value as JournalOutcome })}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                        >
                          {OUTCOMES.map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <input
                          type="number"
                          step="0.1"
                          defaultValue={item.pnlPct}
                          onBlur={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val) && val !== item.pnlPct) {
                              handlePatch(item.id, { pnlPct: val });
                            }
                          }}
                          className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-transparent font-mono tabular-nums text-xs"
                        />
                      </td>
                      <td className="py-3 px-3 min-w-[180px]">
                        <input
                          type="text"
                          defaultValue={item.notes}
                          placeholder="Add lesson..."
                          onBlur={(e) => {
                            if (e.target.value !== item.notes) {
                              handlePatch(item.id, { notes: e.target.value });
                            }
                          }}
                          className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-800 bg-transparent text-xs"
                        />
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="p-1.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                          aria-label="Delete entry"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
