// One count per address for the public writes that have no per-address rule
// of their own (phases.md B18): entering a code, a password reset, an invited
// setup, confirming or discarding an upload. The limit is generous — a
// classroom shares one address — and only stops a flood.
import type { RequestHandler } from "express";
import { HttpError } from "../lib/errors.js";
import { clientIp, limitKey, PUBLIC_WRITE_RULE, spend } from "../lib/rateLimit.js";

export const publicWriteLimit: RequestHandler = async (req, _res, next) => {
  await spend(
    [[limitKey.publicWrite(clientIp(req)), PUBLIC_WRITE_RULE]],
    () => new HttpError(429, "Too many requests from this network.", "Wait a few minutes, then try again.")
  );
  next();
};
