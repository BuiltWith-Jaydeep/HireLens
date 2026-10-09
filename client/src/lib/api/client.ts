// The one error type every adapter throws. http.ts builds it from the
// server's error body (architecture.md §3.1).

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
  | "cooldown"
  /** Login: the next try must pass the "not a robot" check (B18). */
  | "human-check";

