export type Bias = "Bullish" | "Bearish" | "Neutral";
export type Confidence = "Low" | "Medium" | "High";
export type SuggestedAction = "Buy" | "Sell" | "Wait";
export type JournalOutcome = "OPEN" | "WON" | "LOST" | "BREAKEVEN" | "EXPIRED" | "SAVED_BY_WAIT";
export type StrategyId = "ema_crossover" | "rsi_pullback" | "atr_breakout" | "trend_discount";

export interface VisionExtraction {
  isClear: boolean;
  clarityIssues: string;
  detectedSymbol: string;
  detectedTimeframe: string;
  visualBias: Bias;
  visualReason: string;
  visualStructure: string;
  visibleTools: string;
  visibleLevels: string;
}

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

export interface ChartSeriesPoint {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ema20: number;
  ema50: number;
}

export interface ConfluenceReport {
  symbol: string;
  timeframe: string;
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
    trend: string;
    lastEvent: string;
    recentSwingHigh: number;
    recentSwingLow: number;
    equilibrium50: number;
    priceZone: string;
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
  quantBias: Bias;
  pillarVotes: {
    structure: Bias;
    trendStrength: Bias;
    momentum: Bias;
    volumeFlow: Bias;
    liquidityPosition: string;
  };
  seriesForChart: ChartSeriesPoint[];
}

export interface HybridBrief {
  symbolAndTimeframe: string;
  higherTimeframeContext: string;
  visualBias: { bias: Bias; reason: string };
  quantitativeBias: { bias: Bias; reason: string };
  combinedBias: Bias;
  confidence: Confidence;
  suggestedAction: SuggestedAction;
  structureAndInstitutionalMap: {
    marketStructure: string;
    liquidityAndZones: string;
    volumeAndTrendStrength: string;
  };
  toolsSkillChecklist?: {
    marketStructure: string;
    institutionalSmc: string;
    technicalIndicators: string;
    volumeProfileAndFlow: string;
    fibAndMeasurement: string;
    higherTimeframeAndRisk: string;
  };
  howAnalysisWasDone?: string[];
  whyPriceMayMoveThisWay?: string;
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
  platformExecutionGuides?: {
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

export interface WatchlistScanItem {
  symbol: string;
  timeframe: string;
  source: string;
  lastPrice: number;
  changePct: number;
  quantBias: Bias;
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

export interface GroundedSource {
  title: string;
  uri: string;
}

export interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  hasImage?: boolean;
  previewUrl?: string;
  brief?: HybridBrief;
  quant?: ConfluenceReport;
  htfQuant?: ConfluenceReport;
  scanResults?: WatchlistScanItem[];
  backtest?: BacktestOutput;
  sources?: GroundedSource[];
  toolsUsed?: string[];
}

export interface AgentSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  turns: ChatTurn[];
}

export interface JournalEntry {
  id: string;
  createdAt: string;
  symbol: string;
  timeframe: string;
  action: SuggestedAction;
  confidence: Confidence;
  visualBias: string;
  quantBias: string;
  aligned: boolean;
  entryZone: string;
  stopLoss: string;
  takeProfit: string;
  holdingPeriod: string;
  riskUsd: number;
  outcome: JournalOutcome;
  pnlPct: number;
  notes: string;
}

export interface JournalStats {
  totalLogged: number;
  openTrades: number;
  closedTrades: number;
  winRate: number;
  expectancyPct: number;
  alignedWinRate: number;
  totalWaits: number;
  savedByWait: number;
}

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

export type MemoryCategory =
  | "mistake_lesson"
  | "winning_pattern"
  | "user_preference"
  | "market_insight";

export interface TradingMemory {
  id: string;
  createdAt: string;
  category: MemoryCategory;
  symbol: string;
  timeframe: string;
  title: string;
  lesson: string;
  mistakeTag?: string;
  sourceType: "journal_review" | "chat_memory" | "manual";
  sourceRefId?: string;
  importance: number;
}

export interface MemoryStorageStatus {
  backend: "convex" | "local-persistent-cache";
  convexUrlConfigured: boolean;
  convexSynced: boolean;
  lastConvexError: string | null;
  sessionCount: number;
  journalCount: number;
  memoryCount: number;
}
