import { Router, Request, Response } from "express";
import { computeOptionsPayoff, OptionLegInput } from "../quant.js";

export const optionsRouter = Router();

function validateLegs(rawLegs: any): OptionLegInput[] | null {
  if (!Array.isArray(rawLegs) || rawLegs.length === 0 || rawLegs.length > 20) {
    return null;
  }
  const parsed: OptionLegInput[] = [];
  for (const leg of rawLegs) {
    if (!leg || (leg.option_type !== "call" && leg.option_type !== "put")) return null;
    const strike = Number(leg.strike);
    const qty = Number(leg.qty);
    if (!Number.isFinite(strike) || strike <= 0) return null;
    if (!Number.isInteger(qty) || qty === 0) return null;
    const premium = leg.premium !== undefined && leg.premium !== null ? Number(leg.premium) : null;
    parsed.push({ option_type: leg.option_type, strike, qty, premium });
  }
  return parsed;
}

optionsRouter.post("/options/payoff", (req: Request, res: Response) => {
  const body = req.body || {};
  const legs = validateLegs(body.legs);
  const entrySpot = Number(body.entry_spot);
  const expiryDays = Number(body.expiry_days);

  if (!legs || !Number.isFinite(entrySpot) || entrySpot <= 0 || !Number.isFinite(expiryDays) || expiryDays < 0) {
    res.status(422).json({ detail: "Invalid legs, entry_spot, or expiry_days" });
    return;
  }

  const base = computeOptionsPayoff({
    legs,
    label: body.label || "base",
    entry_spot: entrySpot,
    expiry_days: expiryDays,
    risk_free_rate: body.risk_free_rate !== undefined ? Number(body.risk_free_rate) : 0.05,
    volatility: body.volatility !== undefined ? Number(body.volatility) : 0.3,
    multiplier: body.multiplier !== undefined ? Number(body.multiplier) : 1.0,
    underlying_qty: body.underlying_qty !== undefined ? Number(body.underlying_qty) : 0.0,
    commission_rate: body.commission_rate !== undefined ? Number(body.commission_rate) : 0.001,
    spot_min: body.spot_min ?? null,
    spot_max: body.spot_max ?? null,
    spot_points: body.spot_points !== undefined ? Math.min(501, Math.max(21, Number(body.spot_points))) : 121,
  });

  res.json(base);
});

optionsRouter.post("/options/strategy-compare", (req: Request, res: Response) => {
  const body = req.body || {};
  const strategies = body.strategies;
  const entrySpot = Number(body.entry_spot);
  const expiryDays = Number(body.expiry_days);

  if (
    !Array.isArray(strategies) ||
    strategies.length < 2 ||
    strategies.length > 4 ||
    !Number.isFinite(entrySpot) ||
    entrySpot <= 0 ||
    !Number.isFinite(expiryDays) ||
    expiryDays < 0
  ) {
    res.status(422).json({ detail: "Provide 2 to 4 strategies with valid entry_spot and expiry_days" });
    return;
  }

  const results = [];
  for (const strat of strategies) {
    const legs = validateLegs(strat?.legs);
    if (!legs || !strat?.name) {
      res.status(422).json({ detail: "Each strategy requires a name and valid legs" });
      return;
    }
    results.push(
      computeOptionsPayoff({
        legs,
        label: String(strat.name),
        entry_spot: entrySpot,
        expiry_days: expiryDays,
        risk_free_rate: body.risk_free_rate !== undefined ? Number(body.risk_free_rate) : 0.05,
        volatility: body.volatility !== undefined ? Number(body.volatility) : 0.3,
        multiplier: body.multiplier !== undefined ? Number(body.multiplier) : 1.0,
        underlying_qty: body.underlying_qty !== undefined ? Number(body.underlying_qty) : 0.0,
        commission_rate: body.commission_rate !== undefined ? Number(body.commission_rate) : 0.001,
        spot_points: body.spot_points !== undefined ? Math.min(201, Math.max(21, Number(body.spot_points))) : 121,
      })
    );
  }

  res.json({ status: "ok", comparisons: results });
});

optionsRouter.post("/options/volatility-surface", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});

optionsRouter.get("/options/chain", (_req: Request, res: Response) => {
  res.status(501).json({ error: "Not yet migrated" });
});
