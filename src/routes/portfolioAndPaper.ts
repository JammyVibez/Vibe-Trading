import crypto from "node:crypto";
import { Router, Request, Response } from "express";
import {
  latestPortfolioSnapshot,
  paperAccountsStore,
  portfolioHistory,
  portfolioSettings,
  setLatestPortfolioSnapshot,
} from "../store.js";

export const portfolioAndPaperRouter = Router();

portfolioAndPaperRouter.get("/api/portfolio", (_req: Request, res: Response) => {
  res.json({ status: "ok", snapshot: latestPortfolioSnapshot });
});

portfolioAndPaperRouter.post("/api/portfolio/refresh", (_req: Request, res: Response) => {
  const updated = {
    ...latestPortfolioSnapshot,
    snapshot_id: `snap_${Date.now()}`,
    generated_at: new Date().toISOString(),
  };
  setLatestPortfolioSnapshot(updated);
  res.json({ status: "ok", snapshot: updated });
});

portfolioAndPaperRouter.get("/api/portfolio/refresh-status", (_req: Request, res: Response) => {
  const refresh = { running: false, current: null, sources: {} };
  res.json({ status: "ok", refresh: { ...refresh, brokers: {} } });
});

portfolioAndPaperRouter.get("/api/portfolio/settings", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    settings: portfolioSettings,
    catalog: portfolioSettings.sources,
  });
});

portfolioAndPaperRouter.put("/api/portfolio/settings", (req: Request, res: Response) => {
  const { display_currency, sources } = req.body || {};
  if (typeof display_currency === "string" && /^[A-Z]{3}$/.test(display_currency)) {
    portfolioSettings.display_currency = display_currency;
  }
  if (Array.isArray(sources)) {
    portfolioSettings.sources = sources;
  }
  res.json({
    status: "ok",
    settings: portfolioSettings,
    catalog: portfolioSettings.sources,
  });
});

portfolioAndPaperRouter.post("/api/portfolio/rebalance", (req: Request, res: Response) => {
  const { snapshot_id, target_weights } = req.body || {};
  if (!target_weights || typeof target_weights !== "object") {
    res.status(400).json({ detail: "target_weights is required" });
    return;
  }
  const equity = latestPortfolioSnapshot.total_equity;
  const currentBySymbol = new Map(latestPortfolioSnapshot.positions.map((p) => [p.symbol, p]));
  const orders = Object.entries(target_weights as Record<string, number>).map(([symbol, targetWeight]) => {
    const current = currentBySymbol.get(symbol);
    const currentWeight = current ? current.weight : 0;
    const deltaWeight = Number(targetWeight) - currentWeight;
    const deltaValue = Number((deltaWeight * equity).toFixed(2));
    return {
      symbol,
      current_weight: Number(currentWeight.toFixed(4)),
      target_weight: Number(Number(targetWeight).toFixed(4)),
      delta_weight: Number(deltaWeight.toFixed(4)),
      delta_value: deltaValue,
      action: deltaValue > 10 ? "BUY" : deltaValue < -10 ? "SELL" : "HOLD",
    };
  });

  res.json({
    status: "ok",
    proposal: {
      snapshot_id: snapshot_id || latestPortfolioSnapshot.snapshot_id,
      display_currency: latestPortfolioSnapshot.display_currency,
      total_equity: equity,
      orders,
    },
  });
});

portfolioAndPaperRouter.get("/api/portfolio/history", (req: Request, res: Response) => {
  const limitRaw = Number(req.query.limit ?? 180);
  const limit = Math.min(Math.max(1, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 180), 2000);
  res.json({ status: "ok", history: portfolioHistory.slice(-limit) });
});

portfolioAndPaperRouter.get("/api/portfolio/export.csv", (_req: Request, res: Response) => {
  const header = "symbol,name,market,qty,price,market_value,weight,unrealized_pnl";
  const rows = latestPortfolioSnapshot.positions.map(
    (p) => `${p.symbol},"${p.name}",${p.market},${p.qty},${p.price},${p.market_value},${p.weight},${p.unrealized_pnl}`
  );
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=portfolio.csv");
  res.send([header, ...rows].join("\n"));
});

portfolioAndPaperRouter.post("/api/portfolio/sources/:source_id/reconnect", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});
portfolioAndPaperRouter.get("/api/portfolio/reconnect-status", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});
portfolioAndPaperRouter.post("/api/portfolio/imports/extraetf", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});
portfolioAndPaperRouter.get("/api/portfolio/analysis-context", (_req: Request, res: Response) => {
  res.json({ status: "ok", context: latestPortfolioSnapshot });
});

// Paper accounts
portfolioAndPaperRouter.get("/api/paper-accounts", (_req: Request, res: Response) => {
  res.json(Array.from(paperAccountsStore.values()));
});

portfolioAndPaperRouter.post("/api/paper-accounts", (req: Request, res: Response) => {
  const { label, market, account_state, start = "today" } = req.body || {};
  if (!label || !market || !account_state) {
    res.status(422).json({ detail: "label, market, and account_state are required" });
    return;
  }
  const accountId = `pa_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
  const cash = Number(account_state.cash ?? 100000);
  const asOf = start === "today" ? new Date().toISOString().slice(0, 10) : String(start);
  const account = {
    account_id: accountId,
    label: String(label),
    market: String(market),
    revision: 0,
    as_of: asOf,
    cash,
    equity: cash,
    positions: {},
    history: [{ date: asOf, equity: cash, cash, trades: 0 }],
  };
  paperAccountsStore.set(accountId, account);
  res.json(account);
});

portfolioAndPaperRouter.get("/api/paper-accounts/:account_id", (req: Request, res: Response) => {
  const account = paperAccountsStore.get(String(req.params.account_id));
  if (!account) {
    res.status(404).json({ detail: "Paper account not found" });
    return;
  }
  res.json(account);
});

portfolioAndPaperRouter.get("/api/paper-accounts/:account_id/history", (req: Request, res: Response) => {
  const account = paperAccountsStore.get(String(req.params.account_id));
  if (!account) {
    res.status(404).json({ detail: "Paper account not found" });
    return;
  }
  res.json(account.history);
});

portfolioAndPaperRouter.post("/api/paper-accounts/:account_id/advance", (req: Request, res: Response) => {
  const account = paperAccountsStore.get(String(req.params.account_id));
  if (!account) {
    res.status(404).json({ detail: "Paper account not found" });
    return;
  }
  const { expected_revision, to_date, orders } = req.body || {};
  if (typeof expected_revision !== "number" || expected_revision !== account.revision) {
    res.status(409).json({ detail: `Revision conflict: expected ${account.revision}` });
    return;
  }
  if (!to_date) {
    res.status(422).json({ detail: "to_date is required" });
    return;
  }

  let tradeCount = 0;
  if (Array.isArray(orders)) {
    for (const order of orders) {
      const symbol = String(order.symbol || "");
      const qty = Number(order.qty || 0);
      const price = Number(order.price || 100);
      if (!symbol || !Number.isFinite(qty) || qty === 0) continue;
      tradeCount++;
      account.cash -= qty * price;
      const prev = account.positions[symbol] || { qty: 0, avg_cost: price, market_value: 0 };
      const nextQty = prev.qty + qty;
      account.positions[symbol] = {
        qty: nextQty,
        avg_cost: price,
        market_value: nextQty * price,
      };
    }
  }
  const posValue = Object.values(account.positions).reduce((sum, p) => sum + p.market_value, 0);
  account.equity = Number((account.cash + posValue).toFixed(2));
  account.as_of = String(to_date);
  account.revision += 1;
  account.history.push({ date: account.as_of, equity: account.equity, cash: account.cash, trades: tradeCount });
  res.json(account);
});

portfolioAndPaperRouter.post("/api/paper-trade/step", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});
