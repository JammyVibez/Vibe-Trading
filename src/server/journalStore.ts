import crypto from "node:crypto";
import fs from "node:fs";
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";

export type JournalOutcome = "OPEN" | "WON" | "LOST" | "BREAKEVEN" | "EXPIRED" | "SAVED_BY_WAIT";
export type MemoryCategory =
  | "mistake_lesson"
  | "winning_pattern"
  | "user_preference"
  | "market_insight";
export type MemorySourceType = "journal_review" | "chat_memory" | "manual";

export interface JournalEntry {
  id: string;
  createdAt: string;
  symbol: string;
  timeframe: string;
  action: "Buy" | "Sell" | "Wait";
  confidence: "Low" | "Medium" | "High";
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

export interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  hasImage?: boolean;
  brief?: any;
  quant?: any;
  htfQuant?: any;
  scanResults?: any;
  backtest?: any;
  sources?: Array<{ title: string; uri: string }>;
  toolsUsed?: string[];
}

export interface AgentSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  turns: ChatTurn[];
}

export interface TradingMemory {
  id: string;
  createdAt: string;
  category: MemoryCategory;
  symbol: string;
  timeframe: string;
  title: string;
  lesson: string;
  mistakeTag?: string;
  sourceType: MemorySourceType;
  sourceRefId?: string;
  importance: number;
}

const STATE_FILE = "/tmp/vibe_trading_hybrid_state.json";

const journalEntries: JournalEntry[] = [];
const sessions = new Map<string, AgentSession>();
const memories: TradingMemory[] = [];

const CONVEX_URL = (process.env.CONVEX_URL || process.env.VITE_CONVEX_URL || "").trim();
let convexClient: ConvexHttpClient | null = CONVEX_URL ? new ConvexHttpClient(CONVEX_URL) : null;
let convexSynced = false;
let lastConvexError: string | null = null;

function loadLocalState(): void {
  try {
    if (!fs.existsSync(STATE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(STATE_FILE, "utf-8"));
    if (Array.isArray(raw.journalEntries)) {
      journalEntries.push(...raw.journalEntries);
    }
    if (Array.isArray(raw.sessions)) {
      for (const s of raw.sessions) {
        if (s?.id) sessions.set(s.id, s);
      }
    }
    if (Array.isArray(raw.memories)) {
      memories.push(...raw.memories);
    }
  } catch {
    // ignore corrupt temp cache
  }
}

function saveLocalState(): void {
  try {
    fs.writeFileSync(
      STATE_FILE,
      JSON.stringify({
        journalEntries,
        sessions: Array.from(sessions.values()),
        memories,
      }),
      "utf-8"
    );
  } catch {
    // non-fatal
  }
}

loadLocalState();

if (sessions.size === 0) {
  const id = "sess_hybrid_default";
  const now = new Date().toISOString();
  sessions.set(id, {
    id,
    title: "Chart Analysis Workspace",
    createdAt: now,
    updatedAt: now,
    turns: [],
  });
}

function fireConvexWrite(op: () => Promise<unknown>): void {
  if (!convexClient) return;
  void op()
    .then(() => {
      convexSynced = true;
      lastConvexError = null;
    })
    .catch((err) => {
      lastConvexError = err instanceof Error ? err.message : String(err);
      console.warn("[Convex] Background sync warning:", lastConvexError);
    });
}

export async function initMemoryStore(): Promise<void> {
  if (!convexClient) {
    const url = (process.env.CONVEX_URL || process.env.VITE_CONVEX_URL || "").trim();
    if (url) convexClient = new ConvexHttpClient(url);
  }
  if (!convexClient) return;

  try {
    const [remoteSessions, remoteJournal, remoteMemories] = await Promise.all([
      convexClient.query(anyApi.tradingMemory.listSessionsWithTurns, {}) as Promise<AgentSession[]>,
      convexClient.query(anyApi.tradingMemory.listJournalEntries, {}) as Promise<JournalEntry[]>,
      convexClient.query(anyApi.tradingMemory.listMemories, {}) as Promise<TradingMemory[]>,
    ]);

    if (Array.isArray(remoteSessions) && remoteSessions.length > 0) {
      sessions.clear();
      for (const s of remoteSessions) {
        sessions.set(s.id, s);
      }
    } else {
      // Seed existing default/local sessions into Convex on first connect
      for (const s of sessions.values()) {
        await convexClient.mutation(anyApi.tradingMemory.createSession, {
          sessionId: s.id,
          title: s.title,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
        });
      }
    }

    if (Array.isArray(remoteJournal) && remoteJournal.length > 0) {
      journalEntries.splice(0, journalEntries.length, ...remoteJournal);
    }
    if (Array.isArray(remoteMemories) && remoteMemories.length > 0) {
      memories.splice(0, memories.length, ...remoteMemories);
    }

    convexSynced = true;
    lastConvexError = null;
    saveLocalState();
    console.log(
      `[Convex] Synced ${sessions.size} sessions, ${journalEntries.length} journal entries, ${memories.length} AI memories`
    );
  } catch (err) {
    lastConvexError = err instanceof Error ? err.message : String(err);
    console.warn("[Convex] Falling back to local store:", lastConvexError);
  }
}

export function getStorageStatus() {
  const configured = Boolean(CONVEX_URL || process.env.CONVEX_URL || process.env.VITE_CONVEX_URL);
  return {
    backend: configured && convexSynced ? "convex" : "local-persistent-cache",
    convexUrlConfigured: configured,
    convexSynced,
    lastConvexError,
    sessionCount: sessions.size,
    journalCount: journalEntries.length,
    memoryCount: memories.length,
  };
}

export function listAgentSessions() {
  return Array.from(sessions.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getAgentSession(id: string): AgentSession | undefined {
  return sessions.get(id);
}

export function createAgentSession(title?: string): AgentSession {
  const id = `sess_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
  const now = new Date().toISOString();
  const s: AgentSession = {
    id,
    title: title?.trim() || "New Chart Research",
    createdAt: now,
    updatedAt: now,
    turns: [],
  };
  sessions.set(id, s);
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation(anyApi.tradingMemory.createSession, {
      sessionId: s.id,
      title: s.title,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    })
  );

  return s;
}

export function appendSessionTurn(sessionId: string, turn: ChatTurn, maybeTitle?: string): AgentSession {
  let s = sessions.get(sessionId);
  if (!s) {
    s = createAgentSession(maybeTitle);
  }
  if (
    maybeTitle &&
    s.turns.length === 0 &&
    (s.title === "Chart Analysis Workspace" || s.title === "New Chart Research" || s.title === "New Chat")
  ) {
    s.title = maybeTitle;
  }
  s.turns.push(turn);
  s.updatedAt = new Date().toISOString();
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation(anyApi.tradingMemory.appendTurn, {
      sessionId: s!.id,
      maybeTitle,
      turnId: turn.id,
      role: turn.role,
      content: turn.content,
      createdAt: turn.createdAt,
      hasImage: turn.hasImage,
      briefJson: turn.brief ? JSON.stringify(turn.brief) : undefined,
      quantJson: turn.quant ? JSON.stringify(turn.quant) : undefined,
      htfQuantJson: turn.htfQuant ? JSON.stringify(turn.htfQuant) : undefined,
      scanResultsJson: turn.scanResults ? JSON.stringify(turn.scanResults) : undefined,
      backtestJson: turn.backtest ? JSON.stringify(turn.backtest) : undefined,
      sourcesJson: turn.sources ? JSON.stringify(turn.sources) : undefined,
      toolsUsed: turn.toolsUsed,
    })
  );

  return s;
}

export function listJournalEntries(): JournalEntry[] {
  return journalEntries.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function addJournalEntry(input: Omit<JournalEntry, "id" | "createdAt">): JournalEntry {
  const entry: JournalEntry = {
    ...input,
    id: `jrn_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    createdAt: new Date().toISOString(),
  };
  journalEntries.unshift(entry);
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation(anyApi.tradingMemory.addJournalEntry, {
      entryId: entry.id,
      createdAt: entry.createdAt,
      symbol: entry.symbol,
      timeframe: entry.timeframe,
      action: entry.action,
      confidence: entry.confidence,
      visualBias: entry.visualBias,
      quantBias: entry.quantBias,
      aligned: entry.aligned,
      entryZone: entry.entryZone,
      stopLoss: entry.stopLoss,
      takeProfit: entry.takeProfit,
      holdingPeriod: entry.holdingPeriod,
      riskUsd: entry.riskUsd,
      outcome: entry.outcome,
      pnlPct: entry.pnlPct,
      notes: entry.notes,
    })
  );

  return entry;
}

export function updateJournalEntry(
  id: string,
  patch: Partial<Pick<JournalEntry, "outcome" | "pnlPct" | "notes">>
): JournalEntry | null {
  const item = journalEntries.find((e) => e.id === id);
  if (!item) return null;
  if (patch.outcome) item.outcome = patch.outcome;
  if (typeof patch.pnlPct === "number" && Number.isFinite(patch.pnlPct)) item.pnlPct = patch.pnlPct;
  if (typeof patch.notes === "string") item.notes = patch.notes;
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation(anyApi.tradingMemory.updateJournalEntry, {
      entryId: id,
      outcome: patch.outcome,
      pnlPct: patch.pnlPct,
      notes: patch.notes,
    })
  );

  return item;
}

export function deleteJournalEntry(id: string): boolean {
  const idx = journalEntries.findIndex((e) => e.id === id);
  if (idx < 0) return false;
  journalEntries.splice(idx, 1);
  saveLocalState();

  fireConvexWrite(() => convexClient!.mutation(anyApi.tradingMemory.deleteJournalEntry, { entryId: id }));
  return true;
}

export function computeJournalStats() {
  const closedTrades = journalEntries.filter(
    (e) =>
      e.action !== "Wait" &&
      (e.outcome === "WON" || e.outcome === "LOST" || e.outcome === "BREAKEVEN" || e.outcome === "EXPIRED")
  );
  const wins = closedTrades.filter((e) => e.outcome === "WON");
  const losses = closedTrades.filter((e) => e.outcome === "LOST");
  const winRate = closedTrades.length > 0 ? wins.length / closedTrades.length : 0;
  const avgWin = wins.length > 0 ? wins.reduce((s, e) => s + Math.abs(e.pnlPct), 0) / wins.length : 0;
  const avgLoss = losses.length > 0 ? losses.reduce((s, e) => s + Math.abs(e.pnlPct), 0) / losses.length : 0;
  const expectancy = winRate * avgWin - (1 - winRate) * avgLoss;
  const alignedClosed = closedTrades.filter((e) => e.aligned);
  const alignedWinRate =
    alignedClosed.length > 0
      ? alignedClosed.filter((e) => e.outcome === "WON").length / alignedClosed.length
      : 0;
  const savedByWait = journalEntries.filter((e) => e.outcome === "SAVED_BY_WAIT").length;
  const totalWaits = journalEntries.filter((e) => e.action === "Wait").length;

  return {
    totalLogged: journalEntries.length,
    openTrades: journalEntries.filter((e) => e.outcome === "OPEN" && e.action !== "Wait").length,
    closedTrades: closedTrades.length,
    winRate: Number((winRate * 100).toFixed(1)),
    expectancyPct: Number(expectancy.toFixed(2)),
    alignedWinRate: Number((alignedWinRate * 100).toFixed(1)),
    totalWaits,
    savedByWait,
  };
}

// --- Persistent AI Memory & Self-Learning Store ---

export function listMemories(filter?: { symbol?: string; category?: MemoryCategory }): TradingMemory[] {
  const symNorm = filter?.symbol?.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return memories
    .filter((m) => {
      if (filter?.category && m.category !== filter.category) return false;
      if (symNorm) {
        const memSym = m.symbol.toUpperCase().replace(/[^A-Z0-9]/g, "");
        return memSym === symNorm || memSym === "GLOBAL";
      }
      return true;
    })
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function addMemory(input: Omit<TradingMemory, "id" | "createdAt">): TradingMemory {
  const normalizedSymbol = (input.symbol || "GLOBAL").trim().toUpperCase() || "GLOBAL";
  // Prevent exact duplicate memory titles/lessons on the same sourceRefId
  if (input.sourceRefId) {
    const existingIdx = memories.findIndex(
      (m) => m.sourceRefId === input.sourceRefId && m.category === input.category
    );
    if (existingIdx >= 0) {
      memories.splice(existingIdx, 1);
    }
  }

  const mem: TradingMemory = {
    ...input,
    symbol: normalizedSymbol,
    timeframe: (input.timeframe || "ALL").trim().toUpperCase(),
    importance: Math.min(5, Math.max(1, Math.round(input.importance || 3))),
    id: `mem_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    createdAt: new Date().toISOString(),
  };
  memories.unshift(mem);
  saveLocalState();

  fireConvexWrite(() =>
    convexClient!.mutation(anyApi.tradingMemory.addMemory, {
      memoryId: mem.id,
      createdAt: mem.createdAt,
      category: mem.category,
      symbol: mem.symbol,
      timeframe: mem.timeframe,
      title: mem.title,
      lesson: mem.lesson,
      mistakeTag: mem.mistakeTag,
      sourceType: mem.sourceType,
      sourceRefId: mem.sourceRefId,
      importance: mem.importance,
    })
  );

  return mem;
}

export function deleteMemory(id: string): boolean {
  const idx = memories.findIndex((m) => m.id === id);
  if (idx < 0) return false;
  memories.splice(idx, 1);
  saveLocalState();

  fireConvexWrite(() => convexClient!.mutation(anyApi.tradingMemory.deleteMemory, { memoryId: id }));
  return true;
}

export function buildCrossSessionLearningContext(params?: {
  focusSymbol?: string;
  excludeSessionId?: string;
}): string {
  const focusNorm = (params?.focusSymbol || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

  // 1. Prioritize relevant & high-importance memories
  const rankedMemories = memories
    .slice()
    .sort((a, b) => {
      const aMatch = focusNorm && a.symbol.replace(/[^A-Z0-9]/g, "") === focusNorm ? 2 : 0;
      const bMatch = focusNorm && b.symbol.replace(/[^A-Z0-9]/g, "") === focusNorm ? 2 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      if (a.importance !== b.importance) return b.importance - a.importance;
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, 10);

  // 2. Pull recent losing & closed journal trades (especially mistakes!)
  const closedTrades = journalEntries
    .filter((e) => e.outcome !== "OPEN")
    .slice(0, 8);

  // 3. Pull highlights from PREVIOUS chat sessions so AI remembers across chats
  const pastChatSnippets: string[] = [];
  const sortedSessions = listAgentSessions().filter((s) => s.id !== params?.excludeSessionId);
  for (const s of sortedSessions.slice(0, 5)) {
    const recentTurns = s.turns.slice(-4);
    if (recentTurns.length === 0) continue;
    const turnSummary = recentTurns
      .map((t) => {
        const prefix = t.role === "user" ? "User" : "AI";
        const briefTag = t.brief
          ? ` [${t.brief.symbolAndTimeframe}: ${t.brief.suggestedAction}, ${t.brief.confidence}]`
          : "";
        return `  - ${prefix}${briefTag}: ${t.content.replace(/\s+/g, " ").slice(0, 180)}`;
      })
      .join("\n");
    pastChatSnippets.push(`Session "${s.title}" (${s.updatedAt.slice(0, 10)}):\n${turnSummary}`);
  }

  if (rankedMemories.length === 0 && closedTrades.length === 0 && pastChatSnippets.length === 0) {
    return "No prior memories, closed trades, or previous chat sessions recorded yet.";
  }

  const sections: string[] = [];

  if (rankedMemories.length > 0) {
    sections.push(
      `LEARNED AI MEMORIES & MISTAKE RULES (${rankedMemories.length}):\n` +
        rankedMemories
          .map(
            (m) =>
              `- [${m.category.toUpperCase()} | ${m.symbol} ${m.timeframe} | Priority ${m.importance}/5] ${m.title}: ${m.lesson}${m.mistakeTag ? ` (Tag: ${m.mistakeTag})` : ""}`
          )
          .join("\n")
    );
  }

  if (closedTrades.length > 0) {
    sections.push(
      `RECENT PAPER JOURNAL OUTCOMES (${closedTrades.length}):\n` +
        closedTrades
          .map(
            (e) =>
              `- ${e.createdAt.slice(0, 10)} ${e.symbol} ${e.timeframe} ${e.action} -> ${e.outcome} (${e.pnlPct >= 0 ? "+" : ""}${e.pnlPct}%), Visual=${e.visualBias}, Quant=${e.quantBias}, Aligned=${e.aligned}${e.notes ? ` | Note: ${e.notes}` : ""}`
          )
          .join("\n")
    );
  }

  if (pastChatSnippets.length > 0) {
    sections.push(`RECENT CROSS-SESSION CHATS:\n${pastChatSnippets.join("\n")}`);
  }

  return sections.join("\n\n");
}
