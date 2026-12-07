import crypto from "node:crypto";
import { Router, Request, Response } from "express";
import { alphaBenchJobs, alphaCompareJobs, alphasCatalog } from "../store.js";

export const alphaRouter = Router();

const VALID_ZOOS = new Set(["alpha101", "gtja191", "qlib158", "academic", "fundamental"]);
const VALID_THEMES = new Set([
  "momentum",
  "reversal",
  "volume",
  "volatility",
  "quality",
  "value",
  "liquidity",
  "microstructure",
  "sentiment",
  "growth",
  "leverage",
]);
const VALID_UNIVERSES = new Set([
  "equity_us",
  "equity_cn",
  "equity_hk",
  "equity_in",
  "equity_kr",
  "crypto",
  "futures",
]);

const BENCH_UNIVERSES: Record<string, { label: string; metadata_tag: string; single_asset: boolean }> = {
  csi300: { label: "CSI 300", metadata_tag: "equity_cn", single_asset: false },
  sp500: { label: "S&P 500", metadata_tag: "equity_us", single_asset: false },
  nifty100: { label: "NIFTY 100", metadata_tag: "equity_in", single_asset: false },
  "btc-usdt": { label: "BTC-USDT", metadata_tag: "crypto", single_asset: true },
};

alphaRouter.get("/alpha/readiness", (_req: Request, res: Response) => {
  const universes: Record<string, any> = {};
  for (const [key, spec] of Object.entries(BENCH_UNIVERSES)) {
    universes[key] = {
      ready: !spec.single_asset,
      reason: spec.single_asset ? "single_asset" : "in_memory_ready",
      label: spec.label,
      metadata_tag: spec.metadata_tag,
    };
  }
  const zoo_counts: Record<string, number> = {};
  for (const z of Array.from(VALID_ZOOS).sort()) {
    zoo_counts[z] = alphasCatalog.filter((a) => a.zoo === z).length;
  }
  res.json({ universes, zoo_counts });
});

alphaRouter.get("/alpha/list", (req: Request, res: Response) => {
  const zoo = req.query.zoo ? String(req.query.zoo) : undefined;
  const theme = req.query.theme ? String(req.query.theme) : undefined;
  let universe = req.query.universe ? String(req.query.universe) : undefined;
  const limitRaw = Number(req.query.limit ?? 100);
  const limit = Math.min(Math.max(1, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 100), 1000);

  if (zoo && !VALID_ZOOS.has(zoo)) {
    res.status(400).json({ detail: `unknown zoo '${zoo}'` });
    return;
  }
  if (theme && !VALID_THEMES.has(theme)) {
    res.status(400).json({ detail: `unknown theme '${theme}'` });
    return;
  }
  if (universe && BENCH_UNIVERSES[universe]) {
    universe = BENCH_UNIVERSES[universe].metadata_tag;
  }
  if (universe && !VALID_UNIVERSES.has(universe)) {
    res.status(400).json({ detail: `unknown universe '${universe}'` });
    return;
  }

  const filtered = alphasCatalog.filter((a) => {
    if (zoo && a.zoo !== zoo) return false;
    if (theme && !a.theme.includes(theme)) return false;
    if (universe && !a.universe.includes(universe)) return false;
    return true;
  });

  const sliced = filtered.slice(0, limit).map((a) => ({
    id: a.id,
    zoo: a.zoo,
    theme: a.theme,
    universe: a.universe,
    nickname: a.nickname,
    decay_horizon: a.decay_horizon,
    min_warmup_bars: a.min_warmup_bars,
    requires_sector: a.requires_sector,
  }));

  res.json({
    status: "ok",
    alphas: sliced,
    total: filtered.length,
    returned: sliced.length,
    truncated: filtered.length > sliced.length,
  });
});

alphaRouter.get("/alpha/bench/:job_id", (req: Request, res: Response) => {
  const job = alphaBenchJobs.get(String(req.params.job_id));
  if (!job) {
    res.status(404).json({ detail: "Job expired or not found" });
    return;
  }
  res.json(job);
});

alphaRouter.get("/alpha/compare/:job_id", (req: Request, res: Response) => {
  const job = alphaCompareJobs.get(String(req.params.job_id));
  if (!job) {
    res.status(404).json({ detail: "Job expired or not found" });
    return;
  }
  res.json(job);
});

alphaRouter.get("/alpha/:alpha_id", (req: Request, res: Response) => {
  const alphaId = String(req.params.alpha_id);
  const alpha = alphasCatalog.find((a) => a.id === alphaId);
  if (!alpha) {
    res.status(404).json({ detail: { status: "error", error: "alpha_id not found" } });
    return;
  }
  res.json({
    status: "ok",
    alpha: {
      id: alpha.id,
      zoo: alpha.zoo,
      module_path: `src.factors.zoo.${alpha.zoo}.${alpha.id}`,
      meta: {
        id: alpha.id,
        nickname: alpha.nickname,
        theme: alpha.theme,
        formula_latex: alpha.formula_latex,
        columns_required: alpha.columns_required,
        universe: alpha.universe,
        decay_horizon: alpha.decay_horizon,
        min_warmup_bars: alpha.min_warmup_bars,
        requires_sector: alpha.requires_sector,
      },
    },
    source_code: alpha.source_code,
  });
});

alphaRouter.post("/alpha/bench", (req: Request, res: Response) => {
  const { zoo, universe, period, top = 20, alpha_id } = req.body || {};
  if (!zoo || !VALID_ZOOS.has(zoo)) {
    res.status(400).json({ detail: "unknown or missing zoo" });
    return;
  }
  const uniSpec = BENCH_UNIVERSES[String(universe || "")];
  if (!uniSpec) {
    res.status(400).json({ detail: "unknown universe" });
    return;
  }
  if (uniSpec.single_asset) {
    res.status(400).json({
      detail: `${uniSpec.label} is single-asset; cross-sectional IC needs at least two instruments.`,
    });
    return;
  }

  const matching = alphasCatalog.filter((a) => a.zoo === zoo && (!alpha_id || a.id === alpha_id));
  const jobId = crypto.randomUUID().replace(/-/g, "");
  const scored = matching.map((a, idx) => ({
    alpha_id: a.id,
    nickname: a.nickname,
    ic_mean: Number((0.042 - idx * 0.008).toFixed(4)),
    ir: Number((0.68 - idx * 0.11).toFixed(3)),
    ic_positive_ratio: Number((0.62 - idx * 0.03).toFixed(3)),
  }));

  alphaBenchJobs.set(jobId, {
    job_id: jobId,
    status: "done",
    zoo,
    universe,
    period: period || "2024-01-01:2026-11-28",
    top,
    created_at: new Date().toISOString(),
    progress: { stage: "done", n_done: matching.length, n_total: matching.length, current_alpha_id: null },
    result: {
      alive: scored.length,
      reversed: 0,
      dead: 0,
      skipped: 0,
      n_alphas_tested: scored.length,
      top5_by_ir: scored.slice(0, 5),
      meta: { universe, data_source: "in-memory-benchmark" },
    },
    error: null,
  });

  res.status(202).json({ status: "ok", job_id: jobId });
});

alphaRouter.post("/alpha/compare", (req: Request, res: Response) => {
  const { alpha_ids, universe, period, sort = "ir" } = req.body || {};
  if (!Array.isArray(alpha_ids) || alpha_ids.length < 2) {
    res.status(400).json({ detail: "need at least 2 distinct alpha_ids to compare" });
    return;
  }
  const uniSpec = BENCH_UNIVERSES[String(universe || "")];
  if (!uniSpec || uniSpec.single_asset) {
    res.status(400).json({ detail: "invalid or single-asset universe" });
    return;
  }

  const jobId = crypto.randomUUID().replace(/-/g, "");
  const ranking = alpha_ids.map((aid: string, idx: number) => ({
    alpha_id: aid,
    ic_mean: Number((0.045 - idx * 0.009).toFixed(4)),
    ir: Number((0.72 - idx * 0.12).toFixed(3)),
    ic_positive_ratio: Number((0.61 - idx * 0.04).toFixed(3)),
    ic_count: 250,
  }));

  alphaCompareJobs.set(jobId, {
    job_id: jobId,
    status: "done",
    alpha_ids,
    universe,
    period: period || "2024-01-01:2026-11-28",
    sort,
    created_at: new Date().toISOString(),
    progress: { stage: "done", n_done: alpha_ids.length, n_total: alpha_ids.length, current_alpha_id: null },
    result: {
      ranking,
      skipped: [],
    },
    error: null,
  });

  res.status(202).json({ status: "ok", job_id: jobId });
});

alphaRouter.get("/alpha/bench/:job_id/stream", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});

alphaRouter.get("/alpha/compare/:job_id/stream", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});
