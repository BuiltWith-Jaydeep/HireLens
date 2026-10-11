// Bell + unread badge + dropdown preview (pages-and-dataflow.md §9).

import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  useMarkNotificationRead,
  useNotifications,
} from "../../hooks/useNotifications";
import { useSessionStore } from "../../stores/sessionStore";
import { toast } from "../../stores/uiStore";
import { timeAgo } from "../../lib/utils/format";
import { cn } from "../../lib/utils";
import { BellIcon } from "../ui/icons";
import { Skeleton, humanizeError } from "../ui";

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
    // One frame off, then on: a second notice in a row rings again.
    const frame = requestAnimationFrame(() => {
      setRinging(true);
      stopRinging.current = setTimeout(() => setRinging(false), 1300);
    });
    return () => cancelAnimationFrame(frame);
  }, [unread, loaded]);
  useEffect(() => () => clearTimeout(stopRinging.current), []);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) return null;
  const recent = data?.slice(0, 5) ?? [];

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={
          unread > 0 ? `Notifications, ${unread} unread` : "Notifications"
        }
        aria-expanded={open}
        className="relative grid h-10 w-10 place-items-center rounded-xl text-[var(--ink-2)] transition-colors hover:bg-white/60 hover:text-[var(--ink)]"
      >
        <span className={cn("grid place-items-center", ringing && "hl-bell-ring")} aria-hidden>
          <BellIcon size={19} />
        </span>
        {unread > 0 && (
          <span
            className={cn(
              "absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold text-white tabular-nums",
              ringing && "hl-badge-pop"
            )}
            style={{ background: "var(--danger)" }}
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          // Nearly opaque (see AccountMenu): nested backdrop blur can't see the page.
          style={{ background: "rgba(255, 255, 255, 0.97)" }}
          className="hl-pop glass-strong absolute right-0 z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] overflow-hidden p-0"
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
                    <Skeleton className="mt-1.5 h-3 w-20" />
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
                  className="mt-3 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors hover:bg-white/60"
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
              <ul>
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
                        "flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-white/55",
                        !n.read && "bg-[var(--role-soft)]"
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                          !n.read ? "opacity-100" : "opacity-0"
                        )}
                        style={{ background: "var(--role)" }}
                      />
                      <span className="min-w-0">
                        <span className="block text-sm text-[var(--ink)]">
                          {n.message}
                        </span>
                        <span className="mt-0.5 block text-xs text-[var(--ink-muted)]">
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
              className="block rounded-lg px-3 py-2 text-center text-sm font-medium transition-colors hover:bg-white/60"
              style={{ color: "var(--role)" }}
            >
              View all notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
