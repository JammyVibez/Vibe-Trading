import { Router, Request, Response } from "express";

export const stubsRouter = Router();

const notMigrated = (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
};

// Live trading & mandate control plane
stubsRouter.all("/live/*", notMigrated);
stubsRouter.all("/mandate/*", notMigrated);

// Multi-agent swarm
stubsRouter.all("/swarm/*", notMigrated);

// Messaging channels
stubsRouter.all("/channels/*", notMigrated);

// Scheduled research & playbooks
stubsRouter.all("/api/scheduled-runs*", notMigrated);
stubsRouter.all("/api/playbooks*", notMigrated);

// Research lab & artifacts
stubsRouter.all("/api/research-lab/*", notMigrated);
stubsRouter.all("/api/research-artifacts*", notMigrated);

// Settings, custom providers & strategy adaptation
stubsRouter.all("/settings*", notMigrated);
stubsRouter.all("/api/settings*", notMigrated);
stubsRouter.all("/api/custom-providers*", notMigrated);
stubsRouter.all("/api/connections*", notMigrated);
stubsRouter.all("/api/strategy-adaptation*", notMigrated);

// Uploads & reports
stubsRouter.all("/upload", notMigrated);
stubsRouter.all("/api/reports/*", notMigrated);
stubsRouter.all("/shadow-reports/*", notMigrated);

// Auth SSE tickets & OpenBB Workspace bridge
stubsRouter.post("/auth/sse-ticket", notMigrated);
stubsRouter.get("/agents.json", notMigrated);
stubsRouter.post("/v1/query", notMigrated);
