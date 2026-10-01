import { Router } from "express";
import { healthRouter } from "./health.js";

/** Everything under /api. Each phase mounts its domain's router here. */
export function createApiRouter(): Router {
  const api = Router();
  api.use("/health", healthRouter);
  return api;
}
