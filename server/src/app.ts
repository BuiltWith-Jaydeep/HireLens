// App factory — no listen() here, so local.ts, the Vercel function and tests share it.
import cookieParser from "cookie-parser";
import express, { type Express, type Router } from "express";
import helmet from "helmet";
import { config } from "./config.js";
import { errorHandler, notFoundHandler } from "./lib/errors.js";
import { requestLog } from "./middleware/requestLog.js";
import { createApiRouter } from "./routes/index.js";

export interface AppOptions {
  /** Lets a test mount extra /api routes (e.g. one that throws). */
  extendApi?: (api: Router) => void;
}

export function createApp(options: AppOptions = {}): Express {
  const app = express();
  app.disable("x-powered-by");
  // Behind Vercel, the caller's address is in X-Forwarded-For (Vercel overwrites
  // it). Anywhere else the header is ignored, so it can't dodge a rate limit.
  if (config.trustProxy) app.set("trust proxy", true);

  app.use(helmet());
  // Before the body parser, so a malformed or oversize body is logged and gets an id too.
  app.use(requestLog);
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  const api = createApiRouter();
  options.extendApi?.(api);
  app.use("/api", api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
