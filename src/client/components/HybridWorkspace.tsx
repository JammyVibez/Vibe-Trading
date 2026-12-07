import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  CandlestickChart,
  ExternalLink,
  ImagePlus,
  Loader2,
  Newspaper,
  Radar,
  TrendingUp,
  X,
} from "lucide-react";
import {
  AgentSession,
  ConfluenceReport,
  HybridBrief,
  WatchlistScanItem,
} from "../types";
import { fetchJsonWithWarmup } from "../apiClient";
import { HybridBriefCard } from "./HybridBriefCard";
import { MarkdownMessage } from "./MarkdownMessage";
import { EquityCurveChart, MarketPriceChart } from "./PriceChart";

interface HybridWorkspaceProps {
  session: AgentSession | null;
  accountBalance: number;
  onSessionUpdated: (session: AgentSession) => void;
  onLogToJournal: (brief: HybridBrief, quant?: ConfluenceReport) => Promise<void>;
}

const TIMEFRAMES = ["5m", "15m", "30m", "1h", "4h", "1d", "1w"];

const WatchlistScanTable: React.FC<{
  items: WatchlistScanItem[];
  onAnalyzeSymbol: (symbol: string, timeframe: string) => void;
}> = ({ items, onAnalyzeSymbol }) => {
  if (!items || items.length === 0) return null;
  const sorted = [...items].sort((a, b) => b.score - a.score);

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-[#111722] overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-900 dark:text-slate-100">
          Live Market Scanner ({sorted.length} Assets Ranked Bullish → Bearish)
        </span>
        <span className="text-slate-500 dark:text-slate-400">
          Tap Analyze for full Buy/Sell, R:R &amp; MT5/Bybit/Exness steps
        </span>
      </div>

      {/* Mobile Card List */}
      <div className="sm:hidden divide-y divide-slate-200 dark:divide-slate-800">
        {sorted.map((item) => (
          <div key={item.symbol} className="p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-mono font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {item.symbol}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {item.timeframe.toUpperCase()} · {item.source}
                </div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {item.lastPrice}
                </div>
                <div
                  className={`text-xs font-medium ${
                    item.changePct >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {item.changePct >= 0 ? "+" : ""}
                  {item.changePct}%
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span
                className={`font-semibold ${
                  item.quantBias === "Bullish"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : item.quantBias === "Bearish"
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-amber-600 dark:text-amber-400"
                }`}
              >
                {item.quantBias} · {item.trend}
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                RSI {item.rsi14} · ADX {item.adx14}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {item.priceZone.split(" ")[0]} · {item.lastEvent}
              </span>
              <button
                type="button"
                onClick={() => onAnalyzeSymbol(item.symbol.replace("-", ""), item.timeframe)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                Analyze
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-4">Asset</th>
              <th className="py-2.5 px-3 text-right">Price</th>
              <th className="py-2.5 px-3 text-right">Change</th>
              <th className="py-2.5 px-3">Bias</th>
              <th className="py-2.5 px-3">Structure & Zone</th>
              <th className="py-2.5 px-3 text-right">RSI · ADX</th>
              <th className="py-2.5 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {sorted.map((item) => (
              <tr key={item.symbol} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                <td className="py-2.5 px-4 whitespace-nowrap">
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {item.symbol}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {item.timeframe.toUpperCase()} · {item.source}
                  </div>
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {item.lastPrice}
                </td>
                <td
                  className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                    item.changePct >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {item.changePct >= 0 ? "+" : ""}
                  {item.changePct}%
                </td>
                <td className="py-2.5 px-3 whitespace-nowrap">
                  <span
                    className={`font-semibold ${
                      item.quantBias === "Bullish"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : item.quantBias === "Bearish"
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {item.quantBias}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                  <div>{item.trend}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.priceZone.split(" ")[0]} · {item.lastEvent}
                  </div>
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  {item.rsi14} · {item.adx14}
                </td>
                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onAnalyzeSymbol(item.symbol.replace("-", ""), item.timeframe)}
                    className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Analyze
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const HybridWorkspace: React.FC<HybridWorkspaceProps> = ({
  session,
  accountBalance,
  onSessionUpdated,
  onLogToJournal,
}) => {
  const [prompt, setPrompt] = useState("");
  const [symbolOverride, setSymbolOverride] = useState("");
  const [timeframeOverride, setTimeframeOverride] = useState("4h");
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>("image/png");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("Analyzing chart & live market tools...");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const readImageFile = (file: File) => {
    if (file.type && !file.type.startsWith("image/")) {
      setErrorMsg("Please select a PNG, JPG, or WEBP TradingView screenshot.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl.includes(",")) {
        setErrorMsg("Could not read image file.");
        return;
      }

      // Fast path for already compact PNG/JPG/WEBP under 150KB
      const supportedMime = /^data:(image\/(?:png|jpeg|webp));base64,/i.exec(dataUrl);
      if (supportedMime && file.size <= 150 * 1024) {
        const commaIdx = dataUrl.indexOf(",");
        setImageBase64(dataUrl.slice(commaIdx + 1));
        setImageMime(supportedMime[1].toLowerCase());
        setPreviewUrl(dataUrl);
        setErrorMsg(null);
        return;
      }

      // Downscale & JPEG-compress screenshots (e.g. mobile/4K PNGs) via canvas for fast upload & Vision processing
      const img = new Image();
      img.onload = () => {
        const maxDim = 1080;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          const commaIdx = dataUrl.indexOf(",");
          setImageBase64(dataUrl.slice(commaIdx + 1));
          setImageMime(file.type || "image/png");
          setPreviewUrl(dataUrl);
          setErrorMsg(null);
          return;
        }
        ctx.fillStyle = "#0b0f17";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressedUrl = canvas.toDataURL("image/jpeg", 0.8);
        const commaIdx = compressedUrl.indexOf(",");
        setImageBase64(compressedUrl.slice(commaIdx + 1));
        setImageMime("image/jpeg");
        setPreviewUrl(compressedUrl);
        setErrorMsg(null);
      };
      img.onerror = () => {
        setErrorMsg("Unsupported image format. Please upload a PNG, JPG, or WEBP screenshot.");
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith("image/")) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            readImageFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [session?.turns.length, busy]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [prompt]);

  const clearImage = () => {
    setImageBase64(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const submitPrompt = async (customText?: string, forcedSymbol?: string, forcedTf?: string) => {
    if (busy) return;
    const text = (customText ?? prompt).trim();
    const sym = (forcedSymbol ?? symbolOverride).trim();
    const tf = forcedTf ?? timeframeOverride;

    if (!text && !imageBase64 && !sym) {
      setErrorMsg("Ask a market question, attach a TradingView screenshot, or enter a ticker.");
      return;
    }

    setBusy(true);
    setErrorMsg(null);

    if (imageBase64) {
      setBusyLabel("Uploading chart & pulling live exchange candles...");
      const localPreview = previewUrl;
      const phaseTimer = window.setTimeout(() => {
        setBusyLabel("Running Gemini Vision, Convex memory audit & MT5/Bybit/Exness plan...");
      }, 3500);
      try {
        const { ok, status, data } = await fetchJsonWithWarmup("/api/hybrid/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: session?.id,
            imageBase64,
            imageMimeType: imageMime,
            symbol: sym,
            timeframe: tf,
            message: text,
            accountBalance,
          }),
          onWarmupRetry: (attempt, maxRetries) => {
            setBusyLabel(`Server is waking up... automatically retrying chart analysis (${attempt}/${maxRetries})...`);
          },
        });
        if (!ok) throw new Error(data.detail || `Chart analysis failed (HTTP ${status})`);

        const updated: AgentSession = data.session;
        if (localPreview && updated?.turns?.length >= 2) {
          const userTurn = updated.turns[updated.turns.length - 2];
          if (userTurn.role === "user") userTurn.previewUrl = localPreview;
        }
        onSessionUpdated(updated);
        clearImage();
        if (!customText) setPrompt("");
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        window.clearTimeout(phaseTimer);
        setBusy(false);
      }
      return;
    }

    // Conversational Agentic Tool + Google Search Mode
    const composedMessage = sym
      ? `${text || `Analyze ${sym} ${tf} and tell me whether to Buy, Sell, or Wait and teach me why.`} (${sym} ${tf})`
      : text;

    setBusyLabel("Running live market tools, technical confluence & web news search...");
    if (!customText) setPrompt("");

    try {
      const { ok, status, data } = await fetchJsonWithWarmup("/api/hybrid/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: session?.id,
          message: composedMessage,
          accountBalance,
        }),
        onWarmupRetry: (attempt, maxRetries) => {
          setBusyLabel(`Server is waking up... automatically retrying research (${attempt}/${maxRetries})...`);
        },
      });
      if (!ok) throw new Error(data.detail || `Research request failed (HTTP ${status})`);
      onSessionUpdated(data.session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      if (!customText) setPrompt(text);
    } finally {
      setBusy(false);
    }
  };

  const turns = session?.turns ?? [];

  return (
    <div
      className="flex flex-col min-h-[calc(100vh-5.5rem)]"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        const f = e.dataTransfer.files?.[0];
        if (f) readImageFile(f);
      }}
    >
      {/* Centered Conversational Stream */}
      <div className="flex-1 max-w-4xl w-full mx-auto pb-8 space-y-6">
        {turns.length === 0 ? (
          <div className="pt-8 md:pt-14 pb-4 space-y-8">
            <div className="space-y-2.5 max-w-2xl">
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                What market or chart are we analyzing?
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                Paste a TradingView screenshot (<kbd className="font-mono text-xs px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700">Ctrl+V</kbd>), ask for live market news, scan bullish or bearish stocks & crypto, or get a step-by-step Buy/Sell breakdown.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-left p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] hover:border-sky-400 dark:hover:border-sky-600 transition space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <ImagePlus className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  Analyze a TradingView Screenshot
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Upload or paste a chart image to pair Gemini Vision structure reading with live quant confluence & R:R rules.
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  submitPrompt(
                    "Scan top crypto pairs on the 4H timeframe, check recent crypto news, and tell me which coins look bullish or bearish right now and why."
                  )
                }
                className="text-left p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] hover:border-sky-400 dark:hover:border-sky-600 transition space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Radar className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Which Crypto Is Bullish or Bearish?
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Live watchlist scan across BTC, ETH, SOL, BNB, XRP, AVAX, LINK & DOGE ranked by structure, RSI & ADX.
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  submitPrompt(
                    "Search today's stock market news and scan major US stocks to recommend which stocks look strongest to trade or invest in right now, and teach me the reasoning."
                  )
                }
                className="text-left p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] hover:border-sky-400 dark:hover:border-sky-600 transition space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Newspaper className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Market News & Stock Recommendations
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Combines live Google Search market headlines with real SPY, QQQ, NVDA, AAPL, MSFT, TSLA & AMD data.
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  submitPrompt(
                    "Analyze BTCUSDT 4h using all trading tools (Market Structure, SMC, Indicators, Volume POC, Fibonacci, Higher Timeframe). Tell me whether I should Buy, Sell, or Wait and teach me how you analyzed it."
                  )
                }
                className="text-left p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121826] hover:border-sky-400 dark:hover:border-sky-600 transition space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <TrendingUp className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  Full Tool Analysis & Teaching: BTCUSDT 4H
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Step-by-step Buy/Sell/Wait decision, Entry/SL/TP sizing, and causal lesson on why price may move that way.
                </p>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-6 pt-2">
            {turns.map((turn) => (
              <div key={turn.id}>
                {turn.role === "user" ? (
                  <div className="flex justify-end">
                    <div className="max-w-2xl rounded-2xl bg-slate-200/75 dark:bg-[#1e2636] px-4 py-3 text-sm text-slate-900 dark:text-slate-100 space-y-2">
                      {turn.previewUrl && (
                        <img
                          src={turn.previewUrl}
                          alt="Uploaded chart screenshot"
                          className="max-h-56 rounded-lg border border-slate-300 dark:border-slate-700 object-contain bg-black"
                        />
                      )}
                      <div className="whitespace-pre-wrap leading-relaxed">{turn.content}</div>
                      {turn.hasImage && !turn.previewUrl && (
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          Chart screenshot attached
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3.5">
                    <div className="w-7 h-7 rounded-lg bg-sky-600/15 dark:bg-sky-500/20 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0 mt-0.5">
                      <CandlestickChart className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0 space-y-4">
                      {turn.toolsUsed && turn.toolsUsed.length > 0 && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-medium text-slate-700 dark:text-slate-300">Tools run:</span>
                          {turn.toolsUsed.map((tool, i) => (
                            <React.Fragment key={tool}>
                              {i > 0 && <span aria-hidden="true">·</span>}
                              <span>{tool}</span>
                            </React.Fragment>
                          ))}
                        </div>
                      )}

                      {/* Prose explanation when NOT redundant with a brief summary */}
                      {(!turn.brief || turn.content !== turn.brief.summary) && (
                        <MarkdownMessage content={turn.content} />
                      )}

                      {turn.scanResults && turn.scanResults.length > 0 && (
                        <WatchlistScanTable
                          items={turn.scanResults}
                          onAnalyzeSymbol={(sym, tf) =>
                            submitPrompt(
                              `Analyze ${sym} ${tf} using all tools. Tell me whether to Buy, Sell, or Wait and teach me why.`,
                              sym,
                              tf
                            )
                          }
                        />
                      )}

                      {turn.brief && (
                        <HybridBriefCard
                          brief={turn.brief}
                          quant={turn.quant}
                          htfQuant={turn.htfQuant}
                          accountBalance={accountBalance}
                          onLogToJournal={onLogToJournal}
                        />
                      )}

                      {!turn.brief && turn.quant && <MarketPriceChart quant={turn.quant} />}

                      {turn.backtest && (
                        <div className="border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-[#111722] p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              Backtest: {turn.backtest.symbol} · {turn.backtest.timeframe.toUpperCase()} · {turn.backtest.strategy}
                            </span>
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              Return {(turn.backtest.metrics.total_return * 100).toFixed(2)}% · Sharpe {turn.backtest.metrics.sharpe} · MaxDD {(turn.backtest.metrics.max_drawdown * 100).toFixed(2)}% · Win {(turn.backtest.metrics.win_rate * 100).toFixed(1)}%
                            </span>
                          </div>
                          <EquityCurveChart curve={turn.backtest.equity_curve} />
                        </div>
                      )}

                      {turn.sources && turn.sources.length > 0 && (
                        <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">Sources:</span>
                          {turn.sources.map((src) => (
                            <a
                              key={src.uri}
                              href={src.uri}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline max-w-[240px] truncate"
                            >
                              <span className="truncate">{src.title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}

            {busy && (
              <div className="flex items-start gap-3.5">
                <div className="w-7 h-7 rounded-lg bg-sky-600/15 dark:bg-sky-500/20 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Loader2 className="w-4 h-4 animate-spin" />
                </div>
                <div className="text-sm text-slate-600 dark:text-slate-400 py-1">{busyLabel}</div>
              </div>
            )}
          </div>
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Gemini-Style Bottom Prompt Composer */}
      <div className="sticky bottom-2 sm:bottom-3 z-20 max-w-4xl w-full mx-auto">
        {errorMsg && (
          <div className="mb-2 px-3.5 py-2 rounded-xl border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/90 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 inline-flex items-center justify-center cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitPrompt();
          }}
          className={`rounded-2xl border bg-white/95 dark:bg-[#151b27]/95 backdrop-blur shadow-sm transition ${
            dragActive
              ? "border-sky-500 ring-2 ring-sky-500/30"
              : "border-slate-300 dark:border-slate-700"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) readImageFile(f);
            }}
          />

          {previewUrl && (
            <div className="px-3.5 pt-3 pb-1 flex items-center gap-3 border-b border-slate-100 dark:border-slate-800">
              <img
                src={previewUrl}
                alt="Attached TradingView screenshot"
                className="h-14 w-auto rounded-md border border-slate-200 dark:border-slate-700 object-contain bg-black"
              />
              <div className="flex-1 min-w-0 text-xs">
                <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                  Chart ready ({imageBase64 ? `${Math.round((imageBase64.length * 0.75) / 1024)} KB` : "attached"})
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  Tip: enter Ticker or write e.g. &quot;BTCUSDT 4H&quot; for faster single-pass analysis
                </div>
              </div>
              <button
                type="button"
                onClick={clearImage}
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 inline-flex items-center justify-center p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                aria-label="Remove attached image"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="px-3.5 sm:px-4 pt-2.5 sm:pt-3 pb-1.5 sm:pb-2">
            <textarea
              ref={textareaRef}
              rows={1}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void submitPrompt();
                }
              }}
              placeholder="Ask about market news, bullish/bearish crypto or stocks, or attach a chart..."
              className="w-full resize-none bg-transparent text-base sm:text-[15px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none leading-relaxed"
            />
          </div>

          <div className="px-3 pb-2.5 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <ImagePlus className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>Chart</span>
              </button>

              <input
                type="text"
                value={symbolOverride}
                onChange={(e) => setSymbolOverride(e.target.value)}
                placeholder="Ticker"
                aria-label="Optional ticker symbol"
                className="min-h-[44px] sm:min-h-[34px] w-24 sm:w-32 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/60 text-base sm:text-xs font-mono text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
              />

              <select
                value={timeframeOverride}
                onChange={(e) => setTimeframeOverride(e.target.value)}
                aria-label="Timeframe"
                className="min-h-[44px] sm:min-h-[34px] px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/60 text-base sm:text-xs font-mono text-slate-800 dark:text-slate-200 focus:outline-none"
              >
                {TIMEFRAMES.map((tf) => (
                  <option key={tf} value={tf}>
                    {tf.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={busy || (!prompt.trim() && !imageBase64 && !symbolOverride.trim())}
              className="inline-flex items-center justify-center w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-40 cursor-pointer shrink-0 transition"
              aria-label="Send message"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
