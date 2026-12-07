import React, { useState } from "react";
import { Brain, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { fetchJsonWithWarmup } from "../apiClient";
import { MemoryCategory, MemoryStorageStatus, TradingMemory } from "../types";

interface MemoryViewProps {
  memories: TradingMemory[];
  storageStatus: MemoryStorageStatus | null;
  onRefresh: () => Promise<void>;
}

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  mistake_lesson: "Mistake Guardrail",
  winning_pattern: "Winning Pattern",
  user_preference: "Trading Rule / Preference",
  market_insight: "Market Insight",
};

function categoryColor(cat: MemoryCategory): string {
  if (cat === "mistake_lesson") return "text-rose-600 dark:text-rose-400";
  if (cat === "winning_pattern") return "text-emerald-600 dark:text-emerald-400";
  if (cat === "user_preference") return "text-sky-600 dark:text-sky-400";
  return "text-amber-600 dark:text-amber-400";
}

export const MemoryView: React.FC<MemoryViewProps> = ({
  memories,
  storageStatus,
  onRefresh,
}) => {
  const [filter, setFilter] = useState<"ALL" | MemoryCategory>("ALL");
  const [showForm, setShowForm] = useState(false);
  const [distilling, setDistilling] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [category, setCategory] = useState<MemoryCategory>("user_preference");
  const [symbol, setSymbol] = useState("GLOBAL");
  const [timeframe, setTimeframe] = useState("ALL");
  const [title, setTitle] = useState("");
  const [lesson, setLesson] = useState("");
  const [importance, setImportance] = useState(4);

  const filtered = memories.filter((m) => filter === "ALL" || m.category === filter);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !lesson.trim()) return;
    setErrorMsg(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          symbol: symbol.trim() || "GLOBAL",
          timeframe: timeframe.trim() || "ALL",
          title: title.trim(),
          lesson: lesson.trim(),
          importance,
        }),
      });
      if (!ok) throw new Error(data.detail || "Failed to save memory");
      setTitle("");
      setLesson("");
      setShowForm(false);
      setStatusMsg("Saved memory rule. The AI will check this across future chats and chart reviews.");
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDistill = async () => {
    if (distilling) return;
    setDistilling(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const { ok, data } = await fetchJsonWithWarmup("/api/memories/distill", {
        method: "POST",
      });
      if (!ok) throw new Error(data.detail || "Memory extraction failed");
      const count = Array.isArray(data.added) ? data.added.length : 0;
      setStatusMsg(
        count > 0
          ? `Extracted ${count} new trading lesson${count > 1 ? "s" : ""} from your chats & journal.`
          : "No brand-new lessons to extract yet — log a few closed trades or chat setups first."
      );
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setDistilling(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await fetchJsonWithWarmup(`/api/memories/${id}`, { method: "DELETE" });
      await onRefresh();
    } catch {
      // ignore
    }
  };

  const mistakeCount = memories.filter((m) => m.category === "mistake_lesson").length;
  const winningCount = memories.filter((m) => m.category === "winning_pattern").length;
  const ruleCount = memories.filter((m) => m.category === "user_preference").length;

  return (
    <div className="space-y-6">
      {/* Header & Summary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Stored AI Memories</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {memories.length}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
            {storageStatus?.backend === "convex" ? "Convex Cloud Synced" : "Convex Schema (Local Cache)"}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Mistake Guardrails</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-1">
            {mistakeCount}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Checked before Buy/Sell</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Winning Patterns</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {winningCount}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Repeatable habits</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Personal Rules & Chats</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400 mt-1">
            {ruleCount}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            {storageStatus?.sessionCount ?? 0} chat threads indexed
          </div>
        </div>
      </div>

      {/* Actions & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(["ALL", "mistake_lesson", "winning_pattern", "user_preference", "market_insight"] as const).map(
            (tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                  filter === tab
                    ? "bg-slate-900 text-white border-slate-900 dark:bg-sky-500 dark:text-slate-950 dark:border-sky-500"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111722] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                {tab === "ALL" ? "All Memories" : CATEGORY_LABELS[tab]}
              </button>
            )
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDistill}
            disabled={distilling}
            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111722] text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
          >
            {distilling ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-sky-500" />}
            {distilling ? "Learning from History..." : "Learn from Chats & Journal"}
          </button>

          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {showForm ? "Cancel" : "Teach AI a Rule"}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="px-4 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div className="px-4 py-2.5 rounded-xl border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] p-4 grid grid-cols-1 md:grid-cols-6 gap-3"
        >
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as MemoryCategory)}
            className="min-h-[44px] md:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-sm"
          >
            <option value="user_preference">Trading Rule / Preference</option>
            <option value="mistake_lesson">Mistake Guardrail</option>
            <option value="winning_pattern">Winning Pattern</option>
            <option value="market_insight">Market Insight</option>
          </select>
          <input
            type="text"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder="Symbol (GLOBAL or BTCUSDT)"
            className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm font-mono"
          />
          <input
            type="text"
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            placeholder="Timeframe (ALL, 4h)"
            className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm font-mono"
          />
          <select
            value={importance}
            onChange={(e) => setImportance(Number(e.target.value))}
            aria-label="Priority"
            className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-sm"
          >
            <option value={5}>Priority 5 (Critical)</option>
            <option value={4}>Priority 4 (High)</option>
            <option value={3}>Priority 3 (Normal)</option>
          </select>
          <button
            type="submit"
            className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
          >
            Save Memory
          </button>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Short title (e.g. Never buy below Daily 200 SMA or always show Bybit 1x)"
            className="min-h-[44px] md:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm"
          />
          <input
            type="text"
            value={lesson}
            onChange={(e) => setLesson(e.target.value)}
            placeholder="Exact instruction or mistake lesson the AI should remember..."
            className="min-h-[44px] md:col-span-4 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-base sm:text-sm"
          />
        </form>
      )}

      {/* Memory List */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111722] divide-y divide-slate-200 dark:divide-slate-800">
        {filtered.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Brain className="w-7 h-7 mx-auto text-slate-400" />
            <div className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No AI memories stored yet
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Memories are automatically created whenever you mark a trade as WON, LOST, or SAVED_BY_WAIT in the Paper Journal, tell the AI to remember something in chat, or click <strong>Learn from Chats &amp; Journal</strong>.
            </p>
          </div>
        ) : (
          filtered.map((mem) => (
            <div key={mem.id} className="p-4 flex items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                  <span className={`font-semibold uppercase tracking-wide ${categoryColor(mem.category)}`}>
                    {CATEGORY_LABELS[mem.category]}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {mem.symbol} {mem.timeframe}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono text-slate-500 dark:text-slate-400">
                    Priority {mem.importance}/5 · {mem.createdAt.slice(0, 10)}
                  </span>
                  {mem.mistakeTag && (
                    <>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono text-rose-600 dark:text-rose-400">#{mem.mistakeTag}</span>
                    </>
                  )}
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{mem.title}</div>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{mem.lesson}</p>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(mem.id)}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                aria-label="Delete memory"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
