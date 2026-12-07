export interface OHLCVBar {
  time: number; // unix ms
  date: string; // ISO string or YYYY-MM-DD HH:mm
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Timeframe = "5m" | "15m" | "30m" | "1h" | "4h" | "1d" | "1w";
export type PreferredExchange = "auto" | "binance" | "okx" | "bybit" | "gate" | "yahoo";

export interface NormalizedInstrument {
  raw: string;
  display: string;
  assetClass: "crypto" | "forex" | "commodity" | "equity";
  binanceSymbol?: string;
  okxInstId?: string;
  bybitSymbol?: string;
  gatePair?: string;
  yahooSymbol: string;
}

export interface MarketDataResult {
  instrument: NormalizedInstrument;
  timeframe: Timeframe;
  source: string;
  bars: OHLCVBar[];
  note?: string;
}

const CACHE_TTL_MS = 45_000;
const cache = new Map<string, { expiresAt: number; data: MarketDataResult }>();

const KNOWN_CRYPTO_BASES = new Set([
  "BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "DOGE", "AVAX", "LINK", "DOT", "SUI",
  "PEPE", "WIF", "BONK", "SHIB", "FLOKI", "PENGU", "TRUMP", "FARTCOIN", "HYPE",
  "TON", "TRX", "ARB", "OP", "APT", "NEAR", "INJ", "RENDER", "FET", "TAO",
  "ONDO", "SEI", "TIA", "JUP", "WLD", "LTC", "BCH", "UNI", "AAVE", "MATIC", "POL",
  "ATOM", "FIL", "ICP", "ALGO", "VET", "HBAR", "XLM", "KAS", "ETC", "FOMO",
]);

export function normalizeTimeframe(raw?: string | null): Timeframe {
  const s = (raw || "4h").trim().toLowerCase().replace(/\s+/g, "");
  if (s === "5m" || s === "5min" || s === "m5") return "5m";
  if (s === "15m" || s === "15min" || s === "m15") return "15m";
  if (s === "30m" || s === "30min" || s === "m30") return "30m";
  if (s === "1h" || s === "60m" || s === "h1") return "1h";
  if (s === "4h" || s === "240m" || s === "h4") return "4h";
  if (s === "1d" || s === "d" || s === "d1" || s === "daily") return "1d";
  if (s === "1w" || s === "w" || s === "w1" || s === "weekly" || s === "1wk") return "1w";
  return "4h";
}

export function higherTimeframeOf(tf: Timeframe): Timeframe {
  switch (tf) {
    case "5m":
      return "1h";
    case "15m":
    case "30m":
      return "4h";
    case "1h":
    case "4h":
      return "1d";
    case "1d":
    case "1w":
      return "1w";
  }
}

export function normalizeSymbol(rawInput: string): NormalizedInstrument {
  const cleaned = rawInput.trim().toUpperCase().replace(/\s+/g, "");
  const withoutExchange = cleaned.includes(":") ? cleaned.split(":").pop() || cleaned : cleaned;
  const compact = withoutExchange.replace(/[-/_]/g, "");

  // Explicit crypto pairs (USDT / USDC / BUSD)
  const cryptoQuotes = ["USDT", "USDC", "BUSD"];
  for (const quote of cryptoQuotes) {
    if (compact.endsWith(quote) && compact.length > quote.length) {
      const base = compact.slice(0, compact.length - quote.length);
      return {
        raw: rawInput,
        display: `${base}-${quote}`,
        assetClass: "crypto",
        binanceSymbol: `${base}${quote}`,
        okxInstId: `${base}-${quote}`,
        bybitSymbol: `${base}${quote}`,
        gatePair: `${base}_${quote}`,
        yahooSymbol: `${base}-USD`,
      };
    }
  }

  // Known bare crypto tickers or <CRYPTO>USD
  const baseIfUsd = compact.endsWith("USD") && compact.length > 3 ? compact.slice(0, -3) : compact;
  if (KNOWN_CRYPTO_BASES.has(compact) || (compact.endsWith("USD") && KNOWN_CRYPTO_BASES.has(baseIfUsd))) {
    const base = baseIfUsd;
    return {
      raw: rawInput,
      display: `${base}-USDT`,
      assetClass: "crypto",
      binanceSymbol: `${base}USDT`,
      okxInstId: `${base}-USDT`,
      bybitSymbol: `${base}USDT`,
      gatePair: `${base}_USDT`,
      yahooSymbol: `${base}-USD`,
    };
  }

  // Precious metals / commodities (MT5 / Exness standard symbols)
  if (compact === "XAUUSD" || compact === "GOLD" || compact === "GC=F") {
    return { raw: rawInput, display: "XAUUSD", assetClass: "commodity", yahooSymbol: "GC=F" };
  }
  if (compact === "XAGUSD" || compact === "SILVER" || compact === "SI=F") {
    return { raw: rawInput, display: "XAGUSD", assetClass: "commodity", yahooSymbol: "SI=F" };
  }
  if (compact === "USOIL" || compact === "WTI" || compact === "CL=F" || compact === "USOILM") {
    return { raw: rawInput, display: "USOIL", assetClass: "commodity", yahooSymbol: "CL=F" };
  }
  if (compact === "US30" || compact === "DJI" || compact === "DJ30") {
    return { raw: rawInput, display: "US30", assetClass: "equity", yahooSymbol: "^DJI" };
  }
  if (compact === "NAS100" || compact === "USTEC" || compact === "NDX") {
    return { raw: rawInput, display: "NAS100", assetClass: "equity", yahooSymbol: "^NDX" };
  }
  if (compact === "SPX500" || compact === "US500" || compact === "SPX") {
    return { raw: rawInput, display: "US500", assetClass: "equity", yahooSymbol: "^GSPC" };
  }

  // Major FX pairs
  if (/^(EUR|GBP|AUD|NZD|USD|CAD|CHF|JPY){2}$/.test(compact) && compact.length === 6) {
    return {
      raw: rawInput,
      display: compact,
      assetClass: "forex",
      yahooSymbol: `${compact}=X`,
    };
  }

  // China A-shares
  if (/^\d{6}$/.test(compact)) {
    const suffix = compact.startsWith("6") || compact.startsWith("5") ? "SS" : "SZ";
    return {
      raw: rawInput,
      display: `${compact}.${suffix === "SS" ? "SH" : "SZ"}`,
      assetClass: "equity",
      yahooSymbol: `${compact}.${suffix}`,
    };
  }
  if (withoutExchange.endsWith(".SH")) {
    return {
      raw: rawInput,
      display: withoutExchange,
      assetClass: "equity",
      yahooSymbol: withoutExchange.replace(".SH", ".SS"),
    };
  }

  // HK shares
  if (/^\d{1,5}(\.HK)?$/.test(withoutExchange)) {
    const code = withoutExchange.replace(".HK", "").padStart(4, "0");
    return {
      raw: rawInput,
      display: `${code}.HK`,
      assetClass: "equity",
      yahooSymbol: `${code}.HK`,
    };
  }

  const yahooSym = withoutExchange.endsWith(".US") ? withoutExchange.slice(0, -3) : withoutExchange;
  return {
    raw: rawInput,
    display: yahooSym,
    assetClass: "equity",
    yahooSymbol: yahooSym,
  };
}

function formatBarDate(ms: number, tf: Timeframe): string {
  const iso = new Date(ms).toISOString();
  return tf === "1d" || tf === "1w" ? iso.slice(0, 10) : iso.slice(0, 16).replace("T", " ");
}

async function fetchBinanceKlines(
  symbol: string,
  tf: Timeframe,
  limit: number
): Promise<{ source: string; bars: OHLCVBar[] }> {
  const intervalMap: Record<Timeframe, string> = {
    "5m": "5m",
    "15m": "15m",
    "30m": "30m",
    "1h": "1h",
    "4h": "4h",
    "1d": "1d",
    "1w": "1w",
  };
  const hosts = ["https://data-api.binance.vision", "https://api.binance.com"];

  return Promise.any(
    hosts.map(async (host) => {
      const url = `${host}/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${intervalMap[tf]}&limit=${limit}`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(3500) });
      if (!resp.ok) throw new Error(`Binance ${resp.status}`);
      const rows = (await resp.json()) as any[];
      if (!Array.isArray(rows) || rows.length === 0) throw new Error("Empty Binance response");

      const bars: OHLCVBar[] = rows.map((r) => {
        const time = Number(r[0]);
        return {
          time,
          date: formatBarDate(time, tf),
          open: Number(r[1]),
          high: Number(r[2]),
          low: Number(r[3]),
          close: Number(r[4]),
          volume: Number(r[5]),
        };
      });
      return { source: `Binance (${host.includes("vision") ? "data-api" : "spot"})`, bars };
    })
  );
}

async function fetchOkxKlines(
  instId: string,
  tf: Timeframe,
  limit: number
): Promise<{ source: string; bars: OHLCVBar[] }> {
  const barMap: Record<Timeframe, string> = {
    "5m": "5m",
    "15m": "15m",
    "30m": "30m",
    "1h": "1H",
    "4h": "4H",
    "1d": "1D",
    "1w": "1W",
  };
  const url = `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(instId)}&bar=${barMap[tf]}&limit=${Math.min(limit, 300)}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(3500) });
  if (!resp.ok) throw new Error(`OKX ${resp.status}`);
  const payload = (await resp.json()) as { code?: string; data?: any[] };
  if (!payload?.data?.length) throw new Error("Empty OKX response");

  const bars: OHLCVBar[] = payload.data
    .slice()
    .reverse()
    .map((r) => {
      const time = Number(r[0]);
      return {
        time,
        date: formatBarDate(time, tf),
        open: Number(r[1]),
        high: Number(r[2]),
        low: Number(r[3]),
        close: Number(r[4]),
        volume: Number(r[5]),
      };
    });
  return { source: "OKX", bars };
}

async function fetchBybitKlines(
  symbol: string,
  tf: Timeframe,
  limit: number
): Promise<{ source: string; bars: OHLCVBar[] }> {
  const intervalMap: Record<Timeframe, string> = {
    "5m": "5",
    "15m": "15",
    "30m": "30",
    "1h": "60",
    "4h": "240",
    "1d": "D",
    "1w": "W",
  };
  const url = `https://api.bybit.com/v5/market/kline?category=spot&symbol=${encodeURIComponent(symbol)}&interval=${intervalMap[tf]}&limit=${Math.min(limit, 300)}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(3500) });
  if (!resp.ok) throw new Error(`Bybit ${resp.status}`);
  const payload = (await resp.json()) as { retCode?: number; result?: { list?: any[] } };
  const list = payload?.result?.list;
  if (!Array.isArray(list) || list.length === 0) throw new Error("Empty Bybit response");

  // Bybit returns newest first: [startTime, open, high, low, close, volume, turnover]
  const bars: OHLCVBar[] = list
    .slice()
    .reverse()
    .map((r) => {
      const time = Number(r[0]);
      return {
        time,
        date: formatBarDate(time, tf),
        open: Number(r[1]),
        high: Number(r[2]),
        low: Number(r[3]),
        close: Number(r[4]),
        volume: Number(r[5]),
      };
    });
  return { source: "Bybit Spot", bars };
}

async function fetchGateKlines(
  pair: string,
  tf: Timeframe,
  limit: number
): Promise<{ source: string; bars: OHLCVBar[] }> {
  const intervalMap: Record<Timeframe, string> = {
    "5m": "5m",
    "15m": "15m",
    "30m": "30m",
    "1h": "1h",
    "4h": "4h",
    "1d": "1d",
    "1w": "7d",
  };
  const url = `https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${encodeURIComponent(pair)}&interval=${intervalMap[tf]}&limit=${Math.min(limit, 300)}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(3500) });
  if (!resp.ok) throw new Error(`Gate.io ${resp.status}`);
  const rows = (await resp.json()) as any[];
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("Empty Gate.io response");

  // Gate format: [timestamp_sec, quote_volume, close, high, low, open, base_volume, window_closed]
  const bars: OHLCVBar[] = rows.map((r) => {
    const time = Number(r[0]) * 1000;
    return {
      time,
      date: formatBarDate(time, tf),
      open: Number(r[5]),
      high: Number(r[3]),
      low: Number(r[4]),
      close: Number(r[2]),
      volume: Number(r[6] ?? r[1] ?? 0),
    };
  });
  return { source: "Gate.io", bars };
}

function aggregateHourlyTo4h(hourly: OHLCVBar[]): OHLCVBar[] {
  const buckets = new Map<number, OHLCVBar>();
  const fourHoursMs = 4 * 3600_000;
  for (const bar of hourly) {
    const bucket = Math.floor(bar.time / fourHoursMs) * fourHoursMs;
    const existing = buckets.get(bucket);
    if (!existing) {
      buckets.set(bucket, {
        time: bucket,
        date: formatBarDate(bucket, "4h"),
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
      });
    } else {
      existing.high = Math.max(existing.high, bar.high);
      existing.low = Math.min(existing.low, bar.low);
      existing.close = bar.close;
      existing.volume += bar.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

async function fetchYahooKlines(
  yahooSymbol: string,
  tf: Timeframe
): Promise<{ source: string; bars: OHLCVBar[]; note?: string }> {
  const configMap: Record<Timeframe, { interval: string; range: string; aggregate4h?: boolean }> = {
    "5m": { interval: "5m", range: "5d" },
    "15m": { interval: "15m", range: "1mo" },
    "30m": { interval: "30m", range: "1mo" },
    "1h": { interval: "60m", range: "3mo" },
    "4h": { interval: "60m", range: "6mo", aggregate4h: true },
    "1d": { interval: "1d", range: "2y" },
    "1w": { interval: "1wk", range: "5y" },
  };
  const cfg = configMap[tf];
  const hosts = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];

  let lastErr: Error | null = null;
  for (const host of hosts) {
    try {
      const url = `${host}/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=${cfg.interval}&range=${cfg.range}`;
      const resp = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(4500),
      });
      if (!resp.ok) throw new Error(`Yahoo ${resp.status}`);
      const json = (await resp.json()) as any;
      const result = json?.chart?.result?.[0];
      if (!result || !Array.isArray(result.timestamp)) {
        throw new Error(json?.chart?.error?.description || "Symbol not found on Yahoo Finance");
      }
      const quote = result.indicators?.quote?.[0] || {};
      const bars: OHLCVBar[] = [];
      for (let i = 0; i < result.timestamp.length; i++) {
        const o = quote.open?.[i];
        const h = quote.high?.[i];
        const l = quote.low?.[i];
        const c = quote.close?.[i];
        const v = quote.volume?.[i] ?? 0;
        if (o == null || h == null || l == null || c == null) continue;
        const ms = Number(result.timestamp[i]) * 1000;
        bars.push({
          time: ms,
          date: formatBarDate(ms, cfg.aggregate4h ? "1h" : tf),
          open: Number(o),
          high: Number(h),
          low: Number(l),
          close: Number(c),
          volume: Number(v) || 0,
        });
      }
      if (bars.length === 0) throw new Error("No valid OHLCV bars returned");
      if (cfg.aggregate4h) {
        return {
          source: "Yahoo Finance (1H->4H aggregated)",
          bars: aggregateHourlyTo4h(bars),
          note: "4H bars aggregated from Yahoo Finance 1H series.",
        };
      }
      return { source: "Yahoo Finance", bars };
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastErr ?? new Error("Yahoo Finance unavailable");
}

export async function fetchMarketOHLCV(
  rawSymbol: string,
  rawTimeframe: string,
  limit = 260,
  preferredExchange: PreferredExchange = "auto"
): Promise<MarketDataResult> {
  const instrument = normalizeSymbol(rawSymbol);
  const tf = normalizeTimeframe(rawTimeframe);
  const cacheKey = `${instrument.display}::${tf}::${limit}::${preferredExchange}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  let res: { source: string; bars: OHLCVBar[]; note?: string } | null = null;
  const errors: string[] = [];

  const tryProvider = async (provider: Exclude<PreferredExchange, "auto">) => {
    if (provider === "binance" && instrument.binanceSymbol) {
      return await fetchBinanceKlines(instrument.binanceSymbol, tf, limit);
    }
    if (provider === "okx" && instrument.okxInstId) {
      return await fetchOkxKlines(instrument.okxInstId, tf, limit);
    }
    if (provider === "bybit" && instrument.bybitSymbol) {
      return await fetchBybitKlines(instrument.bybitSymbol, tf, limit);
    }
    if (provider === "gate" && instrument.gatePair) {
      return await fetchGateKlines(instrument.gatePair, tf, limit);
    }
    if (provider === "yahoo") {
      return await fetchYahooKlines(instrument.yahooSymbol, tf);
    }
    return null;
  };

  const order: Array<Exclude<PreferredExchange, "auto">> =
    preferredExchange !== "auto"
      ? [preferredExchange, "binance", "okx", "bybit", "gate", "yahoo"]
      : instrument.assetClass === "crypto"
        ? ["binance", "okx", "bybit", "gate", "yahoo"]
        : ["yahoo"];

  const tried = new Set<string>();
  for (const provider of order) {
    if (tried.has(provider)) continue;
    tried.add(provider);
    try {
      const attempt = await tryProvider(provider);
      if (attempt) {
        res = attempt;
        break;
      }
    } catch (e) {
      errors.push(`${provider}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (!res) {
    throw new Error(
      `Unable to load live OHLCV data for ${instrument.display} (${tf}). ${errors.join("; ")}`
    );
  }

  const trimmed = res.bars.slice(-limit);
  const out: MarketDataResult = {
    instrument,
    timeframe: tf,
    source: res.source,
    bars: trimmed,
    note: res.note,
  };
  cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: out });
  return out;
}
