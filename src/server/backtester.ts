import { calcEMA, calcRSI } from "./confluence.js";
import { fetchMarketOHLCV, OHLCVBar } from "./marketData.js";

export type StrategyId = "ema_crossover" | "rsi_pullback" | "atr_breakout" | "trend_discount";

export interface BacktestOutput {
  run_id: string;
  symbol: string;
  timeframe: string;
  source: string;
  strategy: StrategyId;
  bars_tested: number;
  start_date: string;
  end_date: string;
  metrics: {
    initial_capital: number;
    final_value: number;
    total_return: number;
    benchmark_return: number;
    annual_return: number;
    max_drawdown: number;
    sharpe: number;
    win_rate: number;
    trade_count: number;
  };
  equity_curve: Array<{ date: string; equity: number; benchmark: number }>;
  trade_log: Array<{
    entry_date: string;
    exit_date: string;
    side: "LONG";
    entry_price: number;
    exit_price: number;
    return_pct: number;
    pnl: number;
  }>;
}

function barsPerYear(tf: string): number {
  switch (tf) {
    case "5m":
      return 252 * 78;
    case "15m":
      return 252 * 26;
    case "30m":
      return 252 * 13;
    case "1h":
      return 252 * 8;
    case "4h":
      return 365 * 6;
    case "1w":
      return 52;
    default:
      return 252;
  }
}

function runSimulation(
  bars: OHLCVBar[],
  strategy: StrategyId,
  timeframe: string,
  initialCapital = 10000,
  feeRate = 0.001
) {
  const closes = bars.map((b) => b.close);
  const ema20 = calcEMA(closes, 20);
  const ema50 = calcEMA(closes, 50);
  const rsi14 = calcRSI(closes, 14);

  let cash = initialCapital;
  let shares = 0;
  let entryPrice = 0;
  let entryDate = "";
  let inPos = false;

  const firstClose = bars[0].close;
  const equityCurve: Array<{ date: string; equity: number; benchmark: number }> = [];
  const tradeLog: BacktestOutput["trade_log"] = [];
  const equitySeries: number[] = [];

  // Signal evaluated at bar i-1 close, executed at bar i open (no lookahead bias)
  for (let i = 1; i < bars.length; i++) {
    const prevIdx = i - 1;
    const bar = bars[i];
    const signalReady = prevIdx >= 50;

    let wantLong = false;
    let wantExit = false;

    if (signalReady) {
      if (strategy === "ema_crossover") {
        wantLong = ema20[prevIdx] > ema50[prevIdx];
        wantExit = ema20[prevIdx] < ema50[prevIdx];
      } else if (strategy === "rsi_pullback") {
        wantLong = closes[prevIdx] > ema50[prevIdx] && rsi14[prevIdx] < 42;
        wantExit = rsi14[prevIdx] > 68 || closes[prevIdx] < ema50[prevIdx] * 0.985;
      } else if (strategy === "atr_breakout") {
        const recentHigh = Math.max(...bars.slice(Math.max(0, prevIdx - 20), prevIdx).map((b) => b.high));
        const recentLow = Math.min(...bars.slice(Math.max(0, prevIdx - 10), prevIdx).map((b) => b.low));
        wantLong = closes[prevIdx] > recentHigh;
        wantExit = closes[prevIdx] < recentLow;
      } else {
        // trend_discount: price above EMA 50, pullback below EMA 20 with RSI recovering > 45
        wantLong =
          ema20[prevIdx] > ema50[prevIdx] &&
          closes[prevIdx] <= ema20[prevIdx] * 1.005 &&
          rsi14[prevIdx] >= 42 &&
          rsi14[prevIdx] <= 58;
        wantExit = closes[prevIdx] < ema50[prevIdx] || rsi14[prevIdx] > 72;
      }
    }

    if (!inPos && wantLong) {
      const execPrice = bar.open;
      const netCash = cash * (1 - feeRate);
      shares = netCash / execPrice;
      cash = 0;
      entryPrice = execPrice;
      entryDate = bar.date;
      inPos = true;
    } else if (inPos && wantExit) {
      const execPrice = bar.open;
      const gross = shares * execPrice;
      cash = gross * (1 - feeRate);
      const retPct = ((execPrice - entryPrice) / entryPrice) * 100 - feeRate * 200;
      const pnl = cash - shares * entryPrice;
      tradeLog.push({
        entry_date: entryDate,
        exit_date: bar.date,
        side: "LONG",
        entry_price: Number(entryPrice.toFixed(4)),
        exit_price: Number(execPrice.toFixed(4)),
        return_pct: Number(retPct.toFixed(2)),
        pnl: Number(pnl.toFixed(2)),
      });
      shares = 0;
      inPos = false;
    }

    const eq = inPos ? shares * bar.close : cash;
    const bench = initialCapital * (bar.close / firstClose);
    equitySeries.push(eq);
    equityCurve.push({
      date: bar.date,
      equity: Number(eq.toFixed(2)),
      benchmark: Number(bench.toFixed(2)),
    });
  }

  // Close open position at final close for reporting
  if (inPos) {
    const lastBar = bars[bars.length - 1];
    const gross = shares * lastBar.close * (1 - feeRate);
    const retPct = ((lastBar.close - entryPrice) / entryPrice) * 100 - feeRate * 200;
    tradeLog.push({
      entry_date: entryDate,
      exit_date: lastBar.date,
      side: "LONG",
      entry_price: Number(entryPrice.toFixed(4)),
      exit_price: Number(lastBar.close.toFixed(4)),
      return_pct: Number(retPct.toFixed(2)),
      pnl: Number((gross - shares * entryPrice).toFixed(2)),
    });
  }

  const finalValue = equitySeries.length > 0 ? equitySeries[equitySeries.length - 1] : initialCapital;
  const totalReturn = (finalValue - initialCapital) / initialCapital;
  const benchmarkReturn = (bars[bars.length - 1].close - firstClose) / firstClose;

  let peak = initialCapital;
  let maxDd = 0;
  for (const eq of equitySeries) {
    if (eq > peak) peak = eq;
    const dd = (eq - peak) / peak;
    if (dd < maxDd) maxDd = dd;
  }

  const rets: number[] = [];
  for (let i = 1; i < equitySeries.length; i++) {
    rets.push((equitySeries[i] - equitySeries[i - 1]) / equitySeries[i - 1]);
  }
  const meanRet = rets.length > 0 ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const stdRet =
    rets.length > 1
      ? Math.sqrt(rets.reduce((s, r) => s + (r - meanRet) ** 2, 0) / (rets.length - 1))
      : 0;
  const annFactor = barsPerYear(timeframe);
  const sharpe = stdRet > 0 ? (meanRet / stdRet) * Math.sqrt(annFactor) : 0;

  const years = Math.max(0.05, bars.length / annFactor);
  const annualReturn = Math.pow(Math.max(0.01, 1 + totalReturn), 1 / years) - 1;
  const wins = tradeLog.filter((t) => t.pnl > 0).length;
  const winRate = tradeLog.length > 0 ? wins / tradeLog.length : 0;

  return {
    metrics: {
      initial_capital: initialCapital,
      final_value: Number(finalValue.toFixed(2)),
      total_return: Number(totalReturn.toFixed(4)),
      benchmark_return: Number(benchmarkReturn.toFixed(4)),
      annual_return: Number(annualReturn.toFixed(4)),
      max_drawdown: Number(maxDd.toFixed(4)),
      sharpe: Number(sharpe.toFixed(2)),
      win_rate: Number(winRate.toFixed(3)),
      trade_count: tradeLog.length,
    },
    equity_curve: equityCurve,
    trade_log: tradeLog,
  };
}

export async function runLiveBacktest(params: {
  symbol: string;
  timeframe: string;
  strategy: StrategyId;
  initialCapital?: number;
}): Promise<BacktestOutput> {
  const market = await fetchMarketOHLCV(params.symbol, params.timeframe, 300);
  if (market.bars.length < 60) {
    throw new Error(`Not enough bars (${market.bars.length}) for ${market.instrument.display} ${market.timeframe}`);
  }
  const sim = runSimulation(
    market.bars,
    params.strategy,
    market.timeframe,
    params.initialCapital ?? 10000
  );
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  return {
    run_id: `run_${stamp}`,
    symbol: market.instrument.display,
    timeframe: market.timeframe,
    source: market.source,
    strategy: params.strategy,
    bars_tested: market.bars.length,
    start_date: market.bars[0].date,
    end_date: market.bars[market.bars.length - 1].date,
    ...sim,
  };
}
