import { Router, Request, Response } from "express";
import { runsStore } from "../store.js";

export const runsRouter = Router();

runsRouter.get("/runs", (req: Request, res: Response) => {
  const limitRaw = Number(req.query.limit ?? 20);
  const limit = Math.min(Math.max(1, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 20), 100);

  const list = Array.from(runsStore.values())
    .sort((a, b) => b.run_id.localeCompare(a.run_id))
    .slice(0, limit)
    .map((r) => ({
      run_id: r.run_id,
      status: r.status,
      created_at: r.created_at,
      prompt: r.prompt,
      total_return: r.metrics.total_return,
      sharpe: r.metrics.sharpe,
      codes: r.codes,
      start_date: r.start_date,
      end_date: r.end_date,
    }));

  res.json(list);
});

runsRouter.get("/runs/:run_id/preview", (req: Request, res: Response) => {
  const run = runsStore.get(String(req.params.run_id));
  if (!run) {
    res.status(404).json({ detail: `Run ${req.params.run_id} not found` });
    return;
  }
  res.json({
    run_id: run.run_id,
    status: run.status,
    metrics: run.metrics,
    equity_curve: run.equity_curve,
    report_worthy: run.metrics.trade_count >= 5,
  });
});

runsRouter.get("/runs/:run_id/code", (req: Request, res: Response) => {
  const run = runsStore.get(String(req.params.run_id));
  if (!run) {
    res.status(404).json({ detail: `Code directory for run ${req.params.run_id} not found` });
    return;
  }
  res.json(run.code);
});

runsRouter.get("/runs/:run_id/pine", (req: Request, res: Response) => {
  const run = runsStore.get(String(req.params.run_id));
  if (!run) {
    res.status(404).json({ detail: `Run ${req.params.run_id} not found` });
    return;
  }
  if (!run.pine) {
    res.json({ exists: false, content: null });
    return;
  }
  res.json({ exists: true, content: run.pine });
});

runsRouter.get("/runs/:run_id/factor", (req: Request, res: Response) => {
  const run = runsStore.get(String(req.params.run_id));
  if (!run) {
    res.status(404).json({ detail: `Run ${req.params.run_id} not found` });
    return;
  }
  if (run.factors.length === 0) {
    res.json({ exists: false, factors: [], ic_correlation: null });
    return;
  }
  res.json({
    exists: true,
    factors: run.factors,
    ic_correlation: null,
  });
});

runsRouter.get("/runs/:run_id/positions/sectors", (req: Request, res: Response) => {
  const run = runsStore.get(String(req.params.run_id));
  if (!run) {
    res.status(404).json({ detail: `Run ${req.params.run_id} not found` });
    return;
  }
  const symbols: Record<string, any> = {};
  for (const code of run.codes) {
    const upper = code.toUpperCase();
    const assetClass =
      upper.endsWith(".SH") || upper.endsWith(".SZ") || upper.endsWith(".BJ")
        ? "a_share"
        : upper.endsWith(".HK")
          ? "hk_equity"
          : upper.includes("USDT")
            ? "crypto"
            : "us_equity";
    symbols[code] = {
      asset_class: assetClass,
      industry: null,
      industry_source: null,
    };
  }
  res.json({
    ok: true,
    run_id: run.run_id,
    resolved_at: new Date().toISOString(),
    cached: true,
    symbols,
    unresolved: [],
    total_symbols: run.codes.length,
    symbol_limit: 200,
  });
});

runsRouter.get("/runs/:run_id", (req: Request, res: Response) => {
  const run = runsStore.get(String(req.params.run_id));
  if (!run) {
    res.status(404).json({ detail: `Run ${req.params.run_id} not found` });
    return;
  }
  res.json({
    status: run.status,
    run_id: run.run_id,
    elapsed_seconds: run.elapsed_seconds,
    reason: null,
    prompt: run.prompt,
    metrics: run.metrics,
    artifacts: [
      { name: "equity.csv", path: `runs/${run.run_id}/artifacts/equity.csv`, type: "csv", size: 1024, exists: true },
      { name: "trades.csv", path: `runs/${run.run_id}/artifacts/trades.csv`, type: "csv", size: 512, exists: true },
    ],
    has_factor_artifacts: run.factors.length > 0,
    equity_curve: run.equity_curve,
    trade_log: run.trade_log,
    run_directory: `runs/${run.run_id}`,
    run_stage: "completed",
    run_context: {
      codes: run.codes,
      start_date: run.start_date,
      end_date: run.end_date,
    },
  });
});
