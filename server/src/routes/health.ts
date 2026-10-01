import { Router } from "express";

export const healthRouter = Router();

// A DB ping is added in B3.
healthRouter.get("/", (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});
