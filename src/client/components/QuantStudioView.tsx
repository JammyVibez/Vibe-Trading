import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

interface AlphaSummary {
  id: string;
  zoo: string;
  theme: string[];
  universe: string[];
  nickname: string;
  decay_horizon: number;
}

interface AlphaDetail {
  alpha: {
    id: string;
    zoo: string;
    meta: {
      nickname: string;
      theme: string[];
      formula_latex?: string;
      columns_required?: string[];
    };
  };
  source_code?: string;
}

interface AlphaEvalResult {
  alphaId: string;
  symbol: string;
  timeframe: string;
  source: string;
  lastPrice: number;
  signalValue: number;
  direction: "Bullish" | "Bearish" | "Neutral";
  rationale: string;
  quantBias: string;
  rsi14: number;
  adx14: number;
}

interface CorrelationResponse {
  codes: string[];
  days: number;
  method: string;
  matrix: number[][];
  data_source: string;
  regime?: {
    current_regime: "DECOUPLED" | "FUSED";
    timeline: Array<{ date: string; smoothed_density: number; regime: string }>;
  };
}

interface OptionsPayoffResponse {
  entry_spot: number;
  expiry_days: number;
  net_debit_credit: number;
  max_profit: number;
  max_loss: number;
  breakevens: number[];
  spot_grid: number[];
  expiry_pnl: number[];
  current_pnl: number[];
  greeks: { delta: number; gamma: number; theta: number; vega: number; rho: number };
}

export const QuantStudioView: React.FC = () => {
  const [tab, setTab] = useState<"correlation" | "alphas" | "options">("correlation");

  // Correlation state (live market data)
  const [codes, setCodes] = useState("BTCUSDT, ETHUSDT, AAPL, GLD");
  const [days, setDays] = useState(90);
  const [corrData, setCorrData] = useState<CorrelationResponse | null>(null);
  const [corrLoading, setCorrLoading] = useState(false);
  const [corrError, setCorrError] = useState<string | null>(null);

  // Alpha Zoo state + Live Evaluation
  const [alphas, setAlphas] = useState<AlphaSummary[]>([]);
  const [selectedAlpha, setSelectedAlpha] = useState<AlphaDetail | null>(null);
  const [zooFilter, setZooFilter] = useState<string>("all");
  const [evalSymbol, setEvalSymbol] = useState("BTCUSDT");
  const [evalTf, setEvalTf] = useState("1d");
  const [evalLoading, setEvalLoading] = useState(false);
  const [evalResult, setEvalResult] = useState<AlphaEvalResult | null>(null);

  // Options state + live spot pull
  const [optSymbol, setOptSymbol] = useState("AAPL");
  const [spot, setSpot] = useState(220);
  const [strike, setStrike] = useState(225);
  const [optType, setOptType] = useState<"call" | "put">("call");
  const [expiryDays, setExpiryDays] = useState(30);
  const [vol, setVol] = useState(0.32);
  const qty = 1;
  const [optResult, setOptResult] = useState<OptionsPayoffResponse | null>(null);

  const loadCorrelation = async () => {
    setCorrLoading(true);
    setCorrError(null);
    try {
      const qs = new URLSearchParams({
        codes,
        days: String(days),
        method: "pearson",
        include_regime: "true",
      });
      const resp = await fetch(`/correlation/analysis?${qs.toString()}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || "Correlation failed");
      setCorrData(data);
    } catch (err) {
      setCorrError(err instanceof Error ? err.message : String(err));
    } finally {
      setCorrLoading(false);
    }
  };

  const loadAlphas = async (zoo: string) => {
    const qs = zoo !== "all" ? `?zoo=${encodeURIComponent(zoo)}&limit=100` : "?limit=100";
    const resp = await fetch(`/alpha/list${qs}`);
    if (resp.ok) {
      const data = await resp.json();
      setAlphas(data.alphas || []);
    }
  };

  const openAlpha = async (id: string) => {
    setEvalResult(null);
    const resp = await fetch(`/alpha/${encodeURIComponent(id)}`);
    if (resp.ok) setSelectedAlpha(await resp.json());
  };

  const evaluateAlphaLive = async () => {
    if (!selectedAlpha || !evalSymbol.trim()) return;
    setEvalLoading(true);
    try {
      const resp = await fetch("/api/alpha/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          alphaId: selectedAlpha.alpha.id,
          symbol: evalSymbol.trim(),
          timeframe: evalTf,
        }),
      });
      if (resp.ok) setEvalResult(await resp.json());
    } finally {
      setEvalLoading(false);
    }
  };

  const runOptions = async (overrideSpot?: number, overrideStrike?: number) => {
    const s = overrideSpot ?? spot;
    const k = overrideStrike ?? strike;
    const resp = await fetch("/options/payoff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entry_spot: s,
        expiry_days: expiryDays,
        volatility: vol,
        multiplier: 100,
        legs: [{ option_type: optType, strike: k, qty }],
      }),
    });
    if (resp.ok) setOptResult(await resp.json());
  };

  const fetchLiveSpotForOptions = async () => {
    if (!optSymbol.trim()) return;
    const resp = await fetch(`/api/market-data?symbol=${encodeURIComponent(optSymbol.trim())}&timeframe=1d`);
    if (!resp.ok) return;
    const data = await resp.json();
    const liveSpot = Number(data?.quant?.lastPrice);
    if (liveSpot > 0) {
      const roundedStrike = Number((liveSpot * 1.03).toFixed(2));
      setSpot(liveSpot);
      setStrike(roundedStrike);
      await runOptions(liveSpot, roundedStrike);
    }
  };

  useEffect(() => {
    void loadCorrelation();
    void loadAlphas("all");
    void fetchLiveSpotForOptions();
  }, []);

  const renderOptionsSvg = (res: OptionsPayoffResponse) => {
    const W = 720;
    const H = 220;
    const padL = 52;
    const padR = 16;
    const padT = 16;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const allPnl = [...res.expiry_pnl, ...res.current_pnl, 0];
    const minY = Math.min(...allPnl);
    const maxY = Math.max(...allPnl);
    const spanY = Math.max(1, maxY - minY);
    const toX = (i: number) => padL + (i / (res.spot_grid.length - 1)) * plotW;
    const toY = (v: number) => padT + ((maxY - v) / spanY) * plotH;

    const expPath = res.expiry_pnl
      .map((v, i) => `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(v).toFixed(1)}`)
      .join(" ");
    const curPath = res.current_pnl
      .map((v, i) => `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(v).toFixed(1)}`)
      .join(" ");
    const zeroY = toY(0);

    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
        <line
          x1={padL}
          x2={W - padR}
          y1={zeroY}
          y2={zeroY}
          stroke="currentColor"
          className="text-slate-300 dark:text-slate-700"
          strokeDasharray="4 3"
        />
        <text x={6} y={zeroY + 3} fontSize={10} className="fill-slate-500 font-mono">
          $0
        </text>
        <path d={curPath} fill="none" stroke="#6366f1" strokeWidth={1.6} strokeDasharray="3 2" />
        <path d={expPath} fill="none" stroke="#0284c7" strokeWidth={2} />
        <text x={padL} y={H - 6} fontSize={10} className="fill-slate-400 font-mono">
          Spot {res.spot_grid[0]}
        </text>
        <text x={W - padR - 64} y={H - 6} fontSize={10} className="fill-slate-400 font-mono">
          Spot {res.spot_grid[res.spot_grid.length - 1]}
        </text>
      </svg>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: "correlation", label: "Live Correlation & Regime" },
            { id: "alphas", label: "Live Alpha Factor Lab" },
            { id: "options", label: "Options Payoff & Greeks" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition ${
              tab === t.id
                ? "bg-slate-900 text-white border-slate-900 dark:bg-sky-500 dark:text-slate-950 dark:border-sky-500"
                : "border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111722] text-slate-600 dark:text-slate-300"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "correlation" && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Live Asset Codes (Binance / OKX / Bybit / Yahoo)
              </label>
              <input
                type="text"
                value={codes}
                onChange={(e) => setCodes(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm font-mono"
              />
            </div>
            <div className="w-full sm:w-28">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Lookback Days
              </label>
              <input
                type="number"
                value={days}
                min={14}
                max={365}
                onChange={(e) => setDays(Number(e.target.value) || 90)}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm font-mono tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={loadCorrelation}
              disabled={corrLoading}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer"
            >
              {corrLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              Compute Live Matrix
            </button>
          </div>

          {corrError && (
            <div className="px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
              {corrError}
            </div>
          )}

          {corrData && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Current Regime:{" "}
                  <strong className="text-slate-900 dark:text-slate-100 font-mono">
                    {corrData.regime?.current_regime ?? "N/A"}
                  </strong>
                </span>
                <span>·</span>
                <span>Aligned Days: {corrData.days}</span>
                <span>·</span>
                <span className="truncate max-w-full">Live Feeds: {corrData.data_source}</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800">
                      <th className="py-2 px-3 text-left text-slate-500">Asset</th>
                      {corrData.codes.map((c) => (
                        <th key={c} className="py-2 px-3 text-right text-slate-500">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {corrData.codes.map((rowCode, i) => (
                      <tr key={rowCode}>
                        <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {rowCode}
                        </td>
                        {corrData.matrix[i].map((val, j) => (
                          <td
                            key={j}
                            className={`py-2.5 px-3 text-right ${
                              i === j
                                ? "text-slate-400"
                                : val > 0.5
                                  ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                                  : val < -0.2
                                    ? "text-rose-600 dark:text-rose-400 font-semibold"
                                    : "text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {val.toFixed(2)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "alphas" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Vibe-Trading Alpha Factor Catalog ({alphas.length})
              </h3>
              <select
                value={zooFilter}
                onChange={(e) => {
                  setZooFilter(e.target.value);
                  void loadAlphas(e.target.value);
                }}
                className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                <option value="all">All Zoos</option>
                <option value="alpha101">alpha101</option>
                <option value="gtja191">gtja191</option>
                <option value="qlib158">qlib158</option>
                <option value="academic">academic</option>
              </select>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
              {alphas.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => openAlpha(a.id)}
                  className="w-full min-h-[48px] text-left py-2.5 px-2 hover:bg-slate-50 dark:hover:bg-slate-900/60 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {a.nickname}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {a.id} · {a.zoo} · {a.theme.join(", ")}
                    </div>
                  </div>
                  <span className="text-xs font-mono text-sky-600 dark:text-sky-400 whitespace-nowrap">
                    Inspect
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Factor Specification & Live Evaluation
            </h3>
            {selectedAlpha ? (
              <div className="space-y-3 text-xs">
                <div>
                  <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                    {selectedAlpha.alpha.meta.nickname}
                  </div>
                  <div className="font-mono text-slate-500 dark:text-slate-400">
                    {selectedAlpha.alpha.id} · {selectedAlpha.alpha.zoo}
                  </div>
                </div>
                {selectedAlpha.alpha.meta.formula_latex && (
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 font-mono text-slate-800 dark:text-slate-200 break-words">
                    {selectedAlpha.alpha.meta.formula_latex}
                  </div>
                )}

                {/* Live Alpha Test Bar */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={evalSymbol}
                    onChange={(e) => setEvalSymbol(e.target.value)}
                    placeholder="BTCUSDT, NVDA, EURUSD"
                    className="flex-1 min-w-[130px] min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-mono text-sm sm:text-xs"
                  />
                  <select
                    value={evalTf}
                    onChange={(e) => setEvalTf(e.target.value)}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                  >
                    {["1h", "4h", "1d", "1w"].map((tf) => (
                      <option key={tf} value={tf}>
                        {tf.toUpperCase()}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={evaluateAlphaLive}
                    disabled={evalLoading}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold cursor-pointer"
                  >
                    {evalLoading ? "Computing..." : "Run Live Signal"}
                  </button>
                </div>

                {evalResult && (
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {evalResult.symbol} ({evalResult.timeframe.toUpperCase()}) · Price {evalResult.lastPrice}
                      </span>
                      <span
                        className={`font-bold ${
                          evalResult.direction === "Bullish"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : evalResult.direction === "Bearish"
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {evalResult.direction} ({evalResult.signalValue})
                      </span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-400">
                      {evalResult.rationale} · Source: {evalResult.source}
                    </div>
                  </div>
                )}

                {selectedAlpha.source_code && (
                  <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 overflow-x-auto text-[11px] leading-relaxed">
                    {selectedAlpha.source_code}
                  </pre>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Select any alpha from the catalog to inspect its formula and test it against live market data.
              </p>
            )}
          </div>
        </div>
      )}

      {tab === "options" && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-end gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Underlying Ticker</label>
              <input
                type="text"
                value={optSymbol}
                onChange={(e) => setOptSymbol(e.target.value)}
                placeholder="AAPL, NVDA, BTCUSDT"
                className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-mono w-36"
              />
            </div>
            <button
              type="button"
              onClick={fetchLiveSpotForOptions}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Pull Live Spot Price
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Spot ($)</label>
              <input
                type="number"
                value={spot}
                onChange={(e) => setSpot(Number(e.target.value) || 100)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Strike ($)</label>
              <input
                type="number"
                value={strike}
                onChange={(e) => setStrike(Number(e.target.value) || 105)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Type</label>
              <select
                value={optType}
                onChange={(e) => setOptType(e.target.value as "call" | "put")}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-sm"
              >
                <option value="call">Call</option>
                <option value="put">Put</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Days to Expiry</label>
              <input
                type="number"
                value={expiryDays}
                onChange={(e) => setExpiryDays(Number(e.target.value) || 30)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">IV (e.g. 0.32)</label>
              <input
                type="number"
                step="0.02"
                value={vol}
                onChange={(e) => setVol(Number(e.target.value) || 0.3)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm font-mono tabular-nums"
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => runOptions()}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer"
              >
                Calculate
              </button>
            </div>
          </div>

          {optResult && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs font-mono tabular-nums">
                <div>
                  <div className="text-slate-500">Cost / Credit</div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    ${optResult.net_debit_credit}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Breakevens</div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {optResult.breakevens.join(", ") || "—"}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Delta</div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {optResult.greeks.delta}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Gamma</div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {optResult.greeks.gamma}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Theta / day</div>
                  <div className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                    {optResult.greeks.theta}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Vega</div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {optResult.greeks.vega}
                  </div>
                </div>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50/70 dark:bg-slate-950/50">
                <div className="text-xs text-slate-500 mb-2">
                  Payoff Diagram (Solid blue = At Expiry · Dashed indigo = Today Theoretical)
                </div>
                {renderOptionsSvg(optResult)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
