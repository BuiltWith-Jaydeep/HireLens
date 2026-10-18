// BUG-007 — what the "awaiting approval" screen needs to survive a reload:
// the one-time ticket, who it's for, and who reviews it. sessionStorage (not
// the password: that one is held in memory only, never written down — see
// signupPassword.ts). Cleared once a decision is shown, so a stale ticket
// from an earlier signup never resurfaces after that.

export interface ApprovalTicket {
  ticket: string;
  email: string;
  companyName: string;
  reviewer: "hirelens" | "company-admin";
}

const KEY = "hirelens-approval-ticket";

export function holdApprovalTicket(value: ApprovalTicket): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Private browsing or storage disabled: the screen still works for this
    // load, it just won't survive a reload.
  }
}

export function heldApprovalTicket(): ApprovalTicket | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ApprovalTicket) : null;
  } catch {
    return null;
  }
}

export function forgetApprovalTicket(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
