// Bell + unread badge + dropdown preview (pages-and-dataflow.md §9). The panel is
// a Radix Popover (Phase 1): outside click and Escape close it, focus goes back to the bell.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import * as Popover from "@radix-ui/react-popover";
import {
  useMarkNotificationRead,
  useNotifications,
} from "../../hooks/useNotifications";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import { timeAgo } from "../../lib/utils/format";
import { cn } from "../../lib/utils";
import { BellIcon, BellRingIcon } from "../ui/icons";
import { IconSwap, Skeleton, humanizeError } from "../ui";
import { DUR } from "../../lib/motion";
import { playCue } from "../../lib/sound";

/** Where each role's full notification page lives. */
const LIST_PATH: Record<string, string> = {
  candidate: "/app/notifications",
  recruiter: "/recruiter/notifications",
  admin: "/admin/notifications",
  superadmin: "/super/notifications",
};

export function NotificationBell() {
  const user = useSessionStore((s) => s.user);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  // The panel is drawn inside the page's `.hl-app`, so its tokens and role colour apply.
  const [portalEl, setPortalEl] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setPortalEl(wrapRef.current?.closest<HTMLElement>(".hl-app") ?? null), []);
  const navigate = useNavigate();

  const { data, isLoading, isError, refetch } = useNotifications(user?.id);
  const markRead = useMarkNotificationRead(user?.id ?? "");
  const unread = data?.filter((n) => !n.read).length ?? 0;

  // The bell rings when the unread count goes UP while the page is open (the
  // list is re-read every minute and on focus) — never for the count the page
  // loaded with, and not when something is marked read.
  const [ringing, setRinging] = useState(false);
  const lastUnread = useRef<number | null>(null);
  const stopRinging = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const loaded = data !== undefined;
  useEffect(() => {
    if (!loaded) return;
    const before = lastUnread.current;
    lastUnread.current = unread;
    if (before === null || unread <= before) return;
    clearTimeout(stopRinging.current);
    setRinging(false);
    // The bell is heard as well as seen — only for a notice that just arrived.
    playCue("notify");
    // One frame off, then on: a second notice in a row rings again.
    const frame = requestAnimationFrame(() => {
      setRinging(true);
      stopRinging.current = setTimeout(() => setRinging(false), DUR.wiggle + 100);
    });
    return () => cancelAnimationFrame(frame);
  }, [unread, loaded]);
  useEffect(() => () => clearTimeout(stopRinging.current), []);

  if (!user) return null;
  const recent = data?.slice(0, 5) ?? [];

  return (
    <div ref={wrapRef}>
      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          playCue(next ? "open" : "close");
          setOpen(next);
        }}
      >
      <Popover.Trigger asChild>
      <button
        type="button"
        aria-label={
          unread > 0 ? `Notifications, ${unread} unread` : "Notifications"
        }
        className="relative grid h-10 w-10 place-items-center r-md text-[var(--ink-2)] transition-colors hover:bg-wash-3 hover:text-[var(--ink)]"
      >
        <span className={cn("grid place-items-center", ringing && "hl-wiggle")} aria-hidden>
          {/* The glyph changes with the state: a bell, or a ringing bell while something is unread. */}
          <IconSwap id={unread > 0 ? "unread" : "idle"}>{unread > 0 ? <BellRingIcon size={20} /> : <BellIcon size={20} />}</IconSwap>
        </span>
        {unread > 0 && (
          // The count is drawn by CSS: the button's name already says "N unread".
          <span
            aria-hidden
            data-count={unread > 9 ? "9+" : String(unread)}
            className={cn(
              "absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-micro font-bold text-ink-invert tabular-nums before:content-[attr(data-count)]",
              ringing && "hl-pulse [--pulse-color:var(--danger)]"
            )}
            style={{ background: "var(--danger-fill)" }}
          />
        )}
      </button>
      </Popover.Trigger>

      <Popover.Portal container={portalEl ?? undefined}>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={16}
          data-hl-popup=""
          // Focus stays on the bell, as it always has.
          onOpenAutoFocus={(e) => e.preventDefault()}
          // Nearly opaque (see AccountMenu): nested backdrop blur can't see the page.
          style={{ background: "var(--glass-bg-menu)" }}
          className="hl-popover glass-strong z-menu w-[min(20rem,calc(100vw-2rem))] overflow-hidden p-0"
        >
          <div className="flex items-center justify-between border-b border-[var(--glass-border-soft)] px-4 py-3">
            <p className="text-sm font-semibold text-[var(--ink)]">
              Notifications
            </p>
            {unread > 0 && (
              <span className="text-xs text-[var(--ink-muted)]">
                {unread} unread
              </span>
            )}
          </div>

          <div className="hl-scroll max-h-80 overflow-y-auto">
            {isLoading ? (
              <div className="flex flex-col gap-3 p-4">
                {[0, 1, 2].map((i) => (
                  <div key={i}>
                    <Skeleton className="h-3.5 w-full" />
                    <Skeleton className="mt-2 h-3 w-20" />
                  </div>
                ))}
              </div>
            ) : isError && data === undefined ? (
              // A failed request is not an empty inbox (audit CL-001): what / why / action.
              <div role="alert" className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-[var(--ink)]">
                  Couldn't load your notifications
                </p>
                <p className="mt-1 text-xs text-[var(--ink-2)]">
                  The server didn't answer. Check your connection, then try again.
                </p>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="mt-3 r-sm px-3 py-2 text-sm font-medium transition-colors hover:bg-wash-3"
                  style={{ color: "var(--role)" }}
                >
                  Retry
                </button>
              </div>
            ) : recent.length === 0 ? (
              // Rule 5: an empty inbox is an achievement, not an absence.
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-[var(--ink)]">
                  You're all caught up 🎉
                </p>
                <p className="mt-1 text-xs text-[var(--ink-2)]">
                  New updates will appear here.
                </p>
              </div>
            ) : (
              <ul className="hl-stagger">
                {recent.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (!n.read) {
                          markRead.mutate(n.id, {
                            // The badge was rolled back already; say why (Rule 9.3).
                            onError: (err) => {
                              const { message, action } = humanizeError(err);
                              toast.error("Couldn't mark it as read", `${message} ${action}`);
                            },
                          });
                        }
                        setOpen(false);
                        if (n.href) navigate(n.href);
                      }}
                      className={cn(
                        "flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-wash-3",
                        !n.read && "bg-[var(--role-soft)]"
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "mt-1 h-2 w-2 shrink-0 rounded-full",
                          !n.read ? "opacity-100" : "opacity-0"
                        )}
                        style={{ background: "var(--role)" }}
                      />
                      <span className="min-w-0">
                        <span className="block text-sm text-[var(--ink)]">
                          {n.message}
                        </span>
                        <span className="mt-1 block text-xs text-[var(--ink-muted)]">
                          {timeAgo(n.createdAt)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-[var(--glass-border-soft)] p-2">
            <Link
              to={LIST_PATH[user.role] ?? "/app/notifications"}
              onClick={() => setOpen(false)}
              className="block r-sm px-3 py-2 text-center text-sm font-medium transition-colors hover:bg-wash-3"
              style={{ color: "var(--role)" }}
            >
              View all notifications
            </Link>
          </div>
        </Popover.Content>
      </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
