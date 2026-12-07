import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  agentSessions: defineTable({
    sessionId: v.string(),
    title: v.string(),
    createdAt: v.string(),
    updatedAt: v.string(),
  })
    .index("by_session_id", ["sessionId"])
    .index("by_updated_at", ["updatedAt"]),

  chatTurns: defineTable({
    turnId: v.string(),
    sessionId: v.string(),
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
  })
    .index("by_session_id", ["sessionId"])
    .index("by_created_at", ["createdAt"]),

  journalEntries: defineTable({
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
    outcome: v.union(
      v.literal("OPEN"),
      v.literal("WON"),
      v.literal("LOST"),
      v.literal("BREAKEVEN"),
      v.literal("EXPIRED"),
      v.literal("SAVED_BY_WAIT")
    ),
    pnlPct: v.number(),
    notes: v.string(),
  })
    .index("by_entry_id", ["entryId"])
    .index("by_symbol", ["symbol"])
    .index("by_outcome", ["outcome"])
    .index("by_created_at", ["createdAt"]),

  aiMemories: defineTable({
    memoryId: v.string(),
    createdAt: v.string(),
    category: v.union(
      v.literal("mistake_lesson"),
      v.literal("winning_pattern"),
      v.literal("user_preference"),
      v.literal("market_insight")
    ),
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
  })
    .index("by_memory_id", ["memoryId"])
    .index("by_symbol", ["symbol"])
    .index("by_category", ["category"])
    .index("by_created_at", ["createdAt"]),
});
