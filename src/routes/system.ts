import { Router, Request, Response } from "express";
import { computeLiveCorrelationAnalysis } from "../server/liveQuant.js";
import { skillsList } from "../store.js";

export const systemRouter = Router();

const APP_VERSION = "0.1.20";

function healthPayload() {
  return {
    status: "healthy",
    service: "Vibe-Trading API",
    timestamp: new Date().toISOString(),
  };
}

systemRouter.get("/live", (_req: Request, res: Response) => {
  res.json(healthPayload());
});

systemRouter.get("/health", (_req: Request, res: Response) => {
  res.json(healthPayload());
});

systemRouter.get("/ready", (_req: Request, res: Response) => {
  res.json({
    status: "ready",
    service: "Vibe-Trading API",
    timestamp: new Date().toISOString(),
  });
});

systemRouter.get("/api", (_req: Request, res: Response) => {
  res.json({
    service: "Vibe-Trading API",
    version: APP_VERSION,
    docs: "/docs",
    health: "/health",
  });
});

systemRouter.get("/skills", (_req: Request, res: Response) => {
  res.json(skillsList);
});

systemRouter.get("/correlation", async (req: Request, res: Response) => {
  try {
    const codesRaw = String(req.query.codes || "");
    const days = Number(req.query.days ?? 90);
    const method = String(req.query.method ?? "pearson") as "pearson" | "spearman";

    const codeList = codesRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (codeList.length < 2) {
      res.status(400).json({ detail: "At least 2 asset codes required" });
      return;
    }
    if (codeList.length > 20) {
      res.status(400).json({ detail: "Maximum 20 assets per request" });
      return;
    }
    if (!Number.isFinite(days) || days < 7 || days > 365) {
      res.status(400).json({ detail: "days must be between 7 and 365" });
      return;
    }
    if (method !== "pearson" && method !== "spearman") {
      res.status(400).json({ detail: "method must be 'pearson' or 'spearman'" });
      return;
    }

    const result = await computeLiveCorrelationAnalysis({
      codes: codeList,
      days: Math.floor(days),
      method,
      includeRegime: false,
    });
    res.json(result);
  } catch (err) {
    res.status(502).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

systemRouter.get("/correlation/analysis", async (req: Request, res: Response) => {
  try {
    const codesRaw = String(req.query.codes || "");
    const days = Number(req.query.days ?? 90);
    const method = String(req.query.method ?? "pearson") as "pearson" | "spearman";
    const includeRegime = String(req.query.include_regime ?? "false") === "true";

    const codeList = codesRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (codeList.length < 2 || codeList.length > 20) {
      res.status(400).json({ detail: "Use 2 to 20 distinct assets" });
      return;
    }
    if (method !== "pearson" && method !== "spearman") {
      res.status(400).json({ detail: "method must be pearson or spearman" });
      return;
    }

    const result = await computeLiveCorrelationAnalysis({
      codes: codeList,
      days: Math.min(365, Math.max(7, Math.floor(days) || 90)),
      method,
      includeRegime,
      corrWindow: 30,
      edgeThreshold: 0.5,
      smoothWindow: 5,
      enterThreshold: 0.65,
      exitThreshold: 0.45,
    });
    res.json(result);
  } catch (err) {
    res.status(502).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});

systemRouter.get("/correlation/regime", async (req: Request, res: Response) => {
  try {
    const codesRaw = String(req.query.codes || "");
    const days = Number(req.query.days ?? 90);
    const corrWindow = Number(req.query.corr_window ?? 30);
    const edgeThreshold = Number(req.query.edge_threshold ?? 0.5);
    const smoothWindow = Number(req.query.smooth_window ?? 5);
    const enterThreshold = Number(req.query.enter_threshold ?? 0.65);
    const exitThreshold = Number(req.query.exit_threshold ?? 0.45);

    const codeList = codesRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (codeList.length < 2 || codeList.length > 20) {
      res.status(400).json({ detail: "Use 2 to 20 distinct assets" });
      return;
    }
    if (exitThreshold >= enterThreshold) {
      res.status(400).json({ detail: "exit_threshold must be below enter_threshold" });
      return;
    }

    const result = await computeLiveCorrelationAnalysis({
      codes: codeList,
      days: Math.min(365, Math.max(30, Math.floor(days) || 90)),
      method: "pearson",
      includeRegime: true,
      corrWindow: Math.min(120, Math.max(5, Math.floor(corrWindow) || 30)),
      edgeThreshold,
      smoothWindow: Math.min(60, Math.max(1, Math.floor(smoothWindow) || 5)),
      enterThreshold,
      exitThreshold,
    });
    res.json({
      codes: result.codes,
      days: result.days,
      data_source: result.data_source,
      current_regime: result.regime?.current_regime ?? "DECOUPLED",
      timeline: result.regime?.timeline ?? [],
    });
  } catch (err) {
    res.status(502).json({ detail: err instanceof Error ? err.message : String(err) });
  }
});
