import { OHLCVBar, Timeframe } from "./marketData.js";

export interface FVGZone {
  type: "bullish" | "bearish";
  low: number;
  high: number;
  barDate: string;
}

export interface OrderBlockZone {
  type: "bullish" | "bearish";
  low: number;
  high: number;
  barDate: string;
}

export interface ConfluenceReport {
  symbol: string;
  timeframe: Timeframe;
  source: string;
  barsCount: number;
  lastDate: string;
  lastPrice: number;
  prevClose: number;
  changePct: number;
  indicators: {
    ema20: number;
    ema50: number;
    sma200: number | null;
    ema20Slope: "rising" | "falling" | "flat";
    rsi14: number;
    macd: { macd: number; signal: number; histogram: number; momentum: "bullish" | "bearish" };
    atr14: number;
    atrPct: number;
    stretchFromEma20Atr: number;
    overextended: boolean;
    bollinger: { upper: number; middle: number; lower: number; widthPct: number; position: string };
    adx14: { adx: number; plusDI: number; minusDI: number; regime: "trending" | "weak_trend" | "ranging" };
    obvTrend: "rising" | "falling" | "flat";
    volumeRatio20: number | null;
    vwap: number | null;
  };
  structure: {
    trend: "Uptrend (HH/HL)" | "Downtrend (LH/LL)" | "Sideways / Transition";
    lastEvent: string;
    recentSwingHigh: number;
    recentSwingLow: number;
    equilibrium50: number;
    priceZone: "Premium (Upper 50%)" | "Discount (Lower 50%)";
    fibLevels: {
      fib382: number;
      fib500: number;
      fib618: number;
      fib786: number;
      ext1272: number;
      ext1618: number;
    };
  };
  institutional: {
    pdh: number | null;
    pdl: number | null;
    pwh: number | null;
    pwl: number | null;
    liquiditySweep: string;
    nearestBullishFvg: FVGZone | null;
    nearestBearishFvg: FVGZone | null;
    nearestBullishOb: OrderBlockZone | null;
    nearestBearishOb: OrderBlockZone | null;
    volumeProfilePoc: number | null;
    highVolumeNodes: number[];
  };
  quantBias: "Bullish" | "Bearish" | "Neutral";
  pillarVotes: {
    structure: "Bullish" | "Bearish" | "Neutral";
    trendStrength: "Bullish" | "Bearish" | "Neutral";
    momentum: "Bullish" | "Bearish" | "Neutral";
    volumeFlow: "Bullish" | "Bearish" | "Neutral";
    liquidityPosition: string;
  };
  seriesForChart: Array<{
    date: string;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    ema20: number;
    ema50: number;
  }>;
}

function roundNum(val: number): number {
  if (!Number.isFinite(val)) return 0;
  if (Math.abs(val) >= 1000) return Number(val.toFixed(2));
  if (Math.abs(val) >= 10) return Number(val.toFixed(3));
  if (Math.abs(val) >= 1) return Number(val.toFixed(4));
  return Number(val.toFixed(6));
}

export function calcEMA(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const out = new Array<number>(values.length);
  let ema = values[0];
  out[0] = ema;
  for (let i = 1; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

export function calcSMA(values: number[], period: number): number | null {
  if (values.length < period) return null;
  let sum = 0;
  for (let i = values.length - period; i < values.length; i++) sum += values[i];
  return sum / period;
}

export function calcRSI(closes: number[], period = 14): number[] {
  if (closes.length < period + 1) return closes.map(() => 50);
  const rsis = new Array<number>(closes.length).fill(50);
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += -diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  rsis[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    rsis[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return rsis;
}

function calcATR(bars: OHLCVBar[], period = 14): number[] {
  if (bars.length === 0) return [];
  const trs: number[] = [bars[0].high - bars[0].low];
  for (let i = 1; i < bars.length; i++) {
    const prevClose = bars[i - 1].close;
    trs.push(
      Math.max(
        bars[i].high - bars[i].low,
        Math.abs(bars[i].high - prevClose),
        Math.abs(bars[i].low - prevClose)
      )
    );
  }
  const atrs = new Array<number>(bars.length).fill(trs[0]);
  if (bars.length <= period) {
    const avg = trs.reduce((a, b) => a + b, 0) / trs.length;
    return atrs.map(() => avg);
  }
  let atr = trs.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = 0; i < period; i++) atrs[i] = atr;
  for (let i = period; i < bars.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    atrs[i] = atr;
  }
  return atrs;
}

function calcADX(bars: OHLCVBar[], period = 14) {
  if (bars.length < period * 2) {
    return { adx: 20, plusDI: 20, minusDI: 20, regime: "weak_trend" as const };
  }
  const tr: number[] = [];
  const plusDm: number[] = [];
  const minusDm: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const upMove = bars[i].high - bars[i - 1].high;
    const downMove = bars[i - 1].low - bars[i].low;
    plusDm.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDm.push(downMove > upMove && downMove > 0 ? downMove : 0);
    tr.push(
      Math.max(
        bars[i].high - bars[i].low,
        Math.abs(bars[i].high - bars[i - 1].close),
        Math.abs(bars[i].low - bars[i - 1].close)
      )
    );
  }

  let sTr = tr.slice(0, period).reduce((a, b) => a + b, 0);
  let sPlus = plusDm.slice(0, period).reduce((a, b) => a + b, 0);
  let sMinus = minusDm.slice(0, period).reduce((a, b) => a + b, 0);

  const dxList: number[] = [];
  let lastPlusDI = 0;
  let lastMinusDI = 0;

  for (let i = period; i < tr.length; i++) {
    sTr = sTr - sTr / period + tr[i];
    sPlus = sPlus - sPlus / period + plusDm[i];
    sMinus = sMinus - sMinus / period + minusDm[i];
    lastPlusDI = sTr > 0 ? (100 * sPlus) / sTr : 0;
    lastMinusDI = sTr > 0 ? (100 * sMinus) / sTr : 0;
    const sumDI = lastPlusDI + lastMinusDI;
    dxList.push(sumDI > 0 ? (100 * Math.abs(lastPlusDI - lastMinusDI)) / sumDI : 0);
  }

  const adx =
    dxList.length >= period
      ? dxList.slice(-period).reduce((a, b) => a + b, 0) / period
      : dxList.reduce((a, b) => a + b, 0) / Math.max(1, dxList.length);

  const regime = adx >= 25 ? "trending" : adx >= 18 ? "weak_trend" : "ranging";
  return {
    adx: Number(adx.toFixed(2)),
    plusDI: Number(lastPlusDI.toFixed(2)),
    minusDI: Number(lastMinusDI.toFixed(2)),
    regime: regime as "trending" | "weak_trend" | "ranging",
  };
}

function calcVolumeProfile(bars: OHLCVBar[], bins = 20) {
  const slice = bars.slice(-120);
  const totalVol = slice.reduce((s, b) => s + b.volume, 0);
  if (totalVol <= 0 || slice.length === 0) {
    return { poc: null, highVolumeNodes: [] };
  }
  const minPrice = Math.min(...slice.map((b) => b.low));
  const maxPrice = Math.max(...slice.map((b) => b.high));
  if (maxPrice <= minPrice) return { poc: roundNum(minPrice), highVolumeNodes: [] };

  const step = (maxPrice - minPrice) / bins;
  const hist = new Array<number>(bins).fill(0);
  for (const b of slice) {
    const typical = (b.high + b.low + b.close) / 3;
    const idx = Math.min(bins - 1, Math.max(0, Math.floor((typical - minPrice) / step)));
    hist[idx] += b.volume;
  }

  let maxIdx = 0;
  for (let i = 1; i < bins; i++) {
    if (hist[i] > hist[maxIdx]) maxIdx = i;
  }
  const poc = roundNum(minPrice + (maxIdx + 0.5) * step);
  const avgBin = totalVol / bins;
  const highVolumeNodes = hist
    .map((v, idx) => ({ v, price: roundNum(minPrice + (idx + 0.5) * step) }))
    .filter((x) => x.v >= avgBin * 1.6)
    .sort((a, b) => b.v - a.v)
    .slice(0, 3)
    .map((x) => x.price);

  return { poc, highVolumeNodes };
}

function extractPeriodLevels(bars: OHLCVBar[]) {
  if (bars.length < 3) return { pdh: null, pdl: null, pwh: null, pwl: null };
  const dailyMap = new Map<string, { high: number; low: number }>();
  const weeklyMap = new Map<string, { high: number; low: number }>();

  for (const b of bars) {
    const dt = new Date(b.time);
    const dayKey = dt.toISOString().slice(0, 10);
    const dPrev = dailyMap.get(dayKey);
    if (!dPrev) dailyMap.set(dayKey, { high: b.high, low: b.low });
    else {
      dPrev.high = Math.max(dPrev.high, b.high);
      dPrev.low = Math.min(dPrev.low, b.low);
    }

    // ISO week bucket
    const weekStart = new Date(dt);
    const day = weekStart.getUTCDay() || 7;
    weekStart.setUTCDate(weekStart.getUTCDate() - day + 1);
    const weekKey = weekStart.toISOString().slice(0, 10);
    const wPrev = weeklyMap.get(weekKey);
    if (!wPrev) weeklyMap.set(weekKey, { high: b.high, low: b.low });
    else {
      wPrev.high = Math.max(wPrev.high, b.high);
      wPrev.low = Math.min(wPrev.low, b.low);
    }
  }

  const days = Array.from(dailyMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  const weeks = Array.from(weeklyMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  const prevDay = days.length >= 2 ? days[days.length - 2][1] : null;
  const prevWeek = weeks.length >= 2 ? weeks[weeks.length - 2][1] : null;

  return {
    pdh: prevDay ? roundNum(prevDay.high) : null,
    pdl: prevDay ? roundNum(prevDay.low) : null,
    pwh: prevWeek ? roundNum(prevWeek.high) : null,
    pwl: prevWeek ? roundNum(prevWeek.low) : null,
  };
}

export function analyzeConfluence(params: {
  symbol: string;
  timeframe: Timeframe;
  source: string;
  bars: OHLCVBar[];
}): ConfluenceReport {
  const { symbol, timeframe, source, bars } = params;
  const closes = bars.map((b) => b.close);
  const last = bars[bars.length - 1];
  const prev = bars[bars.length - 2] ?? last;

  const ema20Arr = calcEMA(closes, 20);
  const ema50Arr = calcEMA(closes, 50);
  const ema20 = ema20Arr[ema20Arr.length - 1];
  const ema20Prev = ema20Arr[Math.max(0, ema20Arr.length - 4)];
  const ema50 = ema50Arr[ema50Arr.length - 1];
  const sma200 = calcSMA(closes, 200);

  const ema20DiffPct = ema20Prev > 0 ? (ema20 - ema20Prev) / ema20Prev : 0;
  const ema20Slope = ema20DiffPct > 0.002 ? "rising" : ema20DiffPct < -0.002 ? "falling" : "flat";

  const rsiArr = calcRSI(closes, 14);
  const rsi14 = rsiArr[rsiArr.length - 1];

  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  const macdLine = ema12.map((v, i) => v - ema26[i]);
  const signalLine = calcEMA(macdLine, 9);
  const macdVal = macdLine[macdLine.length - 1];
  const sigVal = signalLine[signalLine.length - 1];
  const histVal = macdVal - sigVal;

  const atrArr = calcATR(bars, 14);
  const atr14 = atrArr[atrArr.length - 1] || last.close * 0.01;
  const atrPct = last.close > 0 ? (atr14 / last.close) * 100 : 0;
  const stretchFromEma20Atr = atr14 > 0 ? (last.close - ema20) / atr14 : 0;

  // Bollinger Bands (20, 2)
  const bbWindow = closes.slice(-20);
  const bbMid = bbWindow.reduce((a, b) => a + b, 0) / bbWindow.length;
  const bbStd = Math.sqrt(
    bbWindow.reduce((a, b) => a + (b - bbMid) ** 2, 0) / Math.max(1, bbWindow.length)
  );
  const bbUpper = bbMid + 2 * bbStd;
  const bbLower = bbMid - 2 * bbStd;
  const bbWidthPct = bbMid > 0 ? ((bbUpper - bbLower) / bbMid) * 100 : 0;
  const bbPos =
    last.close > bbUpper
      ? "Above upper band (stretched)"
      : last.close < bbLower
        ? "Below lower band (stretched)"
        : last.close >= bbMid
          ? "Upper half"
          : "Lower half";

  const adx14 = calcADX(bars, 14);

  // OBV & Volume
  const obvSeries: number[] = [0];
  for (let i = 1; i < bars.length; i++) {
    const dir = bars[i].close > bars[i - 1].close ? 1 : bars[i].close < bars[i - 1].close ? -1 : 0;
    obvSeries.push(obvSeries[i - 1] + dir * bars[i].volume);
  }
  const recentObv = obvSeries[obvSeries.length - 1];
  const obvSma10 = obvSeries.slice(-10).reduce((a, b) => a + b, 0) / Math.min(10, obvSeries.length);
  const obvTrend =
    recentObv > obvSma10 * 1.005 ? "rising" : recentObv < obvSma10 * 0.995 ? "falling" : "flat";

  const vols = bars.slice(-21, -1).map((b) => b.volume);
  const avgVol20 = vols.length > 0 ? vols.reduce((a, b) => a + b, 0) / vols.length : 0;
  const volumeRatio20 = avgVol20 > 0 ? Number((last.volume / avgVol20).toFixed(2)) : null;

  // Rolling 24-bar VWAP
  const vwapSlice = bars.slice(-24);
  const vwapVol = vwapSlice.reduce((s, b) => s + b.volume, 0);
  const vwap =
    vwapVol > 0
      ? roundNum(vwapSlice.reduce((s, b) => s + ((b.high + b.low + b.close) / 3) * b.volume, 0) / vwapVol)
      : null;

  // Swing structure & BOS / CHOCH
  const pivotHighs: Array<{ idx: number; price: number }> = [];
  const pivotLows: Array<{ idx: number; price: number }> = [];
  const lookbackStart = Math.max(2, bars.length - 80);
  for (let i = lookbackStart; i < bars.length - 2; i++) {
    if (
      bars[i].high >= bars[i - 1].high &&
      bars[i].high >= bars[i - 2].high &&
      bars[i].high > bars[i + 1].high &&
      bars[i].high > bars[i + 2].high
    ) {
      pivotHighs.push({ idx: i, price: bars[i].high });
    }
    if (
      bars[i].low <= bars[i - 1].low &&
      bars[i].low <= bars[i - 2].low &&
      bars[i].low < bars[i + 1].low &&
      bars[i].low < bars[i + 2].low
    ) {
      pivotLows.push({ idx: i, price: bars[i].low });
    }
  }

  const structSlice = bars.slice(-50);
  const recentSwingHigh = pivotHighs.length > 0
    ? pivotHighs[pivotHighs.length - 1].price
    : Math.max(...structSlice.map((b) => b.high));
  const prevSwingHigh = pivotHighs.length >= 2 ? pivotHighs[pivotHighs.length - 2].price : recentSwingHigh;
  const recentSwingLow = pivotLows.length > 0
    ? pivotLows[pivotLows.length - 1].price
    : Math.min(...structSlice.map((b) => b.low));
  const prevSwingLow = pivotLows.length >= 2 ? pivotLows[pivotLows.length - 2].price : recentSwingLow;

  let trend: ConfluenceReport["structure"]["trend"] = "Sideways / Transition";
  let lastEvent = "Consolidating inside prior swing range";
  if (recentSwingHigh > prevSwingHigh && recentSwingLow > prevSwingLow) {
    trend = "Uptrend (HH/HL)";
    lastEvent = last.close > recentSwingHigh ? "Bullish BOS above recent swing high" : "Holding higher-low structure";
  } else if (recentSwingHigh < prevSwingHigh && recentSwingLow < prevSwingLow) {
    trend = "Downtrend (LH/LL)";
    lastEvent = last.close < recentSwingLow ? "Bearish BOS below recent swing low" : "Holding lower-high structure";
  }
  if (trend === "Downtrend (LH/LL)" && last.close > recentSwingHigh) {
    lastEvent = "Potential Bullish CHOCH (closed above last lower high)";
  } else if (trend === "Uptrend (HH/HL)" && last.close < recentSwingLow) {
    lastEvent = "Potential Bearish CHOCH (closed below last higher low)";
  }

  const rangeHigh = Math.max(...structSlice.map((b) => b.high));
  const rangeLow = Math.min(...structSlice.map((b) => b.low));
  const span = Math.max(1e-9, rangeHigh - rangeLow);
  const equilibrium50 = roundNum(rangeLow + 0.5 * span);
  const priceZone = last.close >= equilibrium50 ? "Premium (Upper 50%)" : "Discount (Lower 50%)";

  const fibLevels = {
    fib382: roundNum(rangeHigh - 0.382 * span),
    fib500: equilibrium50,
    fib618: roundNum(rangeHigh - 0.618 * span),
    fib786: roundNum(rangeHigh - 0.786 * span),
    ext1272: roundNum(rangeHigh + 0.272 * span),
    ext1618: roundNum(rangeHigh + 0.618 * span),
  };

  // FVG & Order Blocks (recent 45 bars)
  let nearestBullishFvg: FVGZone | null = null;
  let nearestBearishFvg: FVGZone | null = null;
  let nearestBullishOb: OrderBlockZone | null = null;
  let nearestBearishOb: OrderBlockZone | null = null;
  const smcStart = Math.max(2, bars.length - 45);
  for (let i = smcStart; i < bars.length; i++) {
    const b0 = bars[i - 2];
    const b1 = bars[i - 1];
    const b2 = bars[i];
    if (b2.low > b0.high && b1.close > b1.open) {
      nearestBullishFvg = { type: "bullish", low: roundNum(b0.high), high: roundNum(b2.low), barDate: b1.date };
    }
    if (b2.high < b0.low && b1.close < b1.open) {
      nearestBearishFvg = { type: "bearish", low: roundNum(b2.high), high: roundNum(b0.low), barDate: b1.date };
    }
    if (b0.close < b0.open && b1.close > b0.high && b2.close > b1.close) {
      nearestBullishOb = { type: "bullish", low: roundNum(b0.low), high: roundNum(b0.high), barDate: b0.date };
    }
    if (b0.close > b0.open && b1.close < b0.low && b2.close < b1.close) {
      nearestBearishOb = { type: "bearish", low: roundNum(b0.low), high: roundNum(b0.high), barDate: b0.date };
    }
  }

  const periodLevels = extractPeriodLevels(bars);
  const vp = calcVolumeProfile(bars);

  // Liquidity sweep check on last 3 bars
  const recent3 = bars.slice(-3);
  let liquiditySweep = "No recent sweep detected";
  if (periodLevels.pdl && recent3.some((b) => b.low < periodLevels.pdl! && b.close > periodLevels.pdl!)) {
    liquiditySweep = "Bullish sweep below PDL with close back inside";
  } else if (periodLevels.pdh && recent3.some((b) => b.high > periodLevels.pdh! && b.close < periodLevels.pdh!)) {
    liquiditySweep = "Bearish sweep above PDH with close back inside";
  }

  // Pillar votes -> Quant bias
  const structureVote =
    trend === "Uptrend (HH/HL)" || lastEvent.includes("Bullish")
      ? "Bullish"
      : trend === "Downtrend (LH/LL)" || lastEvent.includes("Bearish")
        ? "Bearish"
        : "Neutral";

  const trendVote =
    last.close > ema20 && ema20 > ema50
      ? "Bullish"
      : last.close < ema20 && ema20 < ema50
        ? "Bearish"
        : "Neutral";

  const momentumVote =
    rsi14 > 52 && histVal > 0
      ? "Bullish"
      : rsi14 < 48 && histVal < 0
        ? "Bearish"
        : "Neutral";

  const volumeVote = obvTrend === "rising" ? "Bullish" : obvTrend === "falling" ? "Bearish" : "Neutral";

  const bullCount = [structureVote, trendVote, momentumVote, volumeVote].filter((v) => v === "Bullish").length;
  const bearCount = [structureVote, trendVote, momentumVote, volumeVote].filter((v) => v === "Bearish").length;
  const quantBias =
    bullCount >= 3 && bearCount === 0
      ? "Bullish"
      : bearCount >= 3 && bullCount === 0
        ? "Bearish"
        : bullCount >= 2 && bearCount === 0
          ? "Bullish"
          : bearCount >= 2 && bullCount === 0
            ? "Bearish"
            : "Neutral";

  const seriesForChart = bars.slice(-90).map((b, idx, arr) => {
    const offset = bars.length - arr.length + idx;
    return {
      date: b.date,
      open: roundNum(b.open),
      high: roundNum(b.high),
      low: roundNum(b.low),
      close: roundNum(b.close),
      volume: b.volume,
      ema20: roundNum(ema20Arr[offset]),
      ema50: roundNum(ema50Arr[offset]),
    };
  });

  return {
    symbol,
    timeframe,
    source,
    barsCount: bars.length,
    lastDate: last.date,
    lastPrice: roundNum(last.close),
    prevClose: roundNum(prev.close),
    changePct: prev.close > 0 ? Number((((last.close - prev.close) / prev.close) * 100).toFixed(2)) : 0,
    indicators: {
      ema20: roundNum(ema20),
      ema50: roundNum(ema50),
      sma200: sma200 !== null ? roundNum(sma200) : null,
      ema20Slope,
      rsi14: Number(rsi14.toFixed(2)),
      macd: {
        macd: roundNum(macdVal),
        signal: roundNum(sigVal),
        histogram: roundNum(histVal),
        momentum: histVal >= 0 ? "bullish" : "bearish",
      },
      atr14: roundNum(atr14),
      atrPct: Number(atrPct.toFixed(2)),
      stretchFromEma20Atr: Number(stretchFromEma20Atr.toFixed(2)),
      overextended: Math.abs(stretchFromEma20Atr) > 1.5,
      bollinger: {
        upper: roundNum(bbUpper),
        middle: roundNum(bbMid),
        lower: roundNum(bbLower),
        widthPct: Number(bbWidthPct.toFixed(2)),
        position: bbPos,
      },
      adx14,
      obvTrend,
      volumeRatio20,
      vwap,
    },
    structure: {
      trend,
      lastEvent,
      recentSwingHigh: roundNum(recentSwingHigh),
      recentSwingLow: roundNum(recentSwingLow),
      equilibrium50,
      priceZone,
      fibLevels,
    },
    institutional: {
      ...periodLevels,
      liquiditySweep,
      nearestBullishFvg,
      nearestBearishFvg,
      nearestBullishOb,
      nearestBearishOb,
      volumeProfilePoc: vp.poc,
      highVolumeNodes: vp.highVolumeNodes,
    },
    quantBias,
    pillarVotes: {
      structure: structureVote,
      trendStrength: trendVote,
      momentum: momentumVote,
      volumeFlow: volumeVote,
      liquidityPosition: `${priceZone}; ${liquiditySweep}`,
    },
    seriesForChart,
  };
}
