// Offline banner (Phase 3): says plainly that the connection is gone, and that
// HireLens carries on by itself when it returns (queries resume and refetch;
// writes are never queued, they fail at once with a message).

import { useEffect, useState } from "react";
import { onlineManager } from "@tanstack/react-query";
import { InfoIcon, WarningIcon } from "./icons";

const BACK_ONLINE_MS = 3000;
type Status = "online" | "offline" | "back";

export function OfflineBanner() {
  const [status, setStatus] = useState<Status>(() => (onlineManager.isOnline() ? "online" : "offline"));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = onlineManager.subscribe((online) => {
      clearTimeout(timer);
      if (!online) {
        setStatus("offline");
        return;
      }
      setStatus((s) => (s === "offline" ? "back" : "online"));
      timer = setTimeout(() => setStatus("online"), BACK_ONLINE_MS);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, []);

  if (status === "online") return null;
  const online = status === "back";
  const color = online ? "var(--success)" : "var(--warning)";
  // `.hl-app` gives the toast its tokens but also a full-height page gradient: switched off below.
  return (
    <div
      className="hl-app pointer-events-none fixed inset-x-0 top-3 z-toast flex justify-center px-4"
      style={{ minHeight: 0, background: "none" }}
    >
      <div
        role="status"
        className="hl-toast glass-strong pointer-events-auto flex max-w-md items-start gap-2.5 border-l-4 px-4 py-3 text-sm text-[var(--ink-2)] elev-3"
        style={{ borderLeftColor: color }}
      >
        <span className="mt-0.5 shrink-0" style={{ color }} aria-hidden>
          {online ? <InfoIcon size={16} /> : <WarningIcon size={16} />}
        </span>
        <span>
          {online
            ? "Back online. Refreshing what was out of date."
            : "You're offline. HireLens will carry on by itself when your connection returns. Anything you save now won't go through."}
        </span>
      </div>
    </div>
  );
}
