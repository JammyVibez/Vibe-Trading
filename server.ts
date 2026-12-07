import "dotenv/config";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express, { NextFunction, Request, Response } from "express";

import { alphaRouter } from "./src/routes/alpha.js";
import { optionsRouter } from "./src/routes/options.js";
import { portfolioAndPaperRouter } from "./src/routes/portfolioAndPaper.js";
import { runsRouter } from "./src/routes/runs.js";
import { sessionsRouter } from "./src/routes/sessions.js";
import { stubsRouter } from "./src/routes/stubs.js";
import { systemRouter } from "./src/routes/system.js";
import { runLiveBacktest, StrategyId } from "./src/server/backtester.js";
import { analyzeConfluence } from "./src/server/confluence.js";
import {
  distillMemoriesFromChatsAndJournal,
  recordTradeOutcomeMemory,
  runHybridChartAnalysis,
  runResearchChatTurn,
} from "./src/server/hybridAgent.js";
import {
  addJournalEntry,
  addMemory,
  appendSessionTurn,
  computeJournalStats,
  createAgentSession,
  deleteJournalEntry,
  deleteMemory,
  getAgentSession,
  getStorageStatus,
  initMemoryStore,
  JournalOutcome,
  listAgentSessions,
  listJournalEntries,
  listMemories,
  MemoryCategory,
  updateJournalEntry,
} from "./src/server/journalStore.js";
import { fetchMarketOHLCV, higherTimeframeOf, PreferredExchange } from "./src/server/marketData.js";
import { AssetWatchlistCategory, scanMarketWatchlist } from "./src/server/marketScanner.js";
import { evaluateAlphaOnLiveMarket } from "./src/server/liveQuant.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, "dist");

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";
const VALID_STRATEGIES = new Set<StrategyId>([
  "ema_crossover",
  "rsi_pullback",
  "atr_breakout",
  "trend_discount",
]);
const VALID_OUTCOMES = new Set<JournalOutcome>([
  "OPEN",
  "WON",
  "LOST",
  "BREAKEVEN",
  "EXPIRED",
  "SAVED_BY_WAIT",
]);

function mapApiError(err: unknown): { status: number; detail: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes("GEMINI_API_KEY is not configured")) {
    return { status: 503, detail: msg };
  }
  if (msg.includes("Please specify a symbol") || msg.includes("Unsupported") || msg.includes("Could not load")) {
    return { status: 400, detail: msg };
  }
  if (/401|403|429|quota|API key/i.test(msg)) {
    return { status: 502, detail: `Gemini service error: ${msg}` };
  }
  return { status: 500, detail: msg || "Unexpected server error" };
}

async function startServer() {
  const memoryInitPromise = initMemoryStore().catch((err) => {
    console.warn("[Convex] Startup init warning:", err instanceof Error ? err.message : String(err));
  });
  let memoryInitSettled = false;
  void memoryInitPromise.finally(() => {
    memoryInitSettled = true;
  });

  const app = express();

  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: "15mb" }));

  // Ensure initial Convex load gets a brief head start for /api/* data endpoints without delaying server port binding
  app.use("/api", async (req: Request, _res: Response, next: NextFunction) => {
    if (!memoryInitSettled && req.path !== "/") {
      await Promise.race([memoryInitPromise, new Promise<void>((resolve) => setTimeout(resolve, 2000))]);
    }
    next();
  });

  // Optional Bearer token guard only when VIBE_TRADING_API_KEY is configured
  app.use((req: Request, res: Response, next: NextFunction) => {
    const configuredKey = (process.env.VIBE_TRADING_API_KEY || "").trim();
    if (!configuredKey) {
      next();
      return;
    }
    const isFrontendOrHealth =
      req.path === "/" ||
      req.path === "/live" ||
      req.path === "/health" ||
      req.path === "/ready" ||
      req.path === "/api" ||
      !req.path.startsWith("/api/");
    if (isFrontendOrHealth) {
      next();
      return;
    }
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const a = Buffer.from(token);
    const b = Buffer.from(configuredKey);
    if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ detail: "Unauthorized" });
      return;
    }
    next();
  });

  // --- Hybrid Analyst Sessions ---
  app.get("/api/agent-sessions", (_req: Request, res: Response) => {
    res.json({ sessions: listAgentSessions() });
  });

  app.post("/api/agent-sessions", (req: Request, res: Response) => {
    const title = typeof req.body?.title === "string" ? req.body.title : undefined;
    const session = createAgentSession(title);
    res.status(201).json({ session });
  });

  app.get("/api/agent-sessions/:id", (req: Request, res: Response) => {
    const session = getAgentSession(String(req.params.id));
    if (!session) {
      res.status(404).json({ detail: "Session not found" });
      return;
    }
    res.json({ session });
  });

  // --- Hybrid Chart + Quant Analysis ---
  app.post("/api/hybrid/analyze", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : undefined;
      const imageMimeType = typeof body.imageMimeType === "string" ? body.imageMimeType.trim() : undefined;
      const symbolInput = typeof body.symbol === "string" ? body.symbol.trim() : "";
      const timeframeInput = typeof body.timeframe === "string" ? body.timeframe.trim() : "";
      const userMessage = typeof body.message === "string" ? body.message.trim() : "";
      const accountBalance = Number(body.accountBalance) > 0 ? Number(body.accountBalance) : 10000;
      const requestedSessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";

      if (!imageBase64 && !symbolInput) {
        res.status(400).json({
          detail: "Provide a TradingView screenshot or enter a ticker symbol (e.g., BTCUSDT, AAPL, EURUSD).",
        });
        return;
      }

      const activeSession =
        (requestedSessionId ? getAgentSession(requestedSessionId) : undefined) ||
        listAgentSessions()[0] ||
        createAgentSession();

      const result = await runHybridChartAnalysis({
        imageBase64,
        imageMimeType: imageMimeType || "image/png",
        symbolInput,
        timeframeInput,
        userMessage,
        accountBalance,
        sessionId: activeSession.id,
      });

      const promptLabel =
        userMessage ||
        `${symbolInput || result.vision?.detectedSymbol || "Uploaded chart"} ${timeframeInput || result.vision?.detectedTimeframe || ""}`.trim();

      appendSessionTurn(
        activeSession.id,
        {
          id: `turn_${crypto.randomUUID().slice(0, 8)}`,
          role: "user",
          content: promptLabel || "Chart screenshot analysis",
          createdAt: new Date().toISOString(),
          hasImage: Boolean(imageBase64),
        },
        result.brief.symbolAndTimeframe
      );

      const updatedSession = appendSessionTurn(activeSession.id, {
        id: `turn_${crypto.randomUUID().slice(0, 8)}`,
        role: "assistant",
        content: result.brief.summary,
        createdAt: new Date().toISOString(),
        brief: result.brief,
        quant: result.quant ?? undefined,
        htfQuant: result.htfQuant ?? undefined,
        toolsUsed: result.toolsUsed,
      });

      res.json({
        session: updatedSession,
        ...result,
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Multi-turn Research Follow-Up Chat ---
  app.post("/api/hybrid/chat", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (!message) {
        res.status(400).json({ detail: "Message is required" });
        return;
      }
      const requestedSessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      const session =
        (requestedSessionId ? getAgentSession(requestedSessionId) : undefined) ||
        listAgentSessions()[0] ||
        createAgentSession("Research Chat");

      const latestAssistantWithContext = [...session.turns]
        .reverse()
        .find((t) => t.role === "assistant" && (t.brief || t.quant));

      const history = session.turns.map((t) => ({
        role: t.role,
        content: t.content,
      }));

      const accountBalance = Number(body.accountBalance) > 0 ? Number(body.accountBalance) : 10000;
      const chatResult = await runResearchChatTurn({
        message,
        history,
        accountBalance,
        sessionId: session.id,
        latestContext: latestAssistantWithContext
          ? {
              brief: latestAssistantWithContext.brief,
              quant: latestAssistantWithContext.quant,
              htfQuant: latestAssistantWithContext.htfQuant,
            }
          : undefined,
      });

      appendSessionTurn(
        session.id,
        {
          id: `turn_${crypto.randomUUID().slice(0, 8)}`,
          role: "user",
          content: message,
          createdAt: new Date().toISOString(),
        },
        message.slice(0, 42)
      );

      const updatedSession = appendSessionTurn(session.id, {
        id: `turn_${crypto.randomUUID().slice(0, 8)}`,
        role: "assistant",
        content: chatResult.reply,
        createdAt: new Date().toISOString(),
        brief: chatResult.brief,
        quant: chatResult.quant,
        htfQuant: chatResult.htfQuant,
        scanResults: chatResult.scanResults,
        backtest: chatResult.backtest,
        sources: chatResult.sources,
        toolsUsed: chatResult.toolsUsed,
      });

      res.json({
        session: updatedSession,
        reply: chatResult.reply,
        brief: chatResult.brief ?? null,
        fetchedQuant: chatResult.quant ?? null,
        scanResults: chatResult.scanResults ?? null,
        backtest: chatResult.backtest ?? null,
        sources: chatResult.sources ?? [],
        toolsUsed: chatResult.toolsUsed,
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Live Watchlist Scanner (Bullish/Bearish Crypto, Stocks, Forex) ---
  app.get("/api/market-scan", async (req: Request, res: Response) => {
    try {
      const rawCat = String(req.query.category || "crypto").toLowerCase();
      const category = (["crypto", "stocks", "forex", "all"].includes(rawCat)
        ? rawCat
        : "crypto") as AssetWatchlistCategory;
      const timeframe = String(req.query.timeframe || (category === "stocks" ? "1d" : "4h")).trim();
      const scan = await scanMarketWatchlist(category, timeframe);
      res.json(scan);
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Live Market Data + Confluence ---
  app.get("/api/market-data", async (req: Request, res: Response) => {
    try {
      const symbol = String(req.query.symbol || "").trim();
      const timeframe = String(req.query.timeframe || "4h").trim();
      const includeHtf = String(req.query.includeHtf || "false") === "true";
      const rawEx = String(req.query.exchange || "auto").toLowerCase();
      const exchange = (["auto", "binance", "okx", "bybit", "gate", "yahoo"].includes(rawEx)
        ? rawEx
        : "auto") as PreferredExchange;

      if (!symbol) {
        res.status(400).json({ detail: "symbol query parameter is required" });
        return;
      }

      const market = await fetchMarketOHLCV(symbol, timeframe, 240, exchange);
      const quant = analyzeConfluence({
        symbol: market.instrument.display,
        timeframe: market.timeframe,
        source: market.source,
        bars: market.bars,
      });

      let htfQuant = null;
      if (includeHtf) {
        try {
          const htfMarket = await fetchMarketOHLCV(symbol, higherTimeframeOf(market.timeframe), 200, exchange);
          htfQuant = analyzeConfluence({
            symbol: htfMarket.instrument.display,
            timeframe: htfMarket.timeframe,
            source: htfMarket.source,
            bars: htfMarket.bars,
          });
        } catch {
          htfQuant = null;
        }
      }

      res.json({ quant, htfQuant });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Live Alpha Factor Evaluation ---
  app.post("/api/alpha/evaluate", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const alphaId = typeof body.alphaId === "string" ? body.alphaId.trim() : "alpha_001";
      const symbol = typeof body.symbol === "string" ? body.symbol.trim() : "";
      const timeframe = typeof body.timeframe === "string" ? body.timeframe.trim() : "1d";
      if (!symbol) {
        res.status(400).json({ detail: "symbol is required" });
        return;
      }
      const evaluation = await evaluateAlphaOnLiveMarket({ alphaId, symbol, timeframe });
      res.json(evaluation);
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Live Historical Backtest Runner ---
  app.post("/api/backtest/run", async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const symbol = typeof body.symbol === "string" ? body.symbol.trim() : "";
      const timeframe = typeof body.timeframe === "string" ? body.timeframe.trim() : "1d";
      const strategy = (typeof body.strategy === "string" ? body.strategy.trim() : "ema_crossover") as StrategyId;
      const initialCapital = Number(body.initialCapital) > 0 ? Number(body.initialCapital) : 10000;

      if (!symbol) {
        res.status(400).json({ detail: "symbol is required" });
        return;
      }
      if (!VALID_STRATEGIES.has(strategy)) {
        res.status(400).json({ detail: "Unsupported strategy" });
        return;
      }

      const result = await runLiveBacktest({
        symbol,
        timeframe,
        strategy,
        initialCapital,
      });
      res.json(result);
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  // --- Paper Trade Journal & 2-4 Week Audit ---
  app.get("/api/journal", (_req: Request, res: Response) => {
    res.json({
      entries: listJournalEntries(),
      stats: computeJournalStats(),
    });
  });

  app.post("/api/journal", (req: Request, res: Response) => {
    const body = req.body ?? {};
    const symbol = typeof body.symbol === "string" ? body.symbol.trim() : "";
    const timeframe = typeof body.timeframe === "string" ? body.timeframe.trim() : "4h";
    const action = body.action === "Buy" || body.action === "Sell" || body.action === "Wait" ? body.action : "Wait";
    const confidence =
      body.confidence === "Low" || body.confidence === "Medium" || body.confidence === "High"
        ? body.confidence
        : "Low";
    if (!symbol) {
      res.status(400).json({ detail: "symbol is required" });
      return;
    }

    const entry = addJournalEntry({
      symbol,
      timeframe,
      action,
      confidence,
      visualBias: typeof body.visualBias === "string" ? body.visualBias : "Neutral",
      quantBias: typeof body.quantBias === "string" ? body.quantBias : "Neutral",
      aligned: Boolean(body.aligned),
      entryZone: typeof body.entryZone === "string" ? body.entryZone : "N/A",
      stopLoss: typeof body.stopLoss === "string" ? body.stopLoss : "N/A",
      takeProfit: typeof body.takeProfit === "string" ? body.takeProfit : "N/A",
      holdingPeriod: typeof body.holdingPeriod === "string" ? body.holdingPeriod : "N/A",
      riskUsd: Number.isFinite(Number(body.riskUsd)) ? Number(body.riskUsd) : 100,
      outcome: VALID_OUTCOMES.has(body.outcome) ? body.outcome : "OPEN",
      pnlPct: Number.isFinite(Number(body.pnlPct)) ? Number(body.pnlPct) : 0,
      notes: typeof body.notes === "string" ? body.notes : "",
    });

    res.status(201).json({ entry, stats: computeJournalStats() });
  });

  app.patch("/api/journal/:id", async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const body = req.body ?? {};
    const patch: { outcome?: JournalOutcome; pnlPct?: number; notes?: string } = {};
    if (body.outcome !== undefined) {
      if (!VALID_OUTCOMES.has(body.outcome)) {
        res.status(400).json({ detail: "Invalid outcome status" });
        return;
      }
      patch.outcome = body.outcome;
    }
    if (body.pnlPct !== undefined) {
      const n = Number(body.pnlPct);
      if (!Number.isFinite(n)) {
        res.status(400).json({ detail: "pnlPct must be a finite number" });
        return;
      }
      patch.pnlPct = n;
    }
    if (typeof body.notes === "string") {
      patch.notes = body.notes;
    }

    const updated = updateJournalEntry(id, patch);
    if (!updated) {
      res.status(404).json({ detail: "Journal entry not found" });
      return;
    }

    let memoryCreated = null;
    if (patch.outcome && patch.outcome !== "OPEN") {
      memoryCreated = await recordTradeOutcomeMemory(updated);
    }

    res.json({ entry: updated, stats: computeJournalStats(), memoryCreated });
  });

  app.delete("/api/journal/:id", (req: Request, res: Response) => {
    const ok = deleteJournalEntry(String(req.params.id));
    if (!ok) {
      res.status(404).json({ detail: "Journal entry not found" });
      return;
    }
    res.json({ deleted: true, stats: computeJournalStats() });
  });

  // --- Convex AI Long-Term Memory & Mistake Lessons ---
  app.get("/api/memories", (req: Request, res: Response) => {
    const symbol = typeof req.query.symbol === "string" ? req.query.symbol : undefined;
    const category =
      typeof req.query.category === "string" &&
      ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"].includes(req.query.category)
        ? (req.query.category as MemoryCategory)
        : undefined;
    res.json({
      memories: listMemories({ symbol, category }),
      status: getStorageStatus(),
    });
  });

  app.post("/api/memories", (req: Request, res: Response) => {
    const body = req.body ?? {};
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const lesson = typeof body.lesson === "string" ? body.lesson.trim() : "";
    if (!title || !lesson) {
      res.status(400).json({ detail: "Both title and lesson are required" });
      return;
    }
    const category = ["mistake_lesson", "winning_pattern", "user_preference", "market_insight"].includes(
      String(body.category)
    )
      ? (String(body.category) as MemoryCategory)
      : "user_preference";
    const created = addMemory({
      category,
      symbol: typeof body.symbol === "string" && body.symbol.trim() ? body.symbol.trim() : "GLOBAL",
      timeframe: typeof body.timeframe === "string" && body.timeframe.trim() ? body.timeframe.trim() : "ALL",
      title,
      lesson,
      mistakeTag: typeof body.mistakeTag === "string" ? body.mistakeTag.trim() : undefined,
      sourceType: "manual",
      importance: Number(body.importance) || 4,
    });
    res.status(201).json({ memory: created, status: getStorageStatus() });
  });

  app.post("/api/memories/distill", async (_req: Request, res: Response) => {
    try {
      const added = await distillMemoriesFromChatsAndJournal();
      res.json({
        added,
        memories: listMemories(),
        status: getStorageStatus(),
      });
    } catch (err) {
      const mapped = mapApiError(err);
      res.status(mapped.status).json({ detail: mapped.detail });
    }
  });

  app.delete("/api/memories/:id", (req: Request, res: Response) => {
    const ok = deleteMemory(String(req.params.id));
    if (!ok) {
      res.status(404).json({ detail: "Memory not found" });
      return;
    }
    res.json({ deleted: true, status: getStorageStatus() });
  });

  // --- Existing Vibe-Trading Core Routers ---
  app.use(systemRouter);
  app.use(runsRouter);
  app.use(sessionsRouter);
  app.use(alphaRouter);
  app.use(portfolioAndPaperRouter);
  app.use(optionsRouter);
  app.use(stubsRouter);

  // --- Vite Middleware (Dev) or Built SPA Static (Prod) ---
  if (process.env.NODE_ENV !== "production") {
    let viteMiddleware: ((req: Request, res: Response, next: NextFunction) => void) | null = null;
    const viteReadyPromise = import("vite")
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true },
          appType: "spa",
        })
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares;
      });

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      if (!viteMiddleware) {
        await viteReadyPromise;
      }
      if (viteMiddleware) {
        viteMiddleware(req, res, next);
      } else {
        next();
      }
    });
  } else {
    app.use(express.static(DIST_DIR));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(DIST_DIR, "index.html"));
    });
  }

  app.use((err: Error & { status?: number; statusCode?: number }, _req: Request, res: Response, _next: NextFunction) => {
    console.error("[Vibe-Trading] Unhandled error:", err);
    const status = err.status || err.statusCode || 500;
    res.status(status).json({ detail: err.message || "Internal server error" });
  });

  app.listen(PORT, HOST, () => {
    console.log(`Vibe-Trading Hybrid Server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
