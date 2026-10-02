import { Router } from "express";
import { pingDb } from "../lib/db.js";

export const healthRouter = Router();

// 200 when the API and the database answer; 503 (same shape) when the DB doesn't.
healthRouter.get("/", async (_req, res) => {
  const db = (await pingDb()) ? "up" : "down";
  res.status(db === "up" ? 200 : 503).json({ ok: db === "up", db, time: new Date().toISOString() });
});
