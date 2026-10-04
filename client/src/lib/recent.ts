// The command palette's "Recent" group (phases.md B13a): the last few pages
// and jobs this person opened through the palette. A convenience kept in this
// browser only — nothing about the session is stored here, and the list is
// wiped when the person signs out or their session ends (owner decision
// 2026-10-04: job titles must not stay behind on a shared computer).
// Storage can be missing or blocked: the palette works without it.

import { PALETTE_RECENT } from "@shared/validation/search";

export interface RecentItem {
  kind: "page" | "job";
  to: string;
  label: string;
  /** Set for a job, so the palette can check it can still be opened. */
  jobId?: string;
}

const PREFIX = "hl:recent:";
const keyOf = (userId: string) => `${PREFIX}${userId}`;

export function readRecent(userId: string): RecentItem[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(keyOf(userId)) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (i): i is RecentItem =>
          Boolean(i) && typeof i.to === "string" && typeof i.label === "string" && (i.kind === "page" || i.kind === "job")
      )
      .slice(0, PALETTE_RECENT);
  } catch {
    return [];
  }
}

function write(userId: string, items: RecentItem[]): void {
  try {
    localStorage.setItem(keyOf(userId), JSON.stringify(items.slice(0, PALETTE_RECENT)));
  } catch {
    // Private window, storage full or blocked: Recent just stays empty.
  }
}

/** Newest first, one entry per destination. */
export function pushRecent(userId: string, item: RecentItem): void {
  write(userId, [item, ...readRecent(userId).filter((i) => i.to !== item.to)]);
}

export function setRecent(userId: string, items: RecentItem[]): void {
  write(userId, items);
}

/** Forget every person's list in this browser (sign-out, an ended session). */
export function clearRecent(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // Nothing to clear.
  }
}
