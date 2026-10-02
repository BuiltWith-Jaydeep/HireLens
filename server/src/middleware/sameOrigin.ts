// CSRF defence in depth (owner decision 2026-10-03). The session is a cookie,
// which a browser attaches to requests from ANY site; SameSite=Lax already
// stops most of that. This adds the server's own check on every request that
// can change something:
//   • a browser's Origin must be this site (or the configured client URL);
//   • a body must be JSON — a plain cross-site <form> can't send that.
// Requests without an Origin (curl, server-to-server) carry no victim's
// cookie, so they pass.
import type { RequestHandler } from "express";
import { config } from "../config.js";
import { HttpError } from "../lib/errors.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const refused = () =>
  new HttpError(403, "This request didn't come from HireLens.", "Open HireLens and try again from there.");

function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

export const sameOrigin: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();

  const origin = req.headers.origin;
  if (origin !== undefined) {
    const from = hostOf(origin);
    if (!from || (from !== req.headers.host && from !== hostOf(config.clientUrl))) throw refused();
  }
  if (req.headers["sec-fetch-site"] === "cross-site") throw refused();

  const hasBody = Number(req.headers["content-length"] ?? 0) > 0 || req.headers["transfer-encoding"] !== undefined;
  if (hasBody && !req.is("application/json")) {
    throw new HttpError(415, "We couldn't read that request — it must be sent as JSON.");
  }
  next();
};
