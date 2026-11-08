// BUG-007 — what the "awaiting approval" screen needs to survive a reload:
// the one-time ticket, who it's for, and who reviews it. sessionStorage (not
// the password: that one is held in memory only, never written down — see
// signupPassword.ts).
//
// The server's ticket hash is cleared the first time a decided answer is
// read (so a copied link can't replay it) — which means the SERVER can only
// ever hand the decision back once. If the client forgot it at the same
// moment, a reload during the 3 s "approved" hand-off (or any reload after a
// "rejected" result, before the person acts on it) would lose the decision
// for good: the ticket is dead, so nothing is left to poll with, and the page
// falls back to a blank "Check your email" screen. So the client keeps its
// OWN copy of the terminal decision, read on mount before any polling starts,
// and forgets everything only once the person actually leaves this screen.

export interface ApprovalTicket {
  ticket: string;
  email: string;
  companyName: string;
  reviewer: "hirelens" | "company-admin";
}

export interface ApprovalDecision {
  status: "approved" | "rejected";
  companyName: string;
  email: string;
}

const KEY = "hirelens-approval-ticket";
const DECISION_KEY = "hirelens-approval-decision";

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

/** The one terminal answer the ticket will ever get — kept so a reload
 *  during the approved hand-off, or before a rejected person acts on it,
 *  still shows it (the server itself would answer "pending" by then). */
export function holdApprovalDecision(value: ApprovalDecision): void {
  try {
    sessionStorage.setItem(DECISION_KEY, JSON.stringify(value));
  } catch {
    // Same as above: this load still works, just not a reload after it.
  }
}

export function heldApprovalDecision(): ApprovalDecision | null {
  try {
    const raw = sessionStorage.getItem(DECISION_KEY);
    return raw ? (JSON.parse(raw) as ApprovalDecision) : null;
  } catch {
    return null;
  }
}

/** Forgets both the ticket and the decision — only once the person has
 *  actually left this screen (approved: just before the redirect; rejected:
 *  when they click away or the component unmounts). */
export function forgetApproval(): void {
  forgetApprovalTicket();
  try {
    sessionStorage.removeItem(DECISION_KEY);
  } catch {
    // Nothing to clear.
  }
}
