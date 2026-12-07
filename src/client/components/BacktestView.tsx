import React, { useState } from "react";
import { Loader2, Play } from "lucide-react";
import { BacktestOutput, StrategyId } from "../types";
import { EquityCurveChart } from "./PriceChart";

const STRATEGIES: Array<{ id: StrategyId; name: string; desc: string }> = [
  {
    id: "ema_crossover",
    name: "EMA 20 / 50 Trend Crossover",
    desc: "Long when EMA20 crosses above EMA50 on prior close; exits on reverse cross.",
  },
  {
    id: "rsi_pullback",
    name: "RSI Pullback in Uptrend",
    desc: "Buys dips (RSI < 42) while price holds above EMA50; takes profit at RSI > 68.",
  },
  {
    id: "atr_breakout",
    name: "20-Bar High Breakout",
    desc: "Enters momentum breakouts above 20-bar high; trails stop at 10-bar low.",
  },
  {
    id: "trend_discount",
    name: "EMA Discount Pullback (SMC Style)",
    desc: "Waits for price to retrace to or below EMA20 inside an EMA20 > EMA50 uptrend.",
  },
];

export const BacktestView: React.FC = () => {
  const [symbol, setSymbol] = useState("BTCUSDT");
  const [timeframe, setTimeframe] = useState("1d");
  const [strategy, setStrategy] = useState<StrategyId>("trend_discount");
  const [capital, setCapital] = useState(10000);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BacktestOutput | null>(null);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!symbol.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/backtest/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: symbol.trim(),
          timeframe,
          strategy,
          initialCapital: capital,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || "Backtest failed");
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleRun}
        className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] p-5 space-y-4"
      >
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Live-Data Strategy Backtest Lab
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tests real historical OHLCV bars (Binance / OKX / Bybit / Gate / Yahoo Finance) with no-lookahead next-bar open execution and 0.1% fee per side.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Symbol
            </label>
            <input
              type="text"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              placeholder="BTCUSDT, AAPL, NVDA, EURUSD"
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm font-mono"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Timeframe
            </label>
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-sm font-mono"
            >
              {["15m", "1h", "4h", "1d", "1w"].map((tf) => (
                <option key={tf} value={tf}>
                  {tf.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Strategy
            </label>
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as StrategyId)}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-sm"
            >
              {STRATEGIES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Initial Capital ($)
            </label>
            <input
              type="number"
              value={capital}
              onChange={(e) => setCapital(Number(e.target.value) || 10000)}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm font-mono tabular-nums"
            />
          </div>
          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              {loading ? "Running..." : "Run Backtest"}
            </button>
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          {STRATEGIES.find((s) => s.id === strategy)?.desc}
        </p>

        {error && (
          <div className="px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
      </form>

      {result && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-5 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Strategy Total Return</div>
              <div
                className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                  result.metrics.total_return >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {(result.metrics.total_return * 100).toFixed(2)}%
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Final ${result.metrics.final_value.toLocaleString()}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Buy & Hold Benchmark</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {(result.metrics.benchmark_return * 100).toFixed(2)}%
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                {result.bars_tested} bars · {result.source}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Sharpe Ratio</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {result.metrics.sharpe}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                CAGR {(result.metrics.annual_return * 100).toFixed(1)}%
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Max Drawdown</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-1">
                {(result.metrics.max_drawdown * 100).toFixed(2)}%
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Peak-to-trough</div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Win Rate · Trades</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {(result.metrics.win_rate * 100).toFixed(1)}%
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                {result.metrics.trade_count} trades
              </div>
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Equity Curve vs. Buy & Hold ({result.symbol} · {result.timeframe.toUpperCase()})
              </span>
              <span className="font-mono">
                {result.start_date.slice(0, 10)} → {result.end_date.slice(0, 10)}
              </span>
            </div>
            <EquityCurveChart curve={result.equity_curve} />
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Trade Log ({result.trade_log.length})
            </div>

            {/* Mobile Trade Cards */}
            <div className="sm:hidden divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums text-xs">
              {result.trade_log.slice().reverse().slice(0, 30).map((t, idx) => (
                <div key={idx} className="p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">
                      {t.entry_date.slice(0, 10)} → {t.exit_date.slice(0, 10)}
                    </span>
                    <span
                      className={`font-semibold ${
                        t.return_pct >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {t.return_pct >= 0 ? "+" : ""}
                      {t.return_pct}% ({t.pnl >= 0 ? "+" : ""}${t.pnl})
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                    <span>Entry: {t.entry_price}</span>
                    <span>Exit: {t.exit_price}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Entry Date</th>
                    <th className="py-2.5 px-3">Exit Date</th>
                    <th className="py-2.5 px-3">Entry Price</th>
                    <th className="py-2.5 px-3">Exit Price</th>
                    <th className="py-2.5 px-3">Return %</th>
                    <th className="py-2.5 px-4 text-right">Net P&L ($)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {result.trade_log.slice().reverse().slice(0, 30).map((t, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 px-4">{t.entry_date.slice(0, 16).replace("T", " ")}</td>
                      <td className="py-2.5 px-3">{t.exit_date.slice(0, 16).replace("T", " ")}</td>
                      <td className="py-2.5 px-3">{t.entry_price}</td>
                      <td className="py-2.5 px-3">{t.exit_price}</td>
                      <td
                        className={`py-2.5 px-3 font-semibold ${
                          t.return_pct >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {t.return_pct >= 0 ? "+" : ""}
                        {t.return_pct}%
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-semibold ${
                          t.pnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {t.pnl >= 0 ? "+" : ""}${t.pnl}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
