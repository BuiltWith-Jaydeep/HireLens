import { randomUUID } from "node:crypto";
import type { Request, RequestHandler } from "express";
import { config } from "../config.js";

/**
 * What a log line may say about where a request went (B18): the path only.
 * A query string holds what a person searched for, and the "view in browser"
 * address holds a signed token — neither belongs in a log.
 */
export function loggedPath(req: Request): string {
  const path = req.originalUrl.split("?")[0] ?? "";
  return path.replace(/^(\/api\/email-view\/).+/, "$1…");
}

/** Gives every request an id (also sent back as X-Request-Id) and logs one line when it ends. */
export const requestLog: RequestHandler = (req, res, next) => {
  const id = randomUUID();
  const startedAt = Date.now();
  res.locals.requestId = id;
  res.setHeader("X-Request-Id", id);
  if (!config.isTest) {
    res.on("finish", () => {
      console.log(
        `${req.method} ${loggedPath(req)} ${res.statusCode} ${Date.now() - startedAt}ms ${id}`
      );
    });
  }
  next();
};
