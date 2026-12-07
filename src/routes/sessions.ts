import crypto from "node:crypto";
import { Router, Request, Response } from "express";
import { messagesStore, sessionsStore } from "../store.js";

export const sessionsRouter = Router();

sessionsRouter.get("/sessions", (_req: Request, res: Response) => {
  const list = Array.from(sessionsStore.values()).sort((a, b) =>
    b.updated_at.localeCompare(a.updated_at)
  );
  res.json(list);
});

sessionsRouter.post("/sessions", (req: Request, res: Response) => {
  const body = req.body || {};
  const now = new Date().toISOString();
  const sessionId = `sess_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const record = {
    session_id: sessionId,
    title: typeof body.title === "string" && body.title.trim() ? body.title.trim() : "New Research Session",
    created_at: now,
    updated_at: now,
    status: "idle" as const,
    config: body.config && typeof body.config === "object" ? body.config : {},
  };
  sessionsStore.set(sessionId, record);
  messagesStore.set(sessionId, []);
  res.status(201).json(record);
});

sessionsRouter.get("/sessions/:session_id", (req: Request, res: Response) => {
  const session = sessionsStore.get(String(req.params.session_id));
  if (!session) {
    res.status(404).json({ detail: "Session not found" });
    return;
  }
  res.json(session);
});

sessionsRouter.patch("/sessions/:session_id", (req: Request, res: Response) => {
  const sessionId = String(req.params.session_id);
  const session = sessionsStore.get(sessionId);
  if (!session) {
    res.status(404).json({ detail: "Session not found" });
    return;
  }
  const title = req.body?.title;
  if (typeof title === "string") {
    session.title = title.trim() || session.title;
    session.updated_at = new Date().toISOString();
  }
  res.json(session);
});

sessionsRouter.delete("/sessions/:session_id", (req: Request, res: Response) => {
  const sessionId = String(req.params.session_id);
  if (!sessionsStore.has(sessionId)) {
    res.status(404).json({ detail: "Session not found" });
    return;
  }
  sessionsStore.delete(sessionId);
  messagesStore.delete(sessionId);
  res.json({ status: "deleted", session_id: sessionId });
});

sessionsRouter.get("/sessions/:session_id/messages", (req: Request, res: Response) => {
  const sessionId = String(req.params.session_id);
  if (!sessionsStore.has(sessionId)) {
    res.status(404).json({ detail: "Session not found" });
    return;
  }
  res.json(messagesStore.get(sessionId) ?? []);
});

sessionsRouter.post("/sessions/:session_id/messages", (req: Request, res: Response) => {
  const sessionId = String(req.params.session_id);
  const session = sessionsStore.get(sessionId);
  if (!session) {
    res.status(404).json({ detail: "Session not found" });
    return;
  }
  const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
  if (!content) {
    res.status(422).json({ detail: "content must be a non-empty string" });
    return;
  }
  const now = new Date().toISOString();
  const list = messagesStore.get(sessionId) ?? [];
  const userMsg = {
    message_id: `msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
    session_id: sessionId,
    role: "user" as const,
    content,
    created_at: now,
  };
  list.push(userMsg);
  session.updated_at = now;
  messagesStore.set(sessionId, list);
  res.status(202).json({
    status: "accepted",
    session_id: sessionId,
    message: userMsg,
    note: "In-memory session store active; live LLM agent loop is not attached in standalone API mode.",
  });
});

sessionsRouter.get("/sessions/:session_id/thread", (req: Request, res: Response) => {
  const sessionId = String(req.params.session_id);
  if (!sessionsStore.has(sessionId)) {
    res.status(404).json({ detail: "Session not found" });
    return;
  }
  const msgs = messagesStore.get(sessionId) ?? [];
  res.json({
    session_id: sessionId,
    items: msgs.map((m, idx) => ({ seq: idx + 1, ...m })),
    has_more: false,
    cursor: msgs.length,
  });
});

// Non-migrated session streaming/control endpoints
sessionsRouter.get("/sessions/:session_id/events", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});
sessionsRouter.post("/sessions/:session_id/fork", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});
sessionsRouter.post("/sessions/:session_id/compact", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});
sessionsRouter.post("/sessions/:session_id/cancel", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});
sessionsRouter.post("/sessions/:session_id/title/auto", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});
sessionsRouter.all("/sessions/:session_id/goals*", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});
