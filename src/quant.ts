// Quantitative utilities: cross-asset return correlation, regime density,
// and Black-Scholes option pricing / portfolio Greeks.

function erf(x: number): number {
  const sign = x >= 0 ? 1 : -1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return sign * y;
}

function normCdf(x: number): number {
  return 0.5 * (1 + erf(x / Math.SQRT2));
}

function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

export interface OptionLegInput {
  option_type: "call" | "put";
  strike: number;
  qty: number;
  premium?: number | null;
}

export interface Greeks {
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  rho: number;
}

export function blackScholes(
  spot: number,
  strike: number,
  timeYears: number,
  rate: number,
  vol: number,
  optionType: "call" | "put"
): { price: number; greeks: Greeks } {
  if (timeYears <= 1e-8) {
    const intrinsic = optionType === "call" ? Math.max(0, spot - strike) : Math.max(0, strike - spot);
    const itm = optionType === "call" ? spot > strike : spot < strike;
    return {
      price: intrinsic,
      greeks: {
        delta: itm ? (optionType === "call" ? 1 : -1) : 0,
        gamma: 0,
        theta: 0,
        vega: 0,
        rho: 0,
      },
    };
  }

  const sqrtT = Math.sqrt(timeYears);
  const d1 = (Math.log(spot / strike) + (rate + 0.5 * vol * vol) * timeYears) / (vol * sqrtT);
  const d2 = d1 - vol * sqrtT;
  const disc = Math.exp(-rate * timeYears);
  const pdfD1 = normPdf(d1);

  const price =
    optionType === "call"
      ? spot * normCdf(d1) - strike * disc * normCdf(d2)
      : strike * disc * normCdf(-d2) - spot * normCdf(-d1);

  const delta = optionType === "call" ? normCdf(d1) : normCdf(d1) - 1;
  const gamma = pdfD1 / (spot * vol * sqrtT);
  const thetaAnnual =
    optionType === "call"
      ? -(spot * pdfD1 * vol) / (2 * sqrtT) - rate * strike * disc * normCdf(d2)
      : -(spot * pdfD1 * vol) / (2 * sqrtT) + rate * strike * disc * normCdf(-d2);
  const vegaPerPct = (spot * pdfD1 * sqrtT) / 100;
  const rhoPerPct =
    optionType === "call"
      ? (strike * timeYears * disc * normCdf(d2)) / 100
      : (-strike * timeYears * disc * normCdf(-d2)) / 100;

  return {
    price,
    greeks: {
      delta,
      gamma,
      theta: thetaAnnual / 365,
      vega: vegaPerPct,
      rho: rhoPerPct,
    },
  };
}

export function computeOptionsPayoff(params: {
  legs: OptionLegInput[];
  label?: string;
  entry_spot: number;
  expiry_days: number;
  risk_free_rate?: number;
  volatility?: number;
  multiplier?: number;
  underlying_qty?: number;
  commission_rate?: number;
  spot_min?: number | null;
  spot_max?: number | null;
  spot_points?: number;
}) {
  const {
    legs,
    label = "base",
    entry_spot,
    expiry_days,
    risk_free_rate = 0.05,
    volatility = 0.3,
    multiplier = 1.0,
    underlying_qty = 0,
    commission_rate = 0.001,
    spot_points = 121,
  } = params;

  const tYears = Math.max(0, expiry_days) / 365;
  const resolvedLegs = legs.map((leg) => {
    const bs = blackScholes(entry_spot, leg.strike, tYears, risk_free_rate, volatility, leg.option_type);
    const entryPrice = leg.premium ?? Number(bs.price.toFixed(4));
    return {
      ...leg,
      entry_premium: entryPrice,
      model_price: Number(bs.price.toFixed(4)),
      greeks: bs.greeks,
    };
  });

  const portfolioGreeks: Greeks = { delta: underlying_qty, gamma: 0, theta: 0, vega: 0, rho: 0 };
  let netCost = 0;
  let totalCommission = 0;

  for (const leg of resolvedLegs) {
    portfolioGreeks.delta += leg.qty * multiplier * leg.greeks.delta;
    portfolioGreeks.gamma += leg.qty * multiplier * leg.greeks.gamma;
    portfolioGreeks.theta += leg.qty * multiplier * leg.greeks.theta;
    portfolioGreeks.vega += leg.qty * multiplier * leg.greeks.vega;
    portfolioGreeks.rho += leg.qty * multiplier * leg.greeks.rho;
    netCost += leg.qty * leg.entry_premium * multiplier;
    totalCommission += Math.abs(leg.qty) * leg.entry_premium * multiplier * commission_rate;
  }

  const strikes = resolvedLegs.map((l) => l.strike);
  const lowAnchor = Math.min(entry_spot, ...strikes);
  const highAnchor = Math.max(entry_spot, ...strikes);
  const sMin = params.spot_min ?? Math.max(0.01, Number((lowAnchor * 0.7).toFixed(2)));
  const sMax = params.spot_max ?? Number((highAnchor * 1.3).toFixed(2));
  const step = spot_points > 1 ? (sMax - sMin) / (spot_points - 1) : 0;

  const spotGrid: number[] = [];
  const expiryPnl: number[] = [];
  const currentPnl: number[] = [];

  for (let i = 0; i < spot_points; i++) {
    const s = Number((sMin + i * step).toFixed(4));
    spotGrid.push(s);
    let expVal = 0;
    let curVal = 0;
    for (const leg of resolvedLegs) {
      const intrinsic =
        leg.option_type === "call" ? Math.max(0, s - leg.strike) : Math.max(0, leg.strike - s);
      expVal += leg.qty * (intrinsic - leg.entry_premium) * multiplier;
      const theo = blackScholes(s, leg.strike, tYears, risk_free_rate, volatility, leg.option_type).price;
      curVal += leg.qty * (theo - leg.entry_premium) * multiplier;
    }
    const stockPnl = underlying_qty * (s - entry_spot);
    expiryPnl.push(Number((expVal + stockPnl - totalCommission).toFixed(4)));
    currentPnl.push(Number((curVal + stockPnl - totalCommission).toFixed(4)));
  }

  const maxProfit = Math.max(...expiryPnl);
  const maxLoss = Math.min(...expiryPnl);

  const breakevens: number[] = [];
  for (let i = 1; i < expiryPnl.length; i++) {
    const prev = expiryPnl[i - 1];
    const curr = expiryPnl[i];
    if ((prev < 0 && curr >= 0) || (prev > 0 && curr <= 0)) {
      const ratio = Math.abs(prev) / (Math.abs(prev) + Math.abs(curr) || 1);
      breakevens.push(Number((spotGrid[i - 1] + ratio * (spotGrid[i] - spotGrid[i - 1])).toFixed(2)));
    }
  }

  return {
    status: "ok",
    label,
    entry_spot,
    expiry_days,
    net_debit_credit: Number(netCost.toFixed(4)),
    commission: Number(totalCommission.toFixed(4)),
    max_profit: Number(maxProfit.toFixed(4)),
    max_loss: Number(maxLoss.toFixed(4)),
    breakevens,
    legs: resolvedLegs.map((l) => ({
      option_type: l.option_type,
      strike: l.strike,
      qty: l.qty,
      entry_premium: l.entry_premium,
      model_price: l.model_price,
    })),
    spot_grid: spotGrid,
    expiry_pnl: expiryPnl,
    current_pnl: currentPnl,
    greeks: {
      delta: Number(portfolioGreeks.delta.toFixed(6)),
      gamma: Number(portfolioGreeks.gamma.toFixed(6)),
      theta: Number(portfolioGreeks.theta.toFixed(6)),
      vega: Number(portfolioGreeks.vega.toFixed(6)),
      rho: Number(portfolioGreeks.rho.toFixed(6)),
    },
  };
}

// Deterministic synthetic daily return generator per symbol for offline correlation analysis
function seededReturnSeries(symbol: string, days: number): number[] {
  let seed = 0;
  for (let i = 0; i < symbol.length; i++) {
    seed = (seed * 31 + symbol.charCodeAt(i)) >>> 0;
  }
  const upper = symbol.toUpperCase();
  const isCrypto = upper.includes("BTC") || upper.includes("ETH") || upper.includes("USDT");
  const isGold = upper.includes("GLD") || upper.includes("XAU");
  const vol = isCrypto ? 0.032 : isGold ? 0.009 : 0.013;

  const out: number[] = [];
  for (let t = 0; t < days; t++) {
    // Common market factor + asset-specific idiosyncratic shock
    const marketFactor = Math.sin(t * 0.27) * 0.008 + Math.cos(t * 0.13) * 0.005;
    seed = (1664525 * seed + 1013904223) >>> 0;
    const u1 = ((seed % 10000) / 10000) * 2 - 1;
    const beta = isGold ? -0.15 : isCrypto ? 1.25 : 0.9;
    out.push(beta * marketFactor + u1 * vol);
  }
  return out;
}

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

export function computeCorrelationMatrix(
  codes: string[],
  days: number,
  method: "pearson" | "spearman"
) {
  const series = codes.map((c) => seededReturnSeries(c, days));
  const n = codes.length;
  const matrix: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (__, j) => {
      if (i === j) return 1.0;
      const corr = method === "spearman" ? spearman(series[i], series[j]) : pearson(series[i], series[j]);
      return Number(corr.toFixed(4));
    })
  );

  return {
    codes,
    days,
    method,
    matrix,
    data_source: "in-memory-synthetic",
  };
}

export function computeRegimeTimeline(params: {
  codes: string[];
  days: number;
  corr_window: number;
  edge_threshold: number;
  smooth_window: number;
  enter_threshold: number;
  exit_threshold: number;
}) {
  const { codes, days, corr_window, edge_threshold, smooth_window, enter_threshold, exit_threshold } = params;
  const series = codes.map((c) => seededReturnSeries(c, days + corr_window));
  const rawDensity: number[] = [];
  const totalPairs = (codes.length * (codes.length - 1)) / 2;

  for (let t = corr_window; t < days + corr_window; t++) {
    let edges = 0;
    for (let i = 0; i < codes.length; i++) {
      for (let j = i + 1; j < codes.length; j++) {
        const c = Math.abs(
          pearson(series[i].slice(t - corr_window, t), series[j].slice(t - corr_window, t))
        );
        if (c >= edge_threshold) edges++;
      }
    }
    rawDensity.push(totalPairs > 0 ? edges / totalPairs : 0);
  }

  let state: "DECOUPLED" | "FUSED" = "DECOUPLED";
  const timeline = rawDensity.map((d, idx) => {
    const start = Math.max(0, idx - smooth_window + 1);
    const slice = rawDensity.slice(start, idx + 1);
    const smoothed = slice.reduce((a, b) => a + b, 0) / slice.length;
    if (state === "DECOUPLED" && smoothed >= enter_threshold) state = "FUSED";
    else if (state === "FUSED" && smoothed <= exit_threshold) state = "DECOUPLED";
    const dt = new Date(Date.now() - (rawDensity.length - 1 - idx) * 86400_000)
      .toISOString()
      .slice(0, 10);
    return {
      date: dt,
      edge_density: Number(d.toFixed(4)),
      smoothed_density: Number(smoothed.toFixed(4)),
      regime: state,
    };
  });

  return {
    codes,
    days,
    current_regime: state,
    timeline,
  };
}
