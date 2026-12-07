export interface BacktestMetrics {
  final_value: number;
  total_return: number;
  annual_return: number;
  max_drawdown: number;
  sharpe: number;
  win_rate: number;
  trade_count: number;
}

export interface RunRecord {
  run_id: string;
  status: string;
  created_at: string;
  elapsed_seconds: number;
  prompt: string;
  codes: string[];
  start_date: string;
  end_date: string;
  metrics: BacktestMetrics;
  equity_curve: Array<{ date: string; equity: number; benchmark?: number }>;
  trade_log: Array<{
    date: string;
    symbol: string;
    side: "BUY" | "SELL";
    qty: number;
    price: number;
    pnl?: number;
  }>;
  code: Record<string, string>;
  pine: string | null;
  factors: Array<{
    name: string;
    path: string;
    ic_stats: { ic_mean: number; ic_std: number; ir: number; ic_positive_ratio: number };
    ic_series: Array<{ date: string; ic: number }>;
  }>;
}

export interface SessionRecord {
  session_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  status: "idle" | "running";
  config: Record<string, any>;
}

export interface MessageRecord {
  message_id: string;
  session_id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

export interface AlphaMetaRecord {
  id: string;
  zoo: "alpha101" | "gtja191" | "qlib158" | "academic" | "fundamental";
  nickname: string;
  theme: string[];
  universe: string[];
  decay_horizon: number;
  min_warmup_bars: number;
  requires_sector: boolean;
  formula_latex: string;
  columns_required: string[];
  source_code: string;
}

export interface PaperAccountRecord {
  account_id: string;
  label: string;
  market: string;
  revision: number;
  as_of: string;
  cash: number;
  equity: number;
  positions: Record<string, { qty: number; avg_cost: number; market_value: number }>;
  history: Array<{ date: string; equity: number; cash: number; trades: number }>;
}

export const runsStore = new Map<string, RunRecord>([
  [
    "run_20261202_093000",
    {
      run_id: "run_20261202_093000",
      status: "success",
      created_at: "2026-12-02 09:30:00",
      elapsed_seconds: 4.82,
      prompt: "Dual-momentum rotation across SPY, QQQ, and GLD with 20-day volatility scaling",
      codes: ["SPY.US", "QQQ.US", "GLD.US"],
      start_date: "2024-01-02",
      end_date: "2026-11-28",
      metrics: {
        final_value: 148920.45,
        total_return: 0.4892,
        annual_return: 0.1495,
        max_drawdown: -0.0942,
        sharpe: 1.64,
        win_rate: 0.583,
        trade_count: 36,
      },
      equity_curve: [
        { date: "2024-01-02", equity: 100000, benchmark: 100000 },
        { date: "2024-06-28", equity: 112450, benchmark: 114200 },
        { date: "2024-12-31", equity: 123890, benchmark: 123500 },
        { date: "2025-06-30", equity: 131240, benchmark: 128900 },
        { date: "2025-12-31", equity: 139610, benchmark: 135400 },
        { date: "2026-06-30", equity: 144180, benchmark: 138800 },
        { date: "2026-11-28", equity: 148920.45, benchmark: 142100 },
      ],
      trade_log: [
        { date: "2024-01-05", symbol: "QQQ.US", side: "BUY", qty: 120, price: 405.2 },
        { date: "2024-04-19", symbol: "QQQ.US", side: "SELL", qty: 120, price: 414.8, pnl: 1152 },
        { date: "2024-04-19", symbol: "GLD.US", side: "BUY", qty: 220, price: 221.4 },
        { date: "2024-09-12", symbol: "SPY.US", side: "BUY", qty: 95, price: 558.1 },
      ],
      code: {
        "signal_engine.py":
          "# Dual-momentum rotation with 20d inverse-volatility weights\ndef generate_signals(panel, lookback=60, vol_window=20):\n    ret = panel['close'].pct_change(lookback)\n    vol = panel['close'].pct_change().rolling(vol_window).std()\n    score = ret / vol.replace(0, float('nan'))\n    return score.rank(axis=1, ascending=False) <= 2\n",
      },
      pine: "//@version=5\nstrategy(\"Dual Momentum Rotation\", overlay=true)\nfast = ta.roc(close, 20)\nslow = ta.roc(close, 60)\nif fast > 0 and slow > 0\n    strategy.entry(\"Long\", strategy.long)\n",
      factors: [
        {
          name: "mom_vol_adj_60d",
          path: "artifacts/factors/mom_vol_adj_60d",
          ic_stats: { ic_mean: 0.048, ic_std: 0.091, ir: 0.527, ic_positive_ratio: 0.61 },
          ic_series: [
            { date: "2026-10-01", ic: 0.062 },
            { date: "2026-10-15", ic: 0.039 },
            { date: "2026-11-02", ic: 0.054 },
            { date: "2026-11-16", ic: 0.037 },
          ],
        },
      ],
    },
  ],
  [
    "run_20261201_141500",
    {
      run_id: "run_20261201_141500",
      status: "success",
      created_at: "2026-12-01 14:15:00",
      elapsed_seconds: 3.15,
      prompt: "CSI 300 cross-sectional reversal + low volatility factor backtest",
      codes: ["600000.SH", "600519.SH", "000001.SZ", "300750.SZ"],
      start_date: "2025-01-02",
      end_date: "2026-11-28",
      metrics: {
        final_value: 118430.0,
        total_return: 0.1843,
        annual_return: 0.0968,
        max_drawdown: -0.0715,
        sharpe: 1.31,
        win_rate: 0.545,
        trade_count: 44,
      },
      equity_curve: [
        { date: "2025-01-02", equity: 100000, benchmark: 100000 },
        { date: "2025-06-30", equity: 106120, benchmark: 102400 },
        { date: "2025-12-31", equity: 111850, benchmark: 105800 },
        { date: "2026-06-30", equity: 115200, benchmark: 108200 },
        { date: "2026-11-28", equity: 118430, benchmark: 109900 },
      ],
      trade_log: [
        { date: "2025-01-06", symbol: "600519.SH", side: "BUY", qty: 100, price: 1480.0 },
        { date: "2025-03-14", symbol: "300750.SZ", side: "BUY", qty: 300, price: 245.5 },
      ],
      code: {
        "signal_engine.py":
          "# Cross-sectional 5d reversal weighted by inverse 20d realized volatility\ndef generate_signals(panel):\n    rev = -panel['close'].pct_change(5)\n    vol = panel['close'].pct_change().rolling(20).std()\n    return (rev / vol).rank(axis=1, pct=True)\n",
      },
      pine: null,
      factors: [],
    },
  ],
]);

export const sessionsStore = new Map<string, SessionRecord>([
  [
    "sess_default_research",
    {
      session_id: "sess_default_research",
      title: "Dual-Momentum & Volatility Parity Study",
      created_at: "2026-12-02T09:28:00Z",
      updated_at: "2026-12-02T09:30:10Z",
      status: "idle",
      config: { model: "default", market: "us_equity" },
    },
  ],
]);

export const messagesStore = new Map<string, MessageRecord[]>([
  [
    "sess_default_research",
    [
      {
        message_id: "msg_001",
        session_id: "sess_default_research",
        role: "user",
        content: "Backtest a dual-momentum rotation across SPY, QQQ, and GLD with 20-day volatility scaling.",
        created_at: "2026-12-02T09:28:05Z",
      },
      {
        message_id: "msg_002",
        session_id: "sess_default_research",
        role: "assistant",
        content:
          "Completed backtest run_20261202_093000 across SPY.US, QQQ.US, and GLD.US: total return +48.92%, Sharpe 1.64, max drawdown -9.42% over 36 trades.",
        created_at: "2026-12-02T09:30:10Z",
      },
    ],
  ],
]);

export const alphasCatalog: AlphaMetaRecord[] = [
  {
    id: "alpha101_001",
    zoo: "alpha101",
    nickname: "Kakushadze Alpha #1",
    theme: ["reversal", "volatility"],
    universe: ["equity_us", "equity_in", "equity_kr"],
    decay_horizon: 5,
    min_warmup_bars: 25,
    requires_sector: false,
    formula_latex: "rank(ts_argmax(SignedPower((returns<0)?stddev(returns,20):close, 2.), 5)) - 0.5",
    columns_required: ["close"],
    source_code:
      "def compute(panel):\n    returns = panel['close'].pct_change()\n    cond = (returns < 0).astype(float)\n    x = ts_std(returns, 20) * cond + panel['close'] * (1.0 - cond)\n    return rank(ts_argmax(signed_power(x, 2.0), 5)) - 0.5\n",
  },
  {
    id: "alpha101_002",
    zoo: "alpha101",
    nickname: "Kakushadze Alpha #2",
    theme: ["volume", "reversal"],
    universe: ["equity_us", "equity_cn", "equity_hk"],
    decay_horizon: 6,
    min_warmup_bars: 10,
    requires_sector: false,
    formula_latex: "-1 * correlation(rank(delta(log(volume), 2)), rank(((close - open) / open)), 6)",
    columns_required: ["open", "close", "volume"],
    source_code:
      "def compute(panel):\n    return -1 * ts_corr(rank(delta(np.log(panel['volume']), 2)), rank((panel['close'] - panel['open']) / panel['open']), 6)\n",
  },
  {
    id: "alpha101_012",
    zoo: "alpha101",
    nickname: "Kakushadze Alpha #12",
    theme: ["volume", "reversal"],
    universe: ["equity_us", "equity_cn", "equity_in"],
    decay_horizon: 1,
    min_warmup_bars: 2,
    requires_sector: false,
    formula_latex: "sign(delta(volume, 1)) * (-1 * delta(close, 1))",
    columns_required: ["close", "volume"],
    source_code:
      "def compute(panel):\n    return np.sign(delta(panel['volume'], 1)) * (-1 * delta(panel['close'], 1))\n",
  },
  {
    id: "gtja191_001",
    zoo: "gtja191",
    nickname: "GTJA 191 #1",
    theme: ["volume", "reversal"],
    universe: ["equity_cn", "equity_us"],
    decay_horizon: 6,
    min_warmup_bars: 10,
    requires_sector: false,
    formula_latex: "-1 * CORR(RANK(DELTA(LOG(VOLUME), 1)), RANK(((CLOSE - OPEN) / OPEN)), 6)",
    columns_required: ["open", "close", "volume"],
    source_code:
      "def compute(panel):\n    return -1 * ts_corr(rank(delta(np.log(panel['volume']), 1)), rank((panel['close'] - panel['open']) / panel['open']), 6)\n",
  },
  {
    id: "qlib158_kmid",
    zoo: "qlib158",
    nickname: "Candle Body Ratio (KMID)",
    theme: ["momentum", "microstructure"],
    universe: ["equity_cn", "equity_us", "equity_in", "crypto"],
    decay_horizon: 3,
    min_warmup_bars: 1,
    requires_sector: false,
    formula_latex: "(close - open) / open",
    columns_required: ["open", "close"],
    source_code: "def compute(panel):\n    return (panel['close'] - panel['open']) / panel['open']\n",
  },
  {
    id: "qlib158_roc20",
    zoo: "qlib158",
    nickname: "20-Day Rate of Change (ROC20)",
    theme: ["momentum"],
    universe: ["equity_cn", "equity_us", "equity_hk", "equity_in", "crypto"],
    decay_horizon: 10,
    min_warmup_bars: 21,
    requires_sector: false,
    formula_latex: "close / delay(close, 20) - 1",
    columns_required: ["close"],
    source_code: "def compute(panel):\n    return panel['close'].pct_change(20)\n",
  },
  {
    id: "academic_carhart_mom",
    zoo: "academic",
    nickname: "Carhart 12-1 Momentum",
    theme: ["momentum"],
    universe: ["equity_us", "equity_cn", "equity_hk", "equity_in", "equity_kr"],
    decay_horizon: 21,
    min_warmup_bars: 252,
    requires_sector: false,
    formula_latex: "close_{t-21} / close_{t-252} - 1",
    columns_required: ["close"],
    source_code: "def compute(panel):\n    return panel['close'].shift(21) / panel['close'].shift(252) - 1.0\n",
  },
  {
    id: "academic_bab",
    zoo: "academic",
    nickname: "Betting Against Beta (BAB)",
    theme: ["volatility", "quality"],
    universe: ["equity_us", "equity_cn", "equity_in"],
    decay_horizon: 21,
    min_warmup_bars: 60,
    requires_sector: false,
    formula_latex: "-1 * rolling_beta(asset_ret, mkt_ret, 60)",
    columns_required: ["close"],
    source_code: "def compute(panel):\n    ret = panel['close'].pct_change()\n    mkt = ret.mean(axis=1)\n    return -1.0 * ret.rolling(60).cov(mkt) / mkt.rolling(60).var()\n",
  },
  {
    id: "fundamental_roe",
    zoo: "fundamental",
    nickname: "Return on Equity (ROE)",
    theme: ["quality"],
    universe: ["equity_cn", "equity_us", "equity_in"],
    decay_horizon: 63,
    min_warmup_bars: 1,
    requires_sector: false,
    formula_latex: "fund:roe",
    columns_required: ["fund:roe"],
    source_code: "def compute(panel):\n    return panel['fund:roe']\n",
  },
  {
    id: "fundamental_book_to_market",
    zoo: "fundamental",
    nickname: "Book-to-Market Value (B/M)",
    theme: ["value"],
    universe: ["equity_cn", "equity_us", "equity_in"],
    decay_horizon: 63,
    min_warmup_bars: 1,
    requires_sector: false,
    formula_latex: "1 / val:pb",
    columns_required: ["val:pb"],
    source_code: "def compute(panel):\n    return 1.0 / panel['val:pb'].replace(0, float('nan'))\n",
  },
];

export const alphaBenchJobs = new Map<string, Record<string, any>>();
export const alphaCompareJobs = new Map<string, Record<string, any>>();

export interface PortfolioSnapshot {
  snapshot_id: string;
  generated_at: string;
  display_currency: string;
  total_equity: number;
  total_cash: number;
  positions: Array<{
    symbol: string;
    name: string;
    market: string;
    qty: number;
    price: number;
    market_value: number;
    weight: number;
    unrealized_pnl: number;
  }>;
}

export const portfolioSettings = {
  display_currency: "USD",
  sources: [
    {
      connection_id: "local_paper_main",
      source_kind: "paper",
      label: "Local Research Book",
      enabled: true,
      order: 0,
      include_cash: true,
    },
  ],
};

export let latestPortfolioSnapshot: PortfolioSnapshot = {
  snapshot_id: "snap_20261205_001",
  generated_at: "2026-12-05T09:00:00Z",
  display_currency: "USD",
  total_equity: 125400.0,
  total_cash: 25400.0,
  positions: [
    {
      symbol: "SPY.US",
      name: "SPDR S&P 500 ETF",
      market: "us_equity",
      qty: 80,
      price: 585.0,
      market_value: 46800.0,
      weight: 0.3732,
      unrealized_pnl: 3120.0,
    },
    {
      symbol: "QQQ.US",
      name: "Invesco QQQ Trust",
      market: "us_equity",
      qty: 60,
      price: 510.0,
      market_value: 30600.0,
      weight: 0.244,
      unrealized_pnl: 2140.0,
    },
    {
      symbol: "GLD.US",
      name: "SPDR Gold Shares",
      market: "us_equity",
      qty: 90,
      price: 251.11,
      market_value: 22600.0,
      weight: 0.1802,
      unrealized_pnl: 1890.0,
    },
  ],
};

export function setLatestPortfolioSnapshot(snapshot: PortfolioSnapshot): void {
  latestPortfolioSnapshot = snapshot;
}

export const portfolioHistory: Array<{
  snapshot_id: string;
  date: string;
  total_equity: number;
  total_cash: number;
}> = [
  { snapshot_id: "snap_20261128_001", date: "2026-11-28", total_equity: 122150.0, total_cash: 25400.0 },
  { snapshot_id: "snap_20261202_001", date: "2026-12-02", total_equity: 124080.0, total_cash: 25400.0 },
  { snapshot_id: "snap_20261205_001", date: "2026-12-05", total_equity: 125400.0, total_cash: 25400.0 },
];

export const paperAccountsStore = new Map<string, PaperAccountRecord>([
  [
    "pa_demo_us",
    {
      account_id: "pa_demo_us",
      label: "US Momentum Paper Book",
      market: "us_equity",
      revision: 1,
      as_of: "2026-12-05",
      cash: 45000.0,
      equity: 102500.0,
      positions: {
        "SPY.US": { qty: 50, avg_cost: 570.0, market_value: 29250.0 },
        "NVDA.US": { qty: 200, avg_cost: 135.0, market_value: 28250.0 },
      },
      history: [
        { date: "2026-12-01", equity: 100000.0, cash: 100000.0, trades: 0 },
        { date: "2026-12-05", equity: 102500.0, cash: 45000.0, trades: 2 },
      ],
    },
  ],
]);

export const skillsList = [
  { name: "backtest", description: "Run and evaluate quantitative trading strategies across 13 market engines." },
  { name: "alpha-zoo", description: "Search, benchmark, and compare 478 pre-built quantitative alphas." },
  { name: "options-payoff", description: "Multi-leg Black-Scholes options payoff, Greeks, and IV scenario analysis." },
  { name: "correlation-regime", description: "Cross-asset Pearson/Spearman correlation matrix and regime density state machine." },
  { name: "shadow-account", description: "Extract trading rules from broker trade journals and backtest delta-PnL." },
  { name: "portfolio-rebalance", description: "Multi-source portfolio aggregation, FX normalization, and rebalance proposals." },
  { name: "paper-trade", description: "Stateful paper trading accounts with deterministic replay and fee modeling." },
];
