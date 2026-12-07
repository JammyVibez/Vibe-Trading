import { mutationGeneric as mutation, queryGeneric as query } from "convex/server";
import { v } from "convex/values";

const outcomeValidator = v.union(
  v.literal("OPEN"),
  v.literal("WON"),
  v.literal("LOST"),
  v.literal("BREAKEVEN"),
  v.literal("EXPIRED"),
  v.literal("SAVED_BY_WAIT")
);

const memoryCategoryValidator = v.union(
  v.literal("mistake_lesson"),
  v.literal("winning_pattern"),
  v.literal("user_preference"),
  v.literal("market_insight")
);

export const listSessionsWithTurns = query({
  args: {},
  handler: async (ctx) => {
    const sessions = await ctx.db.query("agentSessions").collect();
    const turns = await ctx.db.query("chatTurns").collect();

    const turnsBySession = new Map<string, typeof turns>();
    for (const t of turns) {
      const arr = turnsBySession.get(t.sessionId) ?? [];
      arr.push(t);
      turnsBySession.set(t.sessionId, arr);
    }

    return sessions
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((s) => ({
        id: s.sessionId,
        title: s.title,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        turns: (turnsBySession.get(s.sessionId) ?? [])
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          .map((t) => ({
            id: t.turnId,
            role: t.role,
            content: t.content,
            createdAt: t.createdAt,
            hasImage: t.hasImage,
            brief: t.briefJson ? JSON.parse(t.briefJson) : undefined,
            quant: t.quantJson ? JSON.parse(t.quantJson) : undefined,
            htfQuant: t.htfQuantJson ? JSON.parse(t.htfQuantJson) : undefined,
            scanResults: t.scanResultsJson ? JSON.parse(t.scanResultsJson) : undefined,
            backtest: t.backtestJson ? JSON.parse(t.backtestJson) : undefined,
            sources: t.sourcesJson ? JSON.parse(t.sourcesJson) : undefined,
            toolsUsed: t.toolsUsed,
          })),
      }));
  },
});

export const createSession = mutation({
  args: {
    sessionId: v.string(),
    title: v.string(),
    createdAt: v.string(),
    updatedAt: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("agentSessions")
      .withIndex("by_session_id", (q) => q.eq("sessionId", args.sessionId))
      .first();
    if (!existing) {
      await ctx.db.insert("agentSessions", args);
    }
    return {
      id: args.sessionId,
      title: args.title,
      createdAt: args.createdAt,
      updatedAt: args.updatedAt,
      turns: [],
    };
  },
});

export const appendTurn = mutation({
  args: {
    sessionId: v.string(),
    maybeTitle: v.optional(v.string()),
    turnId: v.string(),
    role: v.union(v.literal("user"), v.literal("assistant")),
    content: v.string(),
    createdAt: v.string(),
    hasImage: v.optional(v.boolean()),
    briefJson: v.optional(v.string()),
    quantJson: v.optional(v.string()),
    htfQuantJson: v.optional(v.string()),
    scanResultsJson: v.optional(v.string()),
    backtestJson: v.optional(v.string()),
    sourcesJson: v.optional(v.string()),
    toolsUsed: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    let session = await ctx.db
      .query("agentSessions")
      .withIndex("by_session_id", (q) => q.eq("sessionId", args.sessionId))
      .first();

    if (!session) {
      await ctx.db.insert("agentSessions", {
        sessionId: args.sessionId,
        title: args.maybeTitle?.trim() || "New Chart Research",
        createdAt: args.createdAt,
        updatedAt: args.createdAt,
      });
      session = await ctx.db
        .query("agentSessions")
        .withIndex("by_session_id", (q) => q.eq("sessionId", args.sessionId))
        .first();
    } else {
      const existingTurns = await ctx.db
        .query("chatTurns")
        .withIndex("by_session_id", (q) => q.eq("sessionId", args.sessionId))
        .collect();
      const shouldRename =
        Boolean(args.maybeTitle) &&
        existingTurns.length === 0 &&
        (session.title === "Chart Analysis Workspace" ||
          session.title === "New Chart Research" ||
          session.title === "New Chat");

      await ctx.db.patch(session._id, {
        title: shouldRename && args.maybeTitle ? args.maybeTitle : session.title,
        updatedAt: args.createdAt,
      });
    }

    await ctx.db.insert("chatTurns", {
      turnId: args.turnId,
      sessionId: args.sessionId,
      role: args.role,
      content: args.content,
      createdAt: args.createdAt,
      hasImage: args.hasImage,
      briefJson: args.briefJson,
      quantJson: args.quantJson,
      htfQuantJson: args.htfQuantJson,
      scanResultsJson: args.scanResultsJson,
      backtestJson: args.backtestJson,
      sourcesJson: args.sourcesJson,
      toolsUsed: args.toolsUsed,
    });
    return true;
  },
});

export const listJournalEntries = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("journalEntries").collect();
    return rows
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => ({
        id: r.entryId,
        createdAt: r.createdAt,
        symbol: r.symbol,
        timeframe: r.timeframe,
        action: r.action,
        confidence: r.confidence,
        visualBias: r.visualBias,
        quantBias: r.quantBias,
        aligned: r.aligned,
        entryZone: r.entryZone,
        stopLoss: r.stopLoss,
        takeProfit: r.takeProfit,
        holdingPeriod: r.holdingPeriod,
        riskUsd: r.riskUsd,
        outcome: r.outcome,
        pnlPct: r.pnlPct,
        notes: r.notes,
      }));
  },
});

export const addJournalEntry = mutation({
  args: {
    entryId: v.string(),
    createdAt: v.string(),
    symbol: v.string(),
    timeframe: v.string(),
    action: v.union(v.literal("Buy"), v.literal("Sell"), v.literal("Wait")),
    confidence: v.union(v.literal("Low"), v.literal("Medium"), v.literal("High")),
    visualBias: v.string(),
    quantBias: v.string(),
    aligned: v.boolean(),
    entryZone: v.string(),
    stopLoss: v.string(),
    takeProfit: v.string(),
    holdingPeriod: v.string(),
    riskUsd: v.number(),
    outcome: outcomeValidator,
    pnlPct: v.number(),
    notes: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("journalEntries", args);
    return args.entryId;
  },
});

export const updateJournalEntry = mutation({
  args: {
    entryId: v.string(),
    outcome: v.optional(outcomeValidator),
    pnlPct: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("journalEntries")
      .withIndex("by_entry_id", (q) => q.eq("entryId", args.entryId))
      .first();
    if (!doc) return null;

    const patch: Record<string, unknown> = {};
    if (args.outcome !== undefined) patch.outcome = args.outcome;
    if (args.pnlPct !== undefined) patch.pnlPct = args.pnlPct;
    if (args.notes !== undefined) patch.notes = args.notes;
    await ctx.db.patch(doc._id, patch);

    return {
      id: doc.entryId,
      createdAt: doc.createdAt,
      symbol: doc.symbol,
      timeframe: doc.timeframe,
      action: doc.action,
      confidence: doc.confidence,
      visualBias: doc.visualBias,
      quantBias: doc.quantBias,
      aligned: doc.aligned,
      entryZone: doc.entryZone,
      stopLoss: doc.stopLoss,
      takeProfit: doc.takeProfit,
      holdingPeriod: doc.holdingPeriod,
      riskUsd: doc.riskUsd,
      outcome: args.outcome ?? doc.outcome,
      pnlPct: args.pnlPct ?? doc.pnlPct,
      notes: args.notes ?? doc.notes,
    };
  },
});

export const deleteJournalEntry = mutation({
  args: { entryId: v.string() },
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("journalEntries")
      .withIndex("by_entry_id", (q) => q.eq("entryId", args.entryId))
      .first();
    if (!doc) return false;
    await ctx.db.delete(doc._id);
    return true;
  },
});

export const listMemories = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("aiMemories").collect();
    return rows
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((m) => ({
        id: m.memoryId,
        createdAt: m.createdAt,
        category: m.category,
        symbol: m.symbol,
        timeframe: m.timeframe,
        title: m.title,
        lesson: m.lesson,
        mistakeTag: m.mistakeTag,
        sourceType: m.sourceType,
        sourceRefId: m.sourceRefId,
        importance: m.importance,
      }));
  },
});

export const addMemory = mutation({
  args: {
    memoryId: v.string(),
    createdAt: v.string(),
    category: memoryCategoryValidator,
    symbol: v.string(),
    timeframe: v.string(),
    title: v.string(),
    lesson: v.string(),
    mistakeTag: v.optional(v.string()),
    sourceType: v.union(
      v.literal("journal_review"),
      v.literal("chat_memory"),
      v.literal("manual")
    ),
    sourceRefId: v.optional(v.string()),
    importance: v.number(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("aiMemories", args);
    return args.memoryId;
  },
});

export const deleteMemory = mutation({
  args: { memoryId: v.string() },
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("aiMemories")
      .withIndex("by_memory_id", (q) => q.eq("memoryId", args.memoryId))
      .first();
    if (!doc) return false;
    await ctx.db.delete(doc._id);
    return true;
  },
});
