// Error type + the single error handler. Body shape everywhere (phases.md §1 rule 10):
//   { "error": { "message", "action"?, "code"?, "data"? } }
// The client turns it back into its ApiError(message, status, action, { code, data }).
import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { config } from "../config.js";
import { loggedPath } from "../middleware/requestLog.js";

/** Machine-readable reasons the UI branches on — mirrors the client's ApiErrorCode. */
export type ErrorCode =
  | "verify-email"
  | "setup-account"
  | "pending-approval"
  | "request-rejected"
  | "company-disabled"
  | "company-not-found"
  | "company-ambiguous"
  | "cooldown"
  /** Login: the next try must carry a Turnstile token (B18). */
  | "human-check";

export class HttpError extends Error {
  status: number;
  /** What the user should do next (rules.md Rule 9.2). */
  action: string | undefined;
  code: ErrorCode | undefined;
  data: Record<string, string> | undefined;
  /** Seconds until the caller may try again — sent as the Retry-After header (429). */
  retryAfter: number | undefined;

  constructor(
    status: number,
    message: string,
    action?: string,
    code?: ErrorCode,
    data?: Record<string, string>
  ) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.action = action;
    this.code = code;
    this.data = data;
  }
}

const GENERIC_MESSAGE = "Something went wrong on our side — please try again.";

function toHttpError(err: unknown): HttpError | null {
  if (err instanceof HttpError) return err;
  if (err instanceof ZodError) {
    return new HttpError(400, err.issues[0]?.message ?? "Some of the details aren't valid.");
  }
  if (typeof err === "object" && err !== null) {
    const e = err as { code?: unknown; type?: unknown };
    // Prisma unique-constraint violation (B3 onwards).
    if (e.code === "P2002") {
      return new HttpError(409, "That already exists.", "Use a different value and try again.");
    }
    // express.json() failures.
    if (e.type === "entity.parse.failed") {
      return new HttpError(400, "We couldn't read that request — it isn't valid JSON.");
    }
    if (e.type === "entity.too.large") {
      return new HttpError(413, "That request is too large.");
    }
  }
  return null;
}

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new HttpError(404, "We couldn't find what you were looking for."));
};

// Express recognises an error handler by its four parameters.
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  // A response already under way can't be replaced — let Express close it.
  if (res.headersSent) return next(err);
  const known = toHttpError(err);
  if (!known) {
    // Details only in the log — never in the response (rules.md Rule 9.1).
    if (!config.isTest) console.error(`[${res.locals.requestId}] ${req.method} ${loggedPath(req)}`, err);
    res.status(500).json({ error: { message: GENERIC_MESSAGE } });
    return;
  }
  if (known.retryAfter !== undefined) res.setHeader("Retry-After", String(known.retryAfter));
  res.status(known.status).json({
    error: {
      message: known.message,
      action: known.action,
      code: known.code,
      data: known.data,
    },
  });
};
