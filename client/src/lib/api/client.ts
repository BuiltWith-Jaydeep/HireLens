// Mock transport helpers shared by every adapter module.
//
// architecture.md §3: adapter function SIGNATURES are final; only their insides
// change when the backend lands (mock return -> fetch). Everything that fakes
// the network lives here so the swap is contained.
//
// rules.md Part B: the mock API must simulate latency AND failures, otherwise
// the loading/error states never actually get built and tested.

/** An error with a human-readable message, mirroring what the API will return.
 *  Raw technical detail never reaches the screen (rules.md Rule 9.1). */
export class ApiError extends Error {
  status: number;
  /** What the user should do next — rules.md Rule 9.2 requires an action. */
  action?: string;
  /** Machine-readable reason the UI can branch on (e.g. "verify-email",
   *  "setup-account", "pending-approval"). The message stays human. */
  code?: ApiErrorCode;
  /** Small extra values for that branch (e.g. the email, a setup ticket). */
  data?: Record<string, string>;

  constructor(
    message: string,
    status = 500,
    action?: string,
    extra: { code?: ApiErrorCode; data?: Record<string, string> } = {}
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.action = action;
    this.code = extra.code;
    this.data = extra.data;
  }
}

export type ApiErrorCode =
  | "verify-email"
  | "setup-account"
  | "pending-approval"
  | "request-rejected"
  | "company-disabled"
  | "company-not-found"
  | "company-ambiguous"
  | "cooldown";

/**
 * Simulated latency. Kept in a band that makes skeletons visible but does not
 * make the demo feel sluggish (rules.md Rule 10: under 1s needs no spinner, so
 * we sit just above it to prove the loading states work).
 */
let latencyEnabled = true;

/** Tests turn simulated latency off so adapter suites run instantly. */
export function setLatencyEnabled(enabled: boolean) {
  latencyEnabled = enabled;
}

export function latency(min = 320, max = 620): Promise<void> {
  if (!latencyEnabled) return Promise.resolve();
  const ms = min + Math.random() * (max - min);
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Deliberate failure injection so error states are real and testable.
 *
 * Off by default — a demo should not randomly break. Turn it on from the
 * browser console with:  __hirelensFailureRate(0.3)
 * and back off with:     __hirelensFailureRate(0)
 */
let failureRate = 0;

export function setFailureRate(rate: number) {
  failureRate = Math.min(1, Math.max(0, rate));
  return failureRate;
}

if (typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).__hirelensFailureRate =
    setFailureRate;
}

/** Throws a human-readable ApiError at the configured rate. */
export function maybeFail(what: string, action?: string) {
  if (failureRate > 0 && Math.random() < failureRate) {
    throw new ApiError(
      `We couldn't ${what} because the connection to our server dropped.`,
      503,
      action ?? "Check your internet connection and try again."
    );
  }
}

/** Deep clone so callers can never mutate the in-memory store by reference. */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Monotonic id generator for records created during a session. */
let seq = 0;
export function nextId(prefix: string) {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}${seq}`;
}
