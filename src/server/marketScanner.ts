import { analyzeConfluence, ConfluenceReport } from "./confluence.js";
import { fetchMarketOHLCV, normalizeTimeframe } from "./marketData.js";

export type AssetWatchlistCategory = "crypto" | "stocks" | "forex" | "all";

export interface WatchlistScanItem {
  symbol: string;
  timeframe: string;
  source: string;
  lastPrice: number;
  changePct: number;
  quantBias: "Bullish" | "Bearish" | "Neutral";
  trend: string;
  lastEvent: string;
  rsi14: number;
  adx14: number;
  priceZone: string;
  stretchAtr: number;
  overextended: boolean;
  pdh: number | null;
  pdl: number | null;
  score: number;
}

const WATCHLISTS: Record<Exclude<AssetWatchlistCategory, "all">, string[]> = {
  crypto: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "AVAXUSDT", "LINKUSDT", "DOGEUSDT"],
  stocks: ["SPY", "QQQ", "NVDA", "AAPL", "MSFT", "TSLA", "META", "AMD"],
  forex: ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD"],
};

function scoreConfluence(r: ConfluenceReport): number {
  let score = 0;
  if (r.quantBias === "Bullish") score += 2;
  else if (r.quantBias === "Bearish") score -= 2;

  if (r.pillarVotes.structure === "Bullish") score += 1;
  else if (r.pillarVotes.structure === "Bearish") score -= 1;

  if (r.pillarVotes.trendStrength === "Bullish") score += 1;
  else if (r.pillarVotes.trendStrength === "Bearish") score -= 1;

  if (r.pillarVotes.momentum === "Bullish") score += 1;
  else if (r.pillarVotes.momentum === "Bearish") score -= 1;

  if (r.pillarVotes.volumeFlow === "Bullish") score += 0.5;
  else if (r.pillarVotes.volumeFlow === "Bearish") score -= 0.5;

  if (r.indicators.overextended) score *= 0.7;
  return Number(score.toFixed(2));
}

export async function scanMarketWatchlist(
  category: AssetWatchlistCategory = "crypto",
  timeframeInput = "4h"
): Promise<{
  category: AssetWatchlistCategory;
  timeframe: string;
  scannedAt: string;
  items: WatchlistScanItem[];
  bullishLeaders: WatchlistScanItem[];
  bearishLeaders: WatchlistScanItem[];
  failedSymbols: string[];
}> {
  const tf = normalizeTimeframe(timeframeInput);
  const symbols =
    category === "all"
      ? [...WATCHLISTS.crypto.slice(0, 5), ...WATCHLISTS.stocks.slice(0, 5), ...WATCHLISTS.forex.slice(0, 2)]
      : WATCHLISTS[category] || WATCHLISTS.crypto;

  const settled = await Promise.allSettled(
    symbols.map(async (sym) => {
      // Stocks on Yahoo don't always have long 4h history; use 1d for stocks if 4h fails or small
      const market = await fetchMarketOHLCV(sym, tf, 180);
      const report = analyzeConfluence({
        symbol: market.instrument.display,
        timeframe: market.timeframe,
        source: market.source,
        bars: market.bars,
      });
      const item: WatchlistScanItem = {
        symbol: report.symbol,
        timeframe: report.timeframe,
        source: report.source,
        lastPrice: report.lastPrice,
        changePct: report.changePct,
        quantBias: report.quantBias,
        trend: report.structure.trend,
        lastEvent: report.structure.lastEvent,
        rsi14: report.indicators.rsi14,
        adx14: report.indicators.adx14.adx,
        priceZone: report.structure.priceZone,
        stretchAtr: report.indicators.stretchFromEma20Atr,
        overextended: report.indicators.overextended,
        pdh: report.institutional.pdh,
        pdl: report.institutional.pdl,
        score: scoreConfluence(report),
      };
      return item;
    })
  );

  const items: WatchlistScanItem[] = [];
  const failedSymbols: string[] = [];
  settled.forEach((res, idx) => {
    if (res.status === "fulfilled") items.push(res.value);
    else failedSymbols.push(symbols[idx]);
  });

  const bullishLeaders = [...items]
    .filter((i) => i.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  const bearishLeaders = [...items]
    .filter((i) => i.score < 0)
    .sort((a, b) => a.score - b.score)
    .slice(0, 5);

  return {
    category,
    timeframe: tf,
    scannedAt: new Date().toISOString(),
    items,
    bullishLeaders,
    bearishLeaders,
    failedSymbols,
  };
}
