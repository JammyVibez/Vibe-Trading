import { FunctionDeclaration, GoogleGenAI, Type } from "@google/genai";
import { BacktestOutput, runLiveBacktest, StrategyId } from "./backtester.js";
import { analyzeConfluence, ConfluenceReport } from "./confluence.js";
import {
  addMemory,
  buildCrossSessionLearningContext,
  computeJournalStats,
  JournalEntry,
  listAgentSessions,
  listJournalEntries,
  listMemories,
  MemoryCategory,
  TradingMemory,
} from "./journalStore.js";
import { fetchMarketOHLCV, higherTimeframeOf, normalizeTimeframe, PreferredExchange } from "./marketData.js";
import { AssetWatchlistCategory, scanMarketWatchlist, WatchlistScanItem } from "./marketScanner.js";

const MODEL = "gemini-4-hydrogen";

function getAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in server secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function safeParseJson<T>(rawText: string | undefined, label: string): T {
  const trimmed = (rawText ?? "").trim();
  if (!trimmed) {
    throw new Error(`${label} returned an empty response from Gemini.`);
  }
  // Strip optional markdown code fences
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(withoutFences) as T;
  } catch {
    const firstBrace = withoutFences.indexOf("{");
    const lastBrace = withoutFences.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const sliced = withoutFences.slice(firstBrace, lastBrace + 1);
      try {
        return JSON.parse(sliced) as T;
      } catch {
        // fall through to descriptive error
      }
    }
    throw new Error(`${label} returned non-JSON output. Please try again.`);
  }
}

export interface VisionExtraction {
  isClear: boolean;
  clarityIssues: string;
  detectedSymbol: string;
  detectedTimeframe: string;
  visualBias: "Bullish" | "Bearish" | "Neutral";
  visualReason: string;
  visualStructure: string;
  visibleTools: string;
  visibleLevels: string;
}

export interface HybridBrief {
  symbolAndTimeframe: string;
  higherTimeframeContext: string;
  visualBias: { bias: "Bullish" | "Bearish" | "Neutral"; reason: string };
  quantitativeBias: { bias: "Bullish" | "Bearish" | "Neutral"; reason: string };
  combinedBias: "Bullish" | "Bearish" | "Neutral";
  confidence: "Low" | "Medium" | "High";
  suggestedAction: "Buy" | "Sell" | "Wait";
  structureAndInstitutionalMap: {
    marketStructure: string;
    liquidityAndZones: string;
    volumeAndTrendStrength: string;
  };
  toolsSkillChecklist: {
    marketStructure: string;
    institutionalSmc: string;
    technicalIndicators: string;
    volumeProfileAndFlow: string;
    fibAndMeasurement: string;
    higherTimeframeAndRisk: string;
  };
  howAnalysisWasDone: string[];
  whyPriceMayMoveThisWay: string;
  riskRewardCheck: {
    estimatedRisk: string;
    estimatedReward: string;
    ratio: string;
    acceptable: boolean;
  };
  howToPlaceTrade: {
    orderType: string;
    entryZone: string;
    stopLossOrder: string;
    takeProfitOrder: string;
    positionSizingRule: string;
    recommendedUnits: string;
  };
  platformExecutionGuides: {
    metaTrader5: {
      symbolFormat: string;
      orderType: string;
      lotSizeTip: string;
      steps: string[];
    };
    bybit: {
      marketAndMode: string;
      orderType: string;
      quantityAndTpSl: string;
      steps: string[];
    };
    exness: {
      instrumentAndAccount: string;
      orderType: string;
      lotSizeTip: string;
      steps: string[];
    };
    otherApps: {
      universalTicket: string;
      steps: string[];
    };
  };
  holdingPeriod: {
    type: "Scalp" | "Intraday" | "Swing" | "Position" | "None";
    approximateDuration: string;
    reasoningAndExample: string;
  };
  keyLevels: {
    support: string;
    resistance: string;
    invalidation: string;
  };
  exitLogic: {
    takeProfitIdea: string;
    stopInvalidationIdea: string;
    timeBasedExit: string;
  };
  riskNotes: string;
  teachingNote: string;
  summary: string;
}

export interface GroundedSource {
  title: string;
  uri: string;
}

const HYBRID_BRIEF_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    symbolAndTimeframe: { type: Type.STRING },
    higherTimeframeContext: { type: Type.STRING },
    visualBias: {
      type: Type.OBJECT,
      properties: {
        bias: { type: Type.STRING, enum: ["Bullish", "Bearish", "Neutral"] },
        reason: { type: Type.STRING },
      },
      required: ["bias", "reason"],
    },
    quantitativeBias: {
      type: Type.OBJECT,
      properties: {
        bias: { type: Type.STRING, enum: ["Bullish", "Bearish", "Neutral"] },
        reason: { type: Type.STRING },
      },
      required: ["bias", "reason"],
    },
    combinedBias: { type: Type.STRING, enum: ["Bullish", "Bearish", "Neutral"] },
    confidence: { type: Type.STRING, enum: ["Low", "Medium", "High"] },
    suggestedAction: { type: Type.STRING, enum: ["Buy", "Sell", "Wait"] },
    structureAndInstitutionalMap: {
      type: Type.OBJECT,
      properties: {
        marketStructure: { type: Type.STRING },
        liquidityAndZones: { type: Type.STRING },
        volumeAndTrendStrength: { type: Type.STRING },
      },
      required: ["marketStructure", "liquidityAndZones", "volumeAndTrendStrength"],
    },
    toolsSkillChecklist: {
      type: Type.OBJECT,
      properties: {
        marketStructure: { type: Type.STRING },
        institutionalSmc: { type: Type.STRING },
        technicalIndicators: { type: Type.STRING },
        volumeProfileAndFlow: { type: Type.STRING },
        fibAndMeasurement: { type: Type.STRING },
        higherTimeframeAndRisk: { type: Type.STRING },
      },
      required: [
        "marketStructure",
        "institutionalSmc",
        "technicalIndicators",
        "volumeProfileAndFlow",
        "fibAndMeasurement",
        "higherTimeframeAndRisk",
      ],
    },
    howAnalysisWasDone: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    whyPriceMayMoveThisWay: { type: Type.STRING },
    riskRewardCheck: {
      type: Type.OBJECT,
      properties: {
        estimatedRisk: { type: Type.STRING },
        estimatedReward: { type: Type.STRING },
        ratio: { type: Type.STRING },
        acceptable: { type: Type.BOOLEAN },
      },
      required: ["estimatedRisk", "estimatedReward", "ratio", "acceptable"],
    },
    howToPlaceTrade: {
      type: Type.OBJECT,
      properties: {
        orderType: { type: Type.STRING },
        entryZone: { type: Type.STRING },
        stopLossOrder: { type: Type.STRING },
        takeProfitOrder: { type: Type.STRING },
        positionSizingRule: { type: Type.STRING },
        recommendedUnits: { type: Type.STRING },
      },
      required: [
        "orderType",
        "entryZone",
        "stopLossOrder",
        "takeProfitOrder",
        "positionSizingRule",
        "recommendedUnits",
      ],
    },
    platformExecutionGuides: {
      type: Type.OBJECT,
      properties: {
        metaTrader5: {
          type: Type.OBJECT,
          properties: {
            symbolFormat: { type: Type.STRING },
            orderType: { type: Type.STRING },
            lotSizeTip: { type: Type.STRING },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["symbolFormat", "orderType", "lotSizeTip", "steps"],
        },
        bybit: {
          type: Type.OBJECT,
          properties: {
            marketAndMode: { type: Type.STRING },
            orderType: { type: Type.STRING },
            quantityAndTpSl: { type: Type.STRING },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["marketAndMode", "orderType", "quantityAndTpSl", "steps"],
        },
        exness: {
          type: Type.OBJECT,
          properties: {
            instrumentAndAccount: { type: Type.STRING },
            orderType: { type: Type.STRING },
            lotSizeTip: { type: Type.STRING },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["instrumentAndAccount", "orderType", "lotSizeTip", "steps"],
        },
        otherApps: {
          type: Type.OBJECT,
          properties: {
            universalTicket: { type: Type.STRING },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["universalTicket", "steps"],
        },
      },
      required: ["metaTrader5", "bybit", "exness", "otherApps"],
    },
    holdingPeriod: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING, enum: ["Scalp", "Intraday", "Swing", "Position", "None"] },
        approximateDuration: { type: Type.STRING },
        reasoningAndExample: { type: Type.STRING },
      },
      required: ["type", "approximateDuration", "reasoningAndExample"],
    },
    keyLevels: {
      type: Type.OBJECT,
      properties: {
        support: { type: Type.STRING },
        resistance: { type: Type.STRING },
        invalidation: { type: Type.STRING },
      },
      required: ["support", "resistance", "invalidation"],
    },
    exitLogic: {
      type: Type.OBJECT,
      properties: {
        takeProfitIdea: { type: Type.STRING },
        stopInvalidationIdea: { type: Type.STRING },
        timeBasedExit: { type: Type.STRING },
      },
      required: ["takeProfitIdea", "stopInvalidationIdea", "timeBasedExit"],
    },
    riskNotes: { type: Type.STRING },
    teachingNote: { type: Type.STRING },
    summary: { type: Type.STRING },
  },
  required: [
    "symbolAndTimeframe",
    "higherTimeframeContext",
    "visualBias",
    "quantitativeBias",
    "combinedBias",
    "confidence",
    "suggestedAction",
    "structureAndInstitutionalMap",
    "toolsSkillChecklist",
    "howAnalysisWasDone",
    "whyPriceMayMoveThisWay",
    "riskRewardCheck",
    "howToPlaceTrade",
    "platformExecutionGuides",
    "holdingPeriod",
    "keyLevels",
    "exitLogic",
    "riskNotes",
    "teachingNote",
    "summary",
  ],
};

async function extractVisionFromChart(
  ai: GoogleGenAI,
  imageBase64: string,
  mimeType: string,
  userHint: string
): Promise<VisionExtraction> {
  const response = await ai.models.generateContent({
    model: MODEL,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        },
        {
          text: `Inspect this trading chart screenshot carefully. User message: "${userHint || "None"}".
Check clarity first: are candlesticks sharp, is a price axis visible, and can you read the symbol & timeframe (or did the user provide them)?
If blurry, heavily cropped without price axis, or unreadable, set isClear=false and list what is missing in clarityIssues. Never invent numbers.`,
        },
      ],
    },
    config: {
      systemInstruction:
        "You are a disciplined institutional chart reader. Extract ONLY what is visually present in the screenshot. If Volume Profile, Fixed/Session Volume Profile, Volume Footprint, or TPO are plotted on the chart, note them in visibleTools; otherwise state none.",
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          isClear: { type: Type.BOOLEAN },
          clarityIssues: { type: Type.STRING },
          detectedSymbol: { type: Type.STRING },
          detectedTimeframe: { type: Type.STRING },
          visualBias: { type: Type.STRING, enum: ["Bullish", "Bearish", "Neutral"] },
          visualReason: { type: Type.STRING },
          visualStructure: { type: Type.STRING },
          visibleTools: { type: Type.STRING },
          visibleLevels: { type: Type.STRING },
        },
        required: [
          "isClear",
          "clarityIssues",
          "detectedSymbol",
          "detectedTimeframe",
          "visualBias",
          "visualReason",
          "visualStructure",
          "visibleTools",
          "visibleLevels",
        ],
      },
    },
  });

  return safeParseJson<VisionExtraction>(response.text, "Gemini Vision chart reader");
}

function summarizeQuantForPrompt(quant: ConfluenceReport, htfQuant: ConfluenceReport | null) {
  return {
    chartTimeframe: {
      symbol: quant.symbol,
      timeframe: quant.timeframe,
      source: quant.source,
      lastPrice: quant.lastPrice,
      changePct: quant.changePct,
      quantBias: quant.quantBias,
      pillarVotes: quant.pillarVotes,
      indicators: quant.indicators,
      structure: quant.structure,
      institutional: quant.institutional,
    },
    higherTimeframe: htfQuant
      ? {
          timeframe: htfQuant.timeframe,
          quantBias: htfQuant.quantBias,
          trend: htfQuant.structure.trend,
          lastEvent: htfQuant.structure.lastEvent,
          ema20: htfQuant.indicators.ema20,
          ema50: htfQuant.indicators.ema50,
          rsi14: htfQuant.indicators.rsi14,
          adx14: htfQuant.indicators.adx14,
          pdh: htfQuant.institutional.pdh,
          pdl: htfQuant.institutional.pdl,
          pwh: htfQuant.institutional.pwh,
          pwl: htfQuant.institutional.pwl,
          priceZone: htfQuant.structure.priceZone,
        }
      : null,
  };
}

export async function synthesizeBriefFromQuant(params: {
  ai: GoogleGenAI;
  resolvedSymbol: string;
  resolvedTf: string;
  quant: ConfluenceReport | null;
  htfQuant: ConfluenceReport | null;
  dataError?: string;
  vision?: VisionExtraction | null;
  imageBase64?: string;
  imageMimeType?: string;
  userMessage?: string;
  accountBalance?: number;
  sessionId?: string;
}): Promise<HybridBrief> {
  const accountBalance = Number(params.accountBalance) > 0 ? Number(params.accountBalance) : 10000;
  const maxRiskUsd = Number((accountBalance * 0.01).toFixed(2));

  const quantContextText = params.quant
    ? JSON.stringify(summarizeQuantForPrompt(params.quant, params.htfQuant), null, 2)
    : `LIVE MARKET DATA UNAVAILABLE: ${params.dataError || "Unknown error"}. Do NOT fabricate numbers; set Confidence=Low and SuggestedAction=Wait.`;

  const memoryContextText = buildCrossSessionLearningContext({
    focusSymbol: params.resolvedSymbol,
    excludeSessionId: params.sessionId,
  });

  const parts: any[] = [];
  if (!params.vision && params.imageBase64 && params.imageMimeType) {
    parts.push({
      inlineData: {
        mimeType: params.imageMimeType,
        data: params.imageBase64,
      },
    });
  }
  parts.push({
    text: `Analyze this setup for a trader learning in PAPER / DEMO mode.

User Request: ${params.userMessage || `${params.resolvedSymbol} ${params.resolvedTf}`}
Paper Account Equity: $${accountBalance} (1% max risk per trade = $${maxRiskUsd})

Vision Pre-Read:
${
  params.vision
    ? JSON.stringify(params.vision, null, 2)
    : params.imageBase64
      ? "Chart screenshot attached directly above: inspect candlestick sharpness, visible price axis, market structure (HH/HL/LH/LL, BOS/CHOCH), S/R, and any plotted indicators/Volume Profile first. If the image is too blurry or cropped without a price scale, set Confidence=Low, SuggestedAction=Wait, and note the clarity issue in visualBias.reason."
      : "No screenshot uploaded — quantitative + institutional analysis only (set Visual Bias to Neutral and state no screenshot was attached)."
}

Real Live Quantitative & Higher-Timeframe Data:
${quantContextText}

Persistent Convex Memory, Past Mistakes & Cross-Session Chats:
${memoryContextText}`,
  });

  const synthResp = await params.ai.models.generateContent({
    model: MODEL,
    contents: { parts },
    config: {
      systemInstruction: `You are Vibe-Trading's Hybrid Chart & Institutional Analyst for a user in PAPER / DEMO mode.
Evaluate ALL 6 skill categories transparently and teach the user step-by-step:
1. Never invent prices, indicators, or Volume Footprint/TPO data. If Footprint/TPO is not visible on a screenshot, explicitly note "Footprint/TPO not plotted — using OHLCV volume, OBV, VWAP, and Volume-by-Price POC."
2. Anti-Clutter Pillar Discipline: synthesize Market Structure (S/R, HH/HL/LH/LL, BOS, CHOCH), Institutional SMC (Order Blocks, FVG, Liquidity Sweeps, PDH/PDL, PWH/PWL, Premium vs Discount), Technical Indicators (EMA 20/50/SMA200, RSI 14, MACD, ADX 14, ATR 14, Bollinger Bands, VWAP, OBV), Volume Analysis (Volume-by-Price POC & HVN), Fibonacci & Measurement (0.382/0.5/0.618/0.786/1.272/1.618, R:R >= 1.5:1), and Multi-Timeframe (HTF) Context.
3. Self-Learning Memory & Past Mistake Guardrail:
   - Carefully inspect the "Persistent Convex Memory, Past Mistakes & Cross-Session Chats" section.
   - If the current setup repeats or resembles a previously logged mistake (e.g., entering while Visual and Quant conflict, fighting HTF trend, chasing stretched price, or a prior loss pattern on this symbol), explicitly call it out in riskNotes and teachingNote, and lean toward Wait unless all gates cleanly pass.
   - Apply any stored user preferences or lessons from previous chats naturally.
4. Clear Actionable Verdict (Buy / Sell / Wait):
   - Set SuggestedAction = "Buy" or "Sell" when structure, quant pillars, HTF context, and R:R >= 1.5:1 align cleanly.
   - Set SuggestedAction = "Wait" ONLY when Visual and Quant conflict directly, OR price is overextended (>1.5x ATR from EMA20), OR HTF resistance/support directly blocks the trade, OR R:R < 1.5:1. Whenever Wait is chosen, specify the exact trigger price/candle close that flips it to Buy or Sell!
5. How to Place the Trade & Platform Execution Guides:
   - In howToPlaceTrade: if Buy/Sell, give exact Order Type, Entry Zone, Stop-Loss price, Take-Profit 1 & 2, and unit sizing for $${maxRiskUsd} / |Entry - Stop|. If Wait, state "None — Do not place an order yet" plus the exact price alert/candle-close trigger to watch.
   - In platformExecutionGuides: ALWAYS populate concrete, beginner-friendly step-by-step order ticket instructions for:
     * metaTrader5: symbol format (e.g. BTCUSD / XAUUSD / EURUSD), MT5 order type (Market Execution, Buy Limit, Sell Limit, Buy Stop, Sell Stop), estimated lot size for 1% risk, and exact 3-4 steps inside MT5 Mobile/Desktop.
     * bybit: market type (Spot or USDT Perpetual Isolated 1x-3x demo), Order Type (Limit/Conditional/Market), Entry/TP/SL Mark Price trigger, and quantity sizing.
     * exness: instrument name, Exness Trade App/Web Terminal order type, lot sizing for $${maxRiskUsd} risk, and 3-4 steps.
     * otherApps: universal steps for OKX, Binance, TradingView Paper, or stock broker apps. (If SuggestedAction=Wait, tell the user what price alert to set in each app first before placing any order.)
6. howAnalysisWasDone: provide 4-6 concise bullet steps explaining step-by-step how you inspected the chart/data with these tools.
7. whyPriceMayMoveThisWay: explain the causal market-mechanics reason (liquidity sweep, absorption, FVG/OB reaction, trend momentum, or HTF ceiling) why price is likely to behave this way.
8. Holding Period matched to timeframe ${params.resolvedTf}:
   - 5m-15m: Scalp (30m - 3h)
   - 30m-1h: Intraday (few hours - 1 day)
   - 4h: Intraday / Short Swing (1 - 3 days)
   - 1d: Swing (4 days - 2 weeks)
   - 1w: Position (3 - 10 weeks)
   - If Wait: type="None", approximateDuration="None while waiting", and explain expected duration once triggered.`,
      responseMimeType: "application/json",
      responseSchema: HYBRID_BRIEF_SCHEMA,
    },
  });

  return safeParseJson<HybridBrief>(synthResp.text, "Hybrid brief synthesizer");
}

function inferSymbolFromMessage(message?: string): string {
  if (!message) return "";
  const stopWords = new Set([
    "BUY", "SELL", "WAIT", "LONG", "SHORT", "CHART", "TRADE", "SETUP", "ANALYZE",
    "CHECK", "PLEASE", "WITH", "LIVE", "DATA", "THIS", "THAT", "WHAT", "WHEN",
    "SHOULD", "FROM", "INTO", "PAST", "ENTRY", "STOP", "LOSS", "TAKE", "PROFIT",
    "BYBIT", "EXNESS", "MT5", "BINANCE", "OKX", "HIGH", "LOW", "RSI", "MACD",
    "EMA", "SMA", "VWAP", "ATR", "ADX", "OBV", "SMC", "FVG", "BOS", "CHOCH",
    "DAILY", "WEEKLY", "HOURLY", "SCALP", "SWING", "PAPER", "RISK", "NEWS",
    "BULLISH", "BEARISH", "NEUTRAL", "GOLD", "CRYPTO", "STOCK", "FOREX",
  ]);
  const tokens = message.toUpperCase().match(/\b[A-Z]{2,12}(?:USDT|USDC|USD|PERP)?\b/g) ?? [];
  for (const tok of tokens) {
    if (stopWords.has(tok)) continue;
    if (
      tok.endsWith("USDT") ||
      tok.endsWith("USDC") ||
      tok.endsWith("USD") ||
      /^(BTC|ETH|SOL|BNB|XRP|DOGE|ADA|AVAX|LINK|PEPE|WIF|BONK|SHIB|SUI|TON|TRX|XAUUSD|XAGUSD|USOIL|US30|NAS100|SPX500|EURUSD|GBPUSD|USDJPY|AUDUSD|USDCAD|NVDA|AAPL|MSFT|TSLA|AMD|META|AMZN|GOOGL|SPY|QQQ)$/.test(tok)
    ) {
      return tok;
    }
  }
  return "";
}

function inferTimeframeFromMessage(message?: string): string {
  if (!message) return "";
  const m = message.match(/\b(5m|15m|30m|1h|4h|1d|1w|daily|weekly|hourly)\b/i);
  if (!m) return "";
  const raw = m[1].toLowerCase();
  if (raw === "daily") return "1d";
  if (raw === "weekly") return "1w";
  if (raw === "hourly") return "1h";
  return raw;
}

export async function runHybridChartAnalysis(params: {
  imageBase64?: string;
  imageMimeType?: string;
  symbolInput?: string;
  timeframeInput?: string;
  userMessage?: string;
  accountBalance?: number;
  sessionId?: string;
}): Promise<{
  brief: HybridBrief;
  vision: VisionExtraction | null;
  quant: ConfluenceReport | null;
  htfQuant: ConfluenceReport | null;
  toolsUsed: string[];
  dataError?: string;
}> {
  const ai = getAIClient();
  const accountBalance = Number(params.accountBalance) > 0 ? Number(params.accountBalance) : 10000;
  const maxRiskUsd = Number((accountBalance * 0.01).toFixed(2));
  const toolsUsed = ["Market Structure (BOS/CHOCH)", "SMC Liquidity & FVG/OB", "10-Indicator Quant Suite", "Volume Profile POC", "Fibonacci & R:R"];
  if (listMemories().length > 0 || listJournalEntries().some((e) => e.outcome !== "OPEN")) {
    toolsUsed.push("Convex Memory & Past-Mistake Check");
  }

  const cleanBase64 = params.imageBase64
    ? params.imageBase64.replace(/^data:[^;]+;base64,/i, "").trim()
    : undefined;
  const safeMime =
    params.imageMimeType && /^image\/(png|jpeg|jpg|webp|gif)$/i.test(params.imageMimeType)
      ? params.imageMimeType === "image/jpg"
        ? "image/jpeg"
        : params.imageMimeType
      : "image/jpeg";

  const knownSymbol = (params.symbolInput || inferSymbolFromMessage(params.userMessage)).trim();
  const inferredTf = inferTimeframeFromMessage(params.userMessage);
  let resolvedTf = normalizeTimeframe(inferredTf || params.timeframeInput || "4h");
  let vision: VisionExtraction | null = null;

  // Fast single-pass mode when symbol is already known from input or prompt;
  // only do a pre-read Vision call when no symbol was provided and we need Gemini to read it off the image.
  if (cleanBase64) {
    toolsUsed.unshift("Gemini Vision Chart Reader");
    if (!knownSymbol) {
      vision = await extractVisionFromChart(
        ai,
        cleanBase64,
        safeMime,
        `${params.symbolInput || ""} ${params.timeframeInput || ""} ${params.userMessage || ""}`.trim()
      );
      resolvedTf = normalizeTimeframe(
        params.timeframeInput || inferredTf || vision.detectedTimeframe || "4h"
      );
    }
  }

  // Unclear screenshot gate (when pre-read ran)
  if (vision && !vision.isClear) {
    return {
      vision,
      quant: null,
      htfQuant: null,
      toolsUsed: ["Gemini Vision Chart Reader", "Clarity & Risk Gate"],
      brief: {
        symbolAndTimeframe: `${params.symbolInput || vision.detectedSymbol || "Unknown"} — ${params.timeframeInput || vision.detectedTimeframe || "Unknown"}`,
        higherTimeframeContext: "Skipped — screenshot unclear",
        visualBias: { bias: "Neutral", reason: `Screenshot unclear: ${vision.clarityIssues}` },
        quantitativeBias: { bias: "Neutral", reason: "Waiting for a clear symbol/timeframe screenshot before committing." },
        combinedBias: "Neutral",
        confidence: "Low",
        suggestedAction: "Wait",
        structureAndInstitutionalMap: {
          marketStructure: "Unreadable from current screenshot",
          liquidityAndZones: "Not evaluated",
          volumeAndTrendStrength: "Not evaluated",
        },
        toolsSkillChecklist: {
          marketStructure: "Blocked by unclear screenshot",
          institutionalSmc: "Not evaluated",
          technicalIndicators: "Not evaluated",
          volumeProfileAndFlow: "Not evaluated",
          fibAndMeasurement: "Not evaluated",
          higherTimeframeAndRisk: "Clarity gate triggered — Wait",
        },
        howAnalysisWasDone: [
          "1. Ran Gemini Vision clarity inspection on the uploaded chart image.",
          `2. Detected clarity issue: ${vision.clarityIssues}.`,
          "3. Halted trade execution under the Unclear Screenshot Gate to avoid guessing levels.",
        ],
        whyPriceMayMoveThisWay:
          "Insufficient visual structure to project directional probability reliably until candlesticks, price scale, and symbol/timeframe are readable.",
        riskRewardCheck: {
          estimatedRisk: "N/A",
          estimatedReward: "N/A",
          ratio: "N/A — setup skipped",
          acceptable: false,
        },
        howToPlaceTrade: {
          orderType: "None — Do not place an order yet",
          entryZone: "Upload a sharper TradingView chart showing candlesticks, right price axis, and symbol/timeframe.",
          stopLossOrder: "None",
          takeProfitOrder: "None",
          positionSizingRule: `Risk max 1% ($${maxRiskUsd} on $${accountBalance} paper equity) once a clear setup qualifies.`,
          recommendedUnits: "0",
        },
        platformExecutionGuides: {
          metaTrader5: {
            symbolFormat: "Confirm symbol on clean chart first",
            orderType: "Wait — do not open an order",
            lotSizeTip: `Max 1% risk ($${maxRiskUsd}) once setup clears`,
            steps: ["Upload a clear screenshot first so MT5 entry, SL, and lot size can be verified."],
          },
          bybit: {
            marketAndMode: "Demo / Paper Spot or Isolated 1x",
            orderType: "Wait — no order",
            quantityAndTpSl: "0 units while waiting",
            steps: ["Re-upload a sharp chart before placing any Bybit Limit or Market order."],
          },
          exness: {
            instrumentAndAccount: "Demo account",
            orderType: "Wait — no order",
            lotSizeTip: "0.00 lots while waiting",
            steps: ["Upload a readable chart with price scale first."],
          },
          otherApps: {
            universalTicket: "Wait — upload clear chart first",
            steps: ["Never enter an order when levels cannot be read clearly."],
          },
        },
        holdingPeriod: {
          type: "None",
          approximateDuration: "None while waiting",
          reasoningAndExample: "Never trade off an unreadable or cropped chart.",
        },
        keyLevels: {
          support: "Unconfirmed",
          resistance: "Unconfirmed",
          invalidation: "Unconfirmed",
        },
        exitLogic: {
          takeProfitIdea: "None — upload a clean chart first.",
          stopInvalidationIdea: "None",
          timeBasedExit: "None",
        },
        riskNotes: `Unclear screenshot detected: ${vision.clarityIssues}. Re-upload a clean chart with max 2-3 indicators, visible candles, and right-side price scale.`,
        teachingNote:
          "Rule #1 of risk management: if you cannot clearly see structure and price levels, you have no edge. Waiting for clarity saves unnecessary paper and real losses.",
        summary: `The uploaded screenshot could not be read reliably (${vision.clarityIssues}). Please upload a cleaner TradingView chart with visible candles, price axis, and timeframe so I can pair it with live quantitative data.`,
      },
    };
  }

  const resolvedSymbol = (knownSymbol || vision?.detectedSymbol || "").trim();

  if (!resolvedSymbol) {
    throw new Error("Please specify a symbol (e.g., BTCUSDT, AAPL, EURUSD) or include it clearly on the chart.");
  }

  let quant: ConfluenceReport | null = null;
  let htfQuant: ConfluenceReport | null = null;
  let dataError: string | undefined;

  try {
    const [baseData, htfData] = await Promise.all([
      fetchMarketOHLCV(resolvedSymbol, resolvedTf, 240),
      fetchMarketOHLCV(resolvedSymbol, higherTimeframeOf(resolvedTf), 200),
    ]);
    quant = analyzeConfluence({
      symbol: baseData.instrument.display,
      timeframe: baseData.timeframe,
      source: baseData.source,
      bars: baseData.bars,
    });
    htfQuant = analyzeConfluence({
      symbol: htfData.instrument.display,
      timeframe: htfData.timeframe,
      source: htfData.source,
      bars: htfData.bars,
    });
    toolsUsed.push(`Live ${quant.timeframe.toUpperCase()} + ${htfQuant.timeframe.toUpperCase()} HTF Data (${quant.source})`);
  } catch (err) {
    dataError = err instanceof Error ? err.message : String(err);
  }

  const brief = await synthesizeBriefFromQuant({
    ai,
    resolvedSymbol,
    resolvedTf,
    quant,
    htfQuant,
    dataError,
    vision,
    imageBase64: cleanBase64,
    imageMimeType: safeMime,
    userMessage: params.userMessage,
    accountBalance,
    sessionId: params.sessionId,
  });

  return { brief, vision, quant, htfQuant, toolsUsed, dataError };
}

const analyzeMarketSymbolDeclaration: FunctionDeclaration = {
  name: "analyze_market_symbol",
  description:
    "Pulls real live OHLCV market data for a stock, ETF, crypto, or forex symbol and its Higher Timeframe, computing Market Structure (HH/HL/LH/LL, BOS, CHOCH), SMC Liquidity (PDH/PDL, PWH/PWL, Order Blocks, FVG, Liquidity Sweeps, Premium/Discount), Technical Indicators (EMA 20/50/SMA200, RSI 14, MACD, ADX 14, ATR 14, Bollinger Bands, VWAP, OBV), Volume Profile POC, and Fibonacci levels.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      symbol: {
        type: Type.STRING,
        description: "Ticker symbol such as BTCUSDT, ETHUSDT, SOLUSDT, AAPL, NVDA, SPY, EURUSD, XAUUSD.",
      },
      timeframe: {
        type: Type.STRING,
        description: "Chart timeframe: 5m, 15m, 30m, 1h, 4h, 1d, or 1w.",
      },
      exchange: {
        type: Type.STRING,
        enum: ["auto", "binance", "okx", "bybit", "gate", "yahoo"],
        description: "Optional preferred live market data exchange.",
      },
    },
    required: ["symbol", "timeframe"],
  },
};

const scanMarketWatchlistDeclaration: FunctionDeclaration = {
  name: "scan_market_watchlist",
  description:
    "Scans live prices, trend structure, RSI, ADX, and institutional confluence across a basket of top crypto pairs, US stocks/ETFs, or forex/gold pairs to rank which assets look most bullish or bearish right now.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      category: {
        type: Type.STRING,
        enum: ["crypto", "stocks", "forex", "all"],
        description: "Asset category to scan.",
      },
      timeframe: {
        type: Type.STRING,
        description: "Timeframe to scan: 1h, 4h, or 1d (use 1d or 4h for stocks).",
      },
    },
    required: ["category", "timeframe"],
  },
};

const runQuickBacktestDeclaration: FunctionDeclaration = {
  name: "run_quick_backtest",
  description:
    "Runs a real historical OHLCV strategy backtest with next-bar execution and fees, returning return %, buy-and-hold benchmark %, Sharpe ratio, max drawdown, win rate, and trade count.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      symbol: { type: Type.STRING, description: "Ticker symbol e.g. BTCUSDT, AAPL, NVDA." },
      timeframe: { type: Type.STRING, description: "15m, 1h, 4h, 1d, or 1w." },
      strategy: {
        type: Type.STRING,
        enum: ["ema_crossover", "rsi_pullback", "atr_breakout", "trend_discount"],
        description: "Strategy to test.",
      },
    },
    required: ["symbol", "timeframe", "strategy"],
  },
};

const getPaperJournalSummaryDeclaration: FunctionDeclaration = {
  name: "get_paper_journal_summary",
  description: "Reads the user's logged Paper Trade Journal performance stats and recent entries.",
  parameters: {
    type: Type.OBJECT,
    properties: {},
  },
};

const saveTradingMemoryDeclaration: FunctionDeclaration = {
  name: "save_trading_memory",
  description:
    "Saves a persistent lesson, mistake post-mortem, user trading rule/preference, or recurring pattern into the Convex AI memory database so the AI remembers and applies it across future chats and chart reviews.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      category: {
        type: Type.STRING,
        enum: ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"],
        description: "Type of memory to store.",
      },
      symbol: {
        type: Type.STRING,
        description: "Symbol like BTCUSDT, AAPL, XAUUSD, or GLOBAL if it applies to all markets.",
      },
      timeframe: {
        type: Type.STRING,
        description: "Timeframe like 4h, 1d, or ALL.",
      },
      title: {
        type: Type.STRING,
        description: "Short memorable rule or lesson title.",
      },
      lesson: {
        type: Type.STRING,
        description: "Detailed actionable takeaway or mistake warning for future trades.",
      },
      mistakeTag: {
        type: Type.STRING,
        description: "Optional tag like counter_htf, overextended_entry, visual_quant_conflict, poor_rr, revenge_trade.",
      },
      importance: {
        type: Type.NUMBER,
        description: "Priority from 1 (minor note) to 5 (critical risk rule).",
      },
    },
    required: ["category", "symbol", "title", "lesson"],
  },
};

const recallTradingMemoriesDeclaration: FunctionDeclaration = {
  name: "recall_trading_memories",
  description:
    "Queries the Convex AI memory store for past mistakes, stored user rules/preferences, closed paper trade outcomes, and highlights from previous chat sessions.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      symbol: {
        type: Type.STRING,
        description: "Optional symbol filter (e.g. BTCUSDT, AAPL) or empty for all.",
      },
      category: {
        type: Type.STRING,
        enum: ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"],
        description: "Optional category filter.",
      },
    },
  },
};

function extractSourcesFromResponse(resp: any): GroundedSource[] {
  const chunks = resp?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const out: GroundedSource[] = [];
  for (const ch of chunks) {
    const uri = ch?.web?.uri;
    const title = ch?.web?.title;
    if (typeof uri === "string" && uri.startsWith("http") && !seen.has(uri)) {
      seen.add(uri);
      out.push({ title: typeof title === "string" && title.trim() ? title : uri, uri });
    }
  }
  return out.slice(0, 8);
}

export async function runResearchChatTurn(params: {
  message: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  latestContext?: { brief?: HybridBrief; quant?: ConfluenceReport; htfQuant?: ConfluenceReport };
  accountBalance?: number;
  sessionId?: string;
}): Promise<{
  reply: string;
  brief?: HybridBrief;
  quant?: ConfluenceReport;
  htfQuant?: ConfluenceReport;
  scanResults?: WatchlistScanItem[];
  backtest?: BacktestOutput;
  sources?: GroundedSource[];
  toolsUsed: string[];
}> {
  const ai = getAIClient();
  const accountBalance = Number(params.accountBalance) > 0 ? Number(params.accountBalance) : 10000;

  const tools = [
    { googleSearch: {} },
    {
      functionDeclarations: [
        analyzeMarketSymbolDeclaration,
        scanMarketWatchlistDeclaration,
        runQuickBacktestDeclaration,
        getPaperJournalSummaryDeclaration,
        saveTradingMemoryDeclaration,
        recallTradingMemoriesDeclaration,
      ],
    },
  ];
  const toolConfig = { includeServerSideToolInvocations: true } as any;

  const contextSnippets: string[] = [];
  if (params.latestContext?.brief) {
    contextSnippets.push(
      `Active Brief Context (${params.latestContext.brief.symbolAndTimeframe}): Action=${params.latestContext.brief.suggestedAction}, Combined=${params.latestContext.brief.combinedBias}, Confidence=${params.latestContext.brief.confidence}.`
    );
  }
  if (params.latestContext?.quant) {
    const q = params.latestContext.quant;
    contextSnippets.push(
      `Active Quant Snapshot (${q.symbol} ${q.timeframe}): Price=${q.lastPrice}, QuantBias=${q.quantBias}, RSI14=${q.indicators.rsi14}, ADX14=${q.indicators.adx14.adx}, Structure=${q.structure.trend}, PDH=${q.institutional.pdh}, PDL=${q.institutional.pdl}.`
    );
  }

  const persistentMemoryContext = buildCrossSessionLearningContext({
    focusSymbol: params.latestContext?.quant?.symbol,
    excludeSessionId: params.sessionId,
  });

  const recentHistory = params.history
    .slice(-8)
    .map((h) => `${h.role === "user" ? "User" : "Assistant"}: ${h.content}`)
    .join("\n\n");

  const fullUserPrompt = `${contextSnippets.length ? `Current Workspace Context:\n${contextSnippets.join("\n")}\n\n` : ""}Persistent Convex Memory, Past Mistakes & Previous Chats:\n${persistentMemoryContext}\n\n${
    recentHistory ? `Recent Conversation (Current Session):\n${recentHistory}\n\n` : ""
  }Current Date: ${new Date().toISOString().slice(0, 10)}
Paper Account Equity: $${accountBalance} (1% max risk = $${(accountBalance * 0.01).toFixed(2)})

User Message: ${params.message}`;

  const contents: any[] = [{ role: "user", parts: [{ text: fullUserPrompt }] }];

  const systemInstruction = `You are Vibe-Trading, an elite hybrid trading research AI assistant and patient mentor with persistent Convex long-term memory.
You have live tools:
- googleSearch: use this whenever the user asks for market news, earnings, macro catalysts, stock/crypto headlines, or investment/market recommendations.
- analyze_market_symbol: use this whenever a specific stock, crypto, or forex symbol is mentioned for trade analysis, Buy/Sell/Wait guidance, or technical levels.
- scan_market_watchlist: use this whenever the user asks which crypto or stocks are bullish/bearish, what to trade/invest in, or wants market ideas ranked by live technical confluence.
- run_quick_backtest: use this when the user asks to test a strategy historically.
- get_paper_journal_summary: use this when the user asks about their paper trading performance.
- save_trading_memory: use this whenever the user states a personal trading rule/preference (e.g. "remember I use Bybit", "I always risk 1%"), shares a mistake they made, or reaches a key lesson worth remembering in future chats!
- recall_trading_memories: use this when the user asks about past mistakes, previous chats, learned lessons, or patterns across sessions.

Rules:
1. NEVER invent prices, indicator values, or news headlines. Always call the real tools and cite the real numbers returned.
2. Check Persistent Convex Memory & Past Mistakes before giving any trade setup: if a setup resembles a past mistake from the Paper Journal or stored memories, explicitly warn the user so they avoid repeating it. Reference relevant insights from previous chat sessions naturally.
3. When analyzing a trade or recommending a stock/crypto idea, ALWAYS teach the user:
   - What tools/indicators you ran and what they showed (Market Structure BOS/CHOCH, SMC Liquidity PDH/PDL/FVG/OB/Premium-Discount, EMA 20/50/200, RSI, MACD, ADX, ATR, OBV, VWAP, Volume Profile POC, Fibonacci, Higher-Timeframe alignment).
   - WHY price is likely to move that way (market mechanics, liquidity sweep, momentum, or catalyst).
   - A clear Buy / Sell / Wait stance with Entry Zone, Stop-Loss invalidation, Target, Risk-to-Reward, and step-by-step how to enter on **MetaTrader 5 (MT5)**, **Bybit**, **Exness**, and general trading apps (order type, lot/unit sizing for 1% paper risk, SL/TP fields).
4. Remind users gently that all recommendations are educational research / paper-trading ideas, never guaranteed financial advice.`;

  let latestQuant: ConfluenceReport | undefined;
  let latestHtfQuant: ConfluenceReport | undefined;
  let latestScanResults: WatchlistScanItem[] | undefined;
  let latestBacktest: BacktestOutput | undefined;
  const toolsUsed = new Set<string>();
  const allSources: GroundedSource[] = [];
  const seenSourceUris = new Set<string>();

  const collectSources = (resp: any) => {
    const found = extractSourcesFromResponse(resp);
    if (found.length > 0) toolsUsed.add("Google Search (Live News & Web)");
    for (const s of found) {
      if (!seenSourceUris.has(s.uri)) {
        seenSourceUris.add(s.uri);
        allSources.push(s);
      }
    }
  };

  let finalText = "";
  for (let step = 0; step < 4; step++) {
    const resp = await ai.models.generateContent({
      model: MODEL,
      contents,
      config: {
        systemInstruction,
        tools,
        toolConfig,
      },
    });
    collectSources(resp);

    const prevContent = resp.candidates?.[0]?.content;
    const calls = resp.functionCalls;

    if (!calls || calls.length === 0 || !prevContent) {
      finalText = (resp.text ?? "").trim();
      break;
    }

    contents.push(prevContent);
    const responseParts: any[] = [];

    for (const call of calls) {
      const args = (call.args ?? {}) as Record<string, any>;
      let toolPayload: Record<string, any>;

      try {
        if (call.name === "analyze_market_symbol") {
          const sym = String(args.symbol || "BTCUSDT").trim();
          const tf = normalizeTimeframe(String(args.timeframe || "4h"));
          const ex = (["auto", "binance", "okx", "bybit", "gate", "yahoo"].includes(String(args.exchange))
            ? String(args.exchange)
            : "auto") as PreferredExchange;
          const [baseData, htfData] = await Promise.all([
            fetchMarketOHLCV(sym, tf, 240, ex),
            fetchMarketOHLCV(sym, higherTimeframeOf(tf), 200, ex),
          ]);
          latestQuant = analyzeConfluence({
            symbol: baseData.instrument.display,
            timeframe: baseData.timeframe,
            source: baseData.source,
            bars: baseData.bars,
          });
          latestHtfQuant = analyzeConfluence({
            symbol: htfData.instrument.display,
            timeframe: htfData.timeframe,
            source: htfData.source,
            bars: htfData.bars,
          });
          toolsUsed.add(`Analyze ${latestQuant.symbol} ${latestQuant.timeframe.toUpperCase()} + ${latestHtfQuant.timeframe.toUpperCase()} HTF`);
          toolPayload = summarizeQuantForPrompt(latestQuant, latestHtfQuant);
        } else if (call.name === "scan_market_watchlist") {
          const cat = (["crypto", "stocks", "forex", "all"].includes(String(args.category))
            ? String(args.category)
            : "crypto") as AssetWatchlistCategory;
          const tf = String(args.timeframe || (cat === "stocks" ? "1d" : "4h"));
          const scan = await scanMarketWatchlist(cat, tf);
          latestScanResults = scan.items;
          toolsUsed.add(`Live Watchlist Scanner (${cat.toUpperCase()} ${scan.timeframe.toUpperCase()})`);
          toolPayload = scan;
        } else if (call.name === "run_quick_backtest") {
          const sym = String(args.symbol || "BTCUSDT");
          const tf = String(args.timeframe || "1d");
          const strat = (["ema_crossover", "rsi_pullback", "atr_breakout", "trend_discount"].includes(String(args.strategy))
            ? String(args.strategy)
            : "trend_discount") as StrategyId;
          latestBacktest = await runLiveBacktest({
            symbol: sym,
            timeframe: tf,
            strategy: strat,
            initialCapital: accountBalance,
          });
          toolsUsed.add(`Historical Backtest (${latestBacktest.symbol} · ${strat})`);
          toolPayload = {
            symbol: latestBacktest.symbol,
            timeframe: latestBacktest.timeframe,
            strategy: latestBacktest.strategy,
            bars_tested: latestBacktest.bars_tested,
            metrics: latestBacktest.metrics,
          };
        } else if (call.name === "get_paper_journal_summary") {
          toolsUsed.add("Paper Trade Journal Audit");
          toolPayload = {
            stats: computeJournalStats(),
            recentEntries: listJournalEntries().slice(0, 6),
          };
        } else if (call.name === "save_trading_memory") {
          const category = (
            ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"].includes(
              String(args.category)
            )
              ? String(args.category)
              : "market_insight"
          ) as MemoryCategory;
          const saved = addMemory({
            category,
            symbol: String(args.symbol || "GLOBAL"),
            timeframe: String(args.timeframe || "ALL"),
            title: String(args.title || "Saved Trading Lesson").slice(0, 120),
            lesson: String(args.lesson || "").slice(0, 600),
            mistakeTag: typeof args.mistakeTag === "string" ? args.mistakeTag : undefined,
            sourceType: "chat_memory",
            sourceRefId: params.sessionId,
            importance: Number(args.importance) || 4,
          });
          toolsUsed.add(`Saved Convex Memory (${saved.symbol})`);
          toolPayload = { saved };
        } else if (call.name === "recall_trading_memories") {
          const sym = typeof args.symbol === "string" ? args.symbol : undefined;
          const cat = ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"].includes(
            String(args.category)
          )
            ? (String(args.category) as MemoryCategory)
            : undefined;
          toolsUsed.add("Recalled Convex Memories & Past Chats");
          toolPayload = {
            memories: listMemories({ symbol: sym, category: cat }).slice(0, 15),
            crossSessionSummary: buildCrossSessionLearningContext({
              focusSymbol: sym,
              excludeSessionId: params.sessionId,
            }),
          };
        } else {
          toolPayload = { error: `Unknown tool: ${call.name}` };
        }
      } catch (err) {
        toolPayload = { error: err instanceof Error ? err.message : String(err) };
      }

      responseParts.push({
        functionResponse: {
          id: call.id,
          name: call.name,
          response: toolPayload,
        },
      });
    }

    contents.push({ role: "user", parts: responseParts });
  }

  // If user asked for a trade analysis / buy-or-sell decision on a single symbol and we pulled live quant,
  // also attach a structured HybridBrief card so they get the exact Buy/Sell/Wait execution + R:R + 1% sizing + Log button.
  let structuredBrief: HybridBrief | undefined;
  const wantsTradeDecision = /\b(buy|sell|long|short|trade|setup|analy[sz]e|entry|signal|should i)\b/i.test(
    params.message
  );
  if (latestQuant && wantsTradeDecision && !latestScanResults) {
    try {
      structuredBrief = await synthesizeBriefFromQuant({
        ai,
        resolvedSymbol: latestQuant.symbol,
        resolvedTf: latestQuant.timeframe,
        quant: latestQuant,
        htfQuant: latestHtfQuant ?? null,
        userMessage: params.message,
        accountBalance,
        sessionId: params.sessionId,
      });
    } catch {
      // Non-fatal: conversational reply already contains the full analysis
    }
  }

  return {
    reply: finalText || "Analysis complete.",
    brief: structuredBrief,
    quant: latestQuant,
    htfQuant: latestHtfQuant,
    scanResults: latestScanResults,
    backtest: latestBacktest,
    sources: allSources.length > 0 ? allSources : undefined,
    toolsUsed: Array.from(toolsUsed),
  };
}

export async function recordTradeOutcomeMemory(entry: JournalEntry): Promise<TradingMemory | null> {
  if (entry.outcome === "OPEN") return null;

  const isLoss = entry.outcome === "LOST";
  const isWinOrWait = entry.outcome === "WON" || entry.outcome === "SAVED_BY_WAIT";
  const defaultCategory: MemoryCategory = isLoss
    ? "mistake_lesson"
    : isWinOrWait
      ? "winning_pattern"
      : "market_insight";

  const deterministicTitle = isLoss
    ? `${entry.symbol} ${entry.timeframe} Loss Post-Mortem (${entry.pnlPct}%)`
    : entry.outcome === "SAVED_BY_WAIT"
      ? `${entry.symbol} ${entry.timeframe} Saved By Wait`
      : `${entry.symbol} ${entry.timeframe} ${entry.outcome} (${entry.pnlPct >= 0 ? "+" : ""}${entry.pnlPct}%)`;

  const deterministicLesson = isLoss
    ? `${entry.action} setup on ${entry.symbol} (${entry.timeframe}) ended LOST (${entry.pnlPct}%). Visual=${entry.visualBias}, Quant=${entry.quantBias}, Aligned=${entry.aligned}. ${
        !entry.aligned
          ? "Avoid taking trades when Visual and Quantitative biases conflict. "
          : ""
      }${entry.notes ? `Trader notes: ${entry.notes}` : "Re-check HTF ceiling/floor and invalidation before next entry."}`
    : `${entry.action} setup on ${entry.symbol} (${entry.timeframe}) finished ${entry.outcome} (${entry.pnlPct >= 0 ? "+" : ""}${entry.pnlPct}%). Visual=${entry.visualBias}, Quant=${entry.quantBias}, Aligned=${entry.aligned}. ${entry.notes || ""}`.trim();

  if (!process.env.GEMINI_API_KEY) {
    return addMemory({
      category: defaultCategory,
      symbol: entry.symbol,
      timeframe: entry.timeframe,
      title: deterministicTitle,
      lesson: deterministicLesson,
      mistakeTag: isLoss && !entry.aligned ? "visual_quant_conflict" : isLoss ? "loss_review" : undefined,
      sourceType: "journal_review",
      sourceRefId: entry.id,
      importance: isLoss ? 5 : 4,
    });
  }

  try {
    const ai = getAIClient();
    const resp = await ai.models.generateContent({
      model: MODEL,
      contents: `Create a concise, practical trading memory lesson from this closed Paper Journal trade:
${JSON.stringify(entry, null, 2)}

If outcome is LOST, identify the sharpest root mistake or risk guardrail to remember next time.
If outcome is WON or SAVED_BY_WAIT, summarize the repeatable winning habit.`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            lesson: { type: Type.STRING },
            mistakeTag: { type: Type.STRING },
            importance: { type: Type.NUMBER },
          },
          required: ["title", "lesson", "importance"],
        },
      },
    });
    const parsed = safeParseJson<{
      title: string;
      lesson: string;
      mistakeTag?: string;
      importance: number;
    }>(resp.text, "Post-mortem memory generator");

    return addMemory({
      category: defaultCategory,
      symbol: entry.symbol,
      timeframe: entry.timeframe,
      title: parsed.title || deterministicTitle,
      lesson: parsed.lesson || deterministicLesson,
      mistakeTag: parsed.mistakeTag || (isLoss ? "loss_review" : undefined),
      sourceType: "journal_review",
      sourceRefId: entry.id,
      importance: parsed.importance || (isLoss ? 5 : 4),
    });
  } catch {
    return addMemory({
      category: defaultCategory,
      symbol: entry.symbol,
      timeframe: entry.timeframe,
      title: deterministicTitle,
      lesson: deterministicLesson,
      mistakeTag: isLoss && !entry.aligned ? "visual_quant_conflict" : isLoss ? "loss_review" : undefined,
      sourceType: "journal_review",
      sourceRefId: entry.id,
      importance: isLoss ? 5 : 4,
    });
  }
}

export async function distillMemoriesFromChatsAndJournal(): Promise<TradingMemory[]> {
  const ai = getAIClient();
  const sessions = listAgentSessions().slice(0, 8);
  const journal = listJournalEntries().slice(0, 15);
  const existing = listMemories().slice(0, 15);

  const chatDigest = sessions
    .map((s) => {
      const lines = s.turns
        .slice(-6)
        .map((t) => `${t.role.toUpperCase()}: ${t.content.replace(/\s+/g, " ").slice(0, 220)}`)
        .join("\n");
      return lines ? `Session "${s.title}" (${s.id}):\n${lines}` : "";
    })
    .filter(Boolean)
    .join("\n\n");

  if (!chatDigest && journal.length === 0) {
    return [];
  }

  const resp = await ai.models.generateContent({
    model: MODEL,
    contents: `Review the user's recent chats and paper journal trades below, and extract 1 to 4 NEW, specific, non-duplicate memories the AI should remember going forward (mistakes to avoid, user preferences/platforms like MT5/Bybit/Exness, winning patterns, or symbol-specific insights).

Existing Memories (do not duplicate these):
${JSON.stringify(existing.map((m) => ({ symbol: m.symbol, title: m.title })), null, 2)}

Paper Journal:
${JSON.stringify(journal, null, 2)}

Previous Chats:
${chatDigest}`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          extracted: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                category: {
                  type: Type.STRING,
                  enum: ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"],
                },
                symbol: { type: Type.STRING },
                timeframe: { type: Type.STRING },
                title: { type: Type.STRING },
                lesson: { type: Type.STRING },
                mistakeTag: { type: Type.STRING },
                importance: { type: Type.NUMBER },
              },
              required: ["category", "symbol", "timeframe", "title", "lesson", "importance"],
            },
          },
        },
        required: ["extracted"],
      },
    },
  });

  const parsed = safeParseJson<{
    extracted: Array<{
      category: MemoryCategory;
      symbol: string;
      timeframe: string;
      title: string;
      lesson: string;
      mistakeTag?: string;
      importance: number;
    }>;
  }>(resp.text, "Memory distiller");

  const added: TradingMemory[] = [];
  for (const item of parsed.extracted ?? []) {
    added.push(
      addMemory({
        category: item.category,
        symbol: item.symbol || "GLOBAL",
        timeframe: item.timeframe || "ALL",
        title: item.title,
        lesson: item.lesson,
        mistakeTag: item.mistakeTag,
        sourceType: "chat_memory",
        importance: item.importance || 4,
      })
    );
  }
  return added;
}
