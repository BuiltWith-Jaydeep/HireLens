import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import { config } from "../config.js";

/** Gives every request an id (also sent back as X-Request-Id) and logs one line when it ends. */
export const requestLog: RequestHandler = (req, res, next) => {
  const id = randomUUID();
  const startedAt = Date.now();
  res.locals.requestId = id;
  res.setHeader("X-Request-Id", id);
  if (!config.isTest) {
    res.on("finish", () => {
      console.log(
        `${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - startedAt}ms ${id}`
      );
    });
  }
  next();
};
