import React, { useState } from "react";
import { ConfluenceReport } from "../types";

function formatAxisPrice(val: number): string {
  if (Math.abs(val) >= 1000) return val.toLocaleString(undefined, { maximumFractionDigits: 1 });
  if (Math.abs(val) >= 10) return val.toFixed(2);
  if (Math.abs(val) >= 1) return val.toFixed(3);
  return val.toFixed(5);
}

export const MarketPriceChart: React.FC<{ quant: ConfluenceReport }> = ({ quant }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const series = quant.seriesForChart;
  if (!series || series.length < 5) {
    return null;
  }

  const W = 780;
  const H = 260;
  const padL = 12;
  const padR = 72;
  const padT = 16;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const lows = series.map((d) => Math.min(d.low, d.ema20, d.ema50));
  const highs = series.map((d) => Math.max(d.high, d.ema20, d.ema50));
  const minP = Math.min(...lows);
  const maxP = Math.max(...highs);
  const span = Math.max(1e-9, maxP - minP);
  const yMin = minP - span * 0.06;
  const yMax = maxP + span * 0.06;
  const ySpan = Math.max(1e-9, yMax - yMin);

  const toX = (i: number) => padL + ((i + 0.5) / series.length) * plotW;
  const toY = (p: number) => padT + ((yMax - p) / ySpan) * plotH;

  const candleW = Math.max(2, Math.min(7, (plotW / series.length) * 0.62));
  const ema20Path = series
    .map((d, i) => `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(d.ema20).toFixed(1)}`)
    .join(" ");
  const ema50Path = series
    .map((d, i) => `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(d.ema50).toFixed(1)}`)
    .join(" ");

  const refLevels = [
    { label: "PDH", value: quant.institutional.pdh, color: "#0ea5e9" },
    { label: "PDL", value: quant.institutional.pdl, color: "#0ea5e9" },
    { label: "POC", value: quant.institutional.volumeProfilePoc, color: "#f59e0b" },
  ].filter((r): r is { label: string; value: number; color: string } => {
    return r.value !== null && r.value >= yMin && r.value <= yMax;
  });

  const active = hoverIdx !== null ? series[hoverIdx] : series[series.length - 1];

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => yMin + t * ySpan);

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50/70 dark:bg-slate-950/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {quant.symbol} · {quant.timeframe.toUpperCase()}
          </span>
          <span>O {formatAxisPrice(active.open)}</span>
          <span>H {formatAxisPrice(active.high)}</span>
          <span>L {formatAxisPrice(active.low)}</span>
          <span>C {formatAxisPrice(active.close)}</span>
          <span className="text-sky-600 dark:text-sky-400">EMA20 {formatAxisPrice(active.ema20)}</span>
          <span className="text-indigo-600 dark:text-indigo-400">EMA50 {formatAxisPrice(active.ema50)}</span>
        </div>
        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          {active.date.slice(0, 16).replace("T", " ")} · {quant.source}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto select-none"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * W;
          const idx = Math.floor(((relX - padL) / plotW) * series.length);
          if (idx >= 0 && idx < series.length) setHoverIdx(idx);
        }}
      >
        {yTicks.map((tick, idx) => {
          const y = toY(tick);
          return (
            <g key={idx}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeWidth={1}
              />
              <text
                x={W - padR + 6}
                y={y + 3}
                fontSize={10}
                className="fill-slate-500 dark:fill-slate-400 font-mono"
              >
                {formatAxisPrice(tick)}
              </text>
            </g>
          );
        })}

        {refLevels.map((lvl) => {
          const y = toY(lvl.value);
          return (
            <g key={lvl.label}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y}
                y2={y}
                stroke={lvl.color}
                strokeWidth={1}
                strokeDasharray="4 4"
                opacity={0.75}
              />
              <text x={padL + 4} y={y - 3} fontSize={9} fill={lvl.color} className="font-mono font-semibold">
                {lvl.label} {formatAxisPrice(lvl.value)}
              </text>
            </g>
          );
        })}

        {series.map((d, i) => {
          const x = toX(i);
          const up = d.close >= d.open;
          const color = up ? "#10b981" : "#f43f5e";
          const yHigh = toY(d.high);
          const yLow = toY(d.low);
          const yTop = toY(Math.max(d.open, d.close));
          const yBot = toY(Math.min(d.open, d.close));
          const bodyH = Math.max(1.5, yBot - yTop);
          return (
            <g key={d.date + i}>
              <line x1={x} x2={x} y1={yHigh} y2={yLow} stroke={color} strokeWidth={1.1} />
              <rect
                x={x - candleW / 2}
                y={yTop}
                width={candleW}
                height={bodyH}
                fill={color}
                opacity={0.9}
                rx={0.5}
              />
            </g>
          );
        })}

        <path d={ema20Path} fill="none" stroke="#0284c7" strokeWidth={1.5} />
        <path d={ema50Path} fill="none" stroke="#6366f1" strokeWidth={1.5} strokeDasharray="3 2" />

        {hoverIdx !== null && (
          <line
            x1={toX(hoverIdx)}
            x2={toX(hoverIdx)}
            y1={padT}
            y2={H - padB}
            stroke="currentColor"
            className="text-slate-400 dark:text-slate-500"
            strokeDasharray="3 3"
            strokeWidth={1}
          />
        )}

        <text x={padL} y={H - 6} fontSize={10} className="fill-slate-400 font-mono">
          {series[0].date.slice(0, 10)}
        </text>
        <text x={W - padR - 64} y={H - 6} fontSize={10} className="fill-slate-400 font-mono">
          {series[series.length - 1].date.slice(0, 10)}
        </text>
      </svg>
    </div>
  );
};

export const EquityCurveChart: React.FC<{
  curve: Array<{ date: string; equity: number; benchmark: number }>;
}> = ({ curve }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (!curve || curve.length < 2) return null;

  const W = 780;
  const H = 240;
  const padL = 14;
  const padR = 72;
  const padT = 16;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const vals = curve.flatMap((c) => [c.equity, c.benchmark]);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = Math.max(1, maxV - minV);
  const yMin = minV - span * 0.06;
  const yMax = maxV + span * 0.06;
  const ySpan = yMax - yMin;

  const toX = (i: number) => padL + (i / (curve.length - 1)) * plotW;
  const toY = (v: number) => padT + ((yMax - v) / ySpan) * plotH;

  const eqPath = curve
    .map((d, i) => `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(d.equity).toFixed(1)}`)
    .join(" ");
  const bmPath = curve
    .map((d, i) => `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(d.benchmark).toFixed(1)}`)
    .join(" ");

  const active = hoverIdx !== null ? curve[hoverIdx] : curve[curve.length - 1];
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => yMin + t * ySpan);

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50/70 dark:bg-slate-950/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs font-mono tabular-nums">
        <div className="flex items-center gap-4">
          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
            Strategy Equity ${active.equity.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            Buy & Hold ${active.benchmark.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </span>
        </div>
        <span className="text-slate-500 dark:text-slate-400">{active.date.slice(0, 10)}</span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto select-none"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * W;
          const idx = Math.round(((relX - padL) / plotW) * (curve.length - 1));
          if (idx >= 0 && idx < curve.length) setHoverIdx(idx);
        }}
      >
        {yTicks.map((tick, idx) => {
          const y = toY(tick);
          return (
            <g key={idx}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
              />
              <text x={W - padR + 6} y={y + 3} fontSize={10} className="fill-slate-500 font-mono">
                ${Math.round(tick).toLocaleString()}
              </text>
            </g>
          );
        })}

        <path d={bmPath} fill="none" stroke="#94a3b8" strokeWidth={1.4} strokeDasharray="4 3" />
        <path d={eqPath} fill="none" stroke="#10b981" strokeWidth={2} />

        {hoverIdx !== null && (
          <line
            x1={toX(hoverIdx)}
            x2={toX(hoverIdx)}
            y1={padT}
            y2={H - padB}
            stroke="currentColor"
            className="text-slate-400 dark:text-slate-500"
            strokeDasharray="3 3"
          />
        )}

        <text x={padL} y={H - 6} fontSize={10} className="fill-slate-400 font-mono">
          {curve[0].date.slice(0, 10)}
        </text>
        <text x={W - padR - 64} y={H - 6} fontSize={10} className="fill-slate-400 font-mono">
          {curve[curve.length - 1].date.slice(0, 10)}
        </text>
      </svg>
    </div>
  );
};
