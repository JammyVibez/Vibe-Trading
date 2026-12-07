import { analyzeConfluence, calcEMA, calcRSI } from "./confluence.js";
import { fetchMarketOHLCV } from "./marketData.js";

function pearson(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 2) return 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += x[i];
    sy += y[i];
  }
  const mx = sx / n;
  const my = sy / n;
  let num = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  const denom = Math.sqrt(dx2 * dy2);
  if (denom === 0) return 0;
  return Math.max(-1, Math.min(1, num / denom));
}

function toRanks(vals: number[]): number[] {
  const indexed = vals.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(vals.length);
  for (let i = 0; i < indexed.length; i++) {
    ranks[indexed[i].i] = i + 1;
  }
  return ranks;
}

function spearman(x: number[], y: number[]): number {
  return pearson(toRanks(x), toRanks(y));
}

export async function computeLiveCorrelationAnalysis(params: {
  codes: string[];
  days: number;
  method: "pearson" | "spearman";
  includeRegime?: boolean;
  corrWindow?: number;
  edgeThreshold?: number;
  smoothWindow?: number;
  enterThreshold?: number;
  exitThreshold?: number;
}) {
  const {
    codes,
    days,
    method,
    includeRegime = true,
    corrWindow = 30,
    edgeThreshold = 0.5,
    smoothWindow = 5,
    enterThreshold = 0.65,
    exitThreshold = 0.45,
  } = params;

  const limit = Math.min(400, days + corrWindow + 5);
  const fetched = await Promise.all(
    codes.map(async (code) => {
      const m = await fetchMarketOHLCV(code, "1d", limit);
      const returnsByDate = new Map<string, number>();
      for (let i = 1; i < m.bars.length; i++) {
        const prev = m.bars[i - 1].close;
        const curr = m.bars[i].close;
        if (prev > 0) {
          returnsByDate.set(m.bars[i].date.slice(0, 10), (curr - prev) / prev);
        }
      }
      return {
        code: m.instrument.display,
        source: m.source,
        returnsByDate,
      };
    })
  );

  // Intersect dates so daily returns align cleanly across crypto + stocks + FX
  let commonDates = Array.from(fetched[0].returnsByDate.keys());
  for (let k = 1; k < fetched.length; k++) {
    const map = fetched[k].returnsByDate;
    commonDates = commonDates.filter((d) => map.has(d));
  }
  commonDates.sort();

  const alignedDates = commonDates.slice(-days);
  if (alignedDates.length < 7) {
    throw new Error("Not enough overlapping daily bars across the selected symbols.");
  }

  const series = fetched.map((f) => alignedDates.map((d) => f.returnsByDate.get(d) ?? 0));
  const resolvedCodes = fetched.map((f) => f.code);
  const sources = fetched.map((f) => `${f.code}: ${f.source}`);

  const matrix: number[][] = Array.from({ length: resolvedCodes.length }, (_, i) =>
    Array.from({ length: resolvedCodes.length }, (__, j) => {
      if (i === j) return 1.0;
      const val =
        method === "spearman" ? spearman(series[i], series[j]) : pearson(series[i], series[j]);
      return Number(val.toFixed(4));
    })
  );

  let regime:
    | {
        current_regime: "DECOUPLED" | "FUSED";
        timeline: Array<{ date: string; edge_density: number; smoothed_density: number; regime: string }>;
      }
    | undefined;

  if (includeRegime && alignedDates.length > Math.min(corrWindow, 14)) {
    const win = Math.min(corrWindow, Math.max(10, Math.floor(alignedDates.length / 2)));
    const totalPairs = (resolvedCodes.length * (resolvedCodes.length - 1)) / 2;
    const rawDensity: Array<{ date: string; density: number }> = [];

    for (let t = win; t <= alignedDates.length; t++) {
      let edges = 0;
      for (let i = 0; i < resolvedCodes.length; i++) {
        for (let j = i + 1; j < resolvedCodes.length; j++) {
          const c = Math.abs(pearson(series[i].slice(t - win, t), series[j].slice(t - win, t)));
          if (c >= edgeThreshold) edges++;
        }
      }
      rawDensity.push({
        date: alignedDates[t - 1],
        density: totalPairs > 0 ? edges / totalPairs : 0,
      });
    }

    let state: "DECOUPLED" | "FUSED" = "DECOUPLED";
    const timeline = rawDensity.map((item, idx) => {
      const start = Math.max(0, idx - smoothWindow + 1);
      const slice = rawDensity.slice(start, idx + 1);
      const smoothed = slice.reduce((a, b) => a + b.density, 0) / slice.length;
      if (state === "DECOUPLED" && smoothed >= enterThreshold) state = "FUSED";
      else if (state === "FUSED" && smoothed <= exitThreshold) state = "DECOUPLED";
      return {
        date: item.date,
        edge_density: Number(item.density.toFixed(4)),
        smoothed_density: Number(smoothed.toFixed(4)),
        regime: state,
      };
    });
    regime = {
      current_regime: state,
      timeline: timeline.slice(-60),
    };
  }

  return {
    codes: resolvedCodes,
    days: alignedDates.length,
    method,
    matrix,
    data_source: sources.join(" | "),
    regime,
  };
}

export async function evaluateAlphaOnLiveMarket(params: {
  alphaId: string;
  symbol: string;
  timeframe: string;
}) {
  const market = await fetchMarketOHLCV(params.symbol, params.timeframe, 180);
  const bars = market.bars;
  const closes = bars.map((b) => b.close);
  const volumes = bars.map((b) => b.volume);
  const ema20 = calcEMA(closes, 20);
  const ema50 = calcEMA(closes, 50);
  const rsi14 = calcRSI(closes, 14);
  const report = analyzeConfluence({
    symbol: market.instrument.display,
    timeframe: market.timeframe,
    source: market.source,
    bars,
  });

  const n = bars.length;
  const lastClose = closes[n - 1];
  const prev5 = closes[Math.max(0, n - 6)];
  const prev20 = closes[Math.max(0, n - 21)];
  const ret5 = prev5 > 0 ? (lastClose - prev5) / prev5 : 0;
  const ret20 = prev20 > 0 ? (lastClose - prev20) / prev20 : 0;
  const avgVol20 =
    volumes.slice(-21, -1).reduce((a, b) => a + b, 0) / Math.max(1, volumes.slice(-21, -1).length);
  const volRatio = avgVol20 > 0 ? volumes[n - 1] / avgVol20 : 1;

  // Compute an interpretable live factor reading tied to each alpha's theme
  let signalValue = 0;
  let rationale = "";

  switch (params.alphaId) {
    case "alpha_001":
      signalValue = (ema20[n - 1] - ema50[n - 1]) / Math.max(1e-9, ema50[n - 1]);
      rationale = "Signed EMA20/EMA50 spread measuring medium-term trend power";
      break;
    case "alpha_002":
      signalValue = ((bars[n - 1].close - bars[n - 1].open) / Math.max(1e-9, bars[n - 1].high - bars[n - 1].low)) * volRatio;
      rationale = "Intraday bar close-to-open strength weighted by volume surge";
      break;
    case "alpha_006":
      signalValue = -(bars[n - 1].close - bars[n - 1].open) / Math.max(1e-9, bars[n - 1].open) * volRatio;
      rationale = "Short-horizon mean-reversion pressure weighted by relative volume";
      break;
    case "gtja_003":
      signalValue = ret5 * volRatio;
      rationale = "5-bar return acceleration amplified by relative volume";
      break;
    case "qlib_roc_20":
      signalValue = ret20;
      rationale = "20-bar rate-of-change momentum";
      break;
    case "qlib_vol_ratio_5_20":
      signalValue = volRatio;
      rationale = "Recent volume relative to 20-bar average";
      break;
    case "acad_mom_12_1":
      signalValue = ret20 - ret5 * 0.25;
      rationale = "Intermediate momentum minus short-term bounce";
      break;
    default:
      signalValue = (50 - rsi14[n - 1]) / 50 + ret5;
      rationale = "Composite RSI + 5-bar return factor reading";
      break;
  }

  const direction =
    signalValue > 0.01 ? "Bullish" : signalValue < -0.01 ? "Bearish" : "Neutral";

  return {
    alphaId: params.alphaId,
    symbol: market.instrument.display,
    timeframe: market.timeframe,
    source: market.source,
    lastPrice: report.lastPrice,
    signalValue: Number(signalValue.toFixed(4)),
    direction,
    rationale,
    quantBias: report.quantBias,
    rsi14: report.indicators.rsi14,
    adx14: report.indicators.adx14.adx,
  };
}
