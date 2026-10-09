// Cloudflare Turnstile ("are you a person?") — one frame for every form that
// needs it: the three signups, "send a new code", forgot password, login after
// three wrong tries, and (without the frame) the hidden gate (phases.md B7, B18).
//
// The widget gives a one-time token; the form sends it as `turnstileToken`
// and the SERVER asks Cloudflare whether it is real — nothing here is trusted.
// A token works once, so call `reset()` after every submit.
//
// What a person sees (owner decision 2026-10-08, "the quiet line"): our own
// slot of a fixed height with one status line. Cloudflare's box is drawn only
// when it wants a click, inside the same slot, so the form never jumps.
//
// Without a site key (and in tests) nothing is shown and no token is sent:
// the server then decides, and outside tests it refuses.

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

interface TurnstileApi {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      theme?: "dark" | "light" | "auto";
      appearance?: "always" | "execute" | "interaction-only";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => boolean | void;
      "timeout-callback": () => void;
      "unsupported-callback": () => void;
      "before-interactive-callback": () => void;
      "after-interactive-callback": () => void;
    }
  ): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

const siteKey = (): string =>
  import.meta.env.MODE === "test" ? "" : (import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "");

let loading: Promise<void> | null = null;

/** Loads Cloudflare's script once, however many forms ask for it. A failed
 *  load is forgotten, so Retry really tries again. */
function loadScript(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("turnstile failed to load"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** Where the check stands. `off` = not needed (no key, or not asked for yet). */
export type HumanStatus = "off" | "checking" | "click" | "passed" | "failed";

export interface HumanCheck {
  /** Put this where the frame should appear (usually above the submit button). */
  widget: ReactNode;
  /** The token to send; undefined until the check has passed. */
  token: string | undefined;
  /** False while a check is needed and hasn't passed yet. */
  ready: boolean;
  status: HumanStatus;
  /** Ask for a fresh token (a token works once). */
  reset: () => void;
  /** The token as soon as there is one; undefined when the check failed or
   *  `waitMs` passed. For a form that submits before the check has finished. */
  waitForToken: (waitMs: number) => Promise<string | undefined>;
  /** One line for under the submit button while it can't work yet; null otherwise. */
  note: ReactNode;
}

const HUMAN_CHECK_PENDING = "Please wait for the “not a robot” check above to finish, then try again.";
const HUMAN_CHECK_FAILED = "The “not a robot” check above didn't work — press Retry there, then try again.";

interface Options {
  /** False = nothing is loaded or shown until it turns true (login: only after
   *  three wrong tries; the gate: only once it is open). Default true. */
  enabled?: boolean;
  /** True = no frame and no words: only Cloudflare's own box, and only when
   *  it wants a click (the hidden gate). */
  bare?: boolean;
}

export function useTurnstile({ enabled = true, bare = false }: Options = {}): HumanCheck {
  const key = siteKey();
  const active = Boolean(key) && enabled;
  const holder = useRef<HTMLDivElement | null>(null);
  const widgetId = useRef<string | null>(null);
  // The widget's own state; while the check isn't asked for, the form sees "off".
  const [liveToken, setToken] = useState<string | undefined>(undefined);
  const [liveStatus, setStatus] = useState<Exclude<HumanStatus, "off">>("checking");
  const token = active ? liveToken : undefined;
  const status: HumanStatus = active ? liveStatus : "off";
  /** Raised by Retry after the script itself failed to load. */
  const [attempt, setAttempt] = useState(0);

  // What `waitForToken` reads: the newest values, outside React's render.
  const latest = useRef<{ token: string | undefined; status: HumanStatus }>({ token: undefined, status: "off" });
  const waiters = useRef<(() => void)[]>([]);
  const publish = useCallback((nextToken: string | undefined, nextStatus: Exclude<HumanStatus, "off">) => {
    latest.current = { token: nextToken, status: nextStatus };
    setToken(nextToken);
    setStatus(nextStatus);
    for (const wake of waiters.current.splice(0)) wake();
  }, []);

  useEffect(() => {
    if (!active) {
      latest.current = { token: undefined, status: "off" };
      return;
    }
    let gone = false;
    latest.current = { token: undefined, status: "checking" };
    loadScript()
      .then(() => {
        if (gone || !holder.current || !window.turnstile) return;
        widgetId.current = window.turnstile.render(holder.current, {
          sitekey: key,
          theme: "dark",
          appearance: "interaction-only",
          callback: (value) => publish(value, "passed"),
          // Cloudflare starts a new check by itself when a token gets old.
          "expired-callback": () => publish(undefined, "checking"),
          "error-callback": () => {
            publish(undefined, "failed");
            return true; // handled here: no message in the console
          },
          "timeout-callback": () => publish(undefined, "failed"),
          "unsupported-callback": () => publish(undefined, "failed"),
          "before-interactive-callback": () => publish(undefined, "click"),
          "after-interactive-callback": () => publish(latest.current.token, latest.current.token ? "passed" : "checking"),
        });
      })
      // The script was blocked or the network is down: say so, offer Retry.
      .catch(() => {
        if (!gone) publish(undefined, "failed");
      });
    return () => {
      gone = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
      // The next time it is asked for, it starts from "checking" with no token.
      publish(undefined, "checking");
      latest.current = { token: undefined, status: "off" };
    };
  }, [active, key, attempt, publish]);

  const reset = useCallback(() => {
    if (!active) return;
    if (widgetId.current && window.turnstile) {
      publish(undefined, "checking");
      window.turnstile.reset(widgetId.current);
    } else {
      // No widget was ever drawn (the script didn't load): start over.
      setAttempt((n) => n + 1);
    }
  }, [active, publish]);

  const waitForToken = useCallback(
    (waitMs: number) =>
      new Promise<string | undefined>((resolve) => {
        const started = Date.now();
        const look = () => {
          const now = latest.current;
          if (now.status === "off" || now.status === "passed" || now.status === "failed") return resolve(now.token);
          const left = waitMs - (Date.now() - started);
          if (left <= 0) return resolve(undefined);
          const timer = window.setTimeout(look, left);
          waiters.current.push(() => {
            window.clearTimeout(timer);
            look();
          });
        };
        look();
      }),
    []
  );

  const line =
    status === "passed"
      ? "You're verified"
      : status === "failed"
        ? "We couldn't check that you're not a robot."
        : status === "click"
          ? "Tick the box to continue"
          : "Checking you're not a robot…";

  const widget = !active ? null : bare ? (
    <div ref={holder} data-human={status} className="flex justify-center empty:hidden" />
  ) : (
    <div
      data-testid="human-check"
      data-status={status}
      className={`relative flex h-[76px] items-center justify-center overflow-hidden rounded-xl border px-4 transition-colors duration-300 ${
        status === "failed"
          ? "border-rose-500/30 bg-rose-500/5"
          : status === "passed"
            ? "border-emerald-500/25 bg-emerald-500/5"
            : "border-white/10 bg-slate-950/30"
      }`}
    >
      {/* Cloudflare draws here — and only when it wants a click. */}
      <div ref={holder} className={status === "click" ? "flex justify-center" : "pointer-events-none absolute opacity-0"} />
      {status !== "click" && (
        <div role="status" aria-live="polite" className="flex w-full items-center justify-center gap-3 text-xs">
          {status === "checking" && (
            <span aria-hidden className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-white/15 border-t-cyan-400" />
          )}
          {status === "passed" && (
            <span aria-hidden className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-emerald-500 text-[10px] font-bold text-slate-950">
              ✓
            </span>
          )}
          {status === "failed" && (
            <span aria-hidden className="shrink-0 text-rose-400">
              ⚠
            </span>
          )}
          <span className={status === "failed" ? "text-left text-rose-300" : status === "passed" ? "text-emerald-300" : "text-neutral-300"}>
            {line}
            {status === "failed" && (
              <span className="block text-[11px] text-neutral-400">Turn off any ad or script blocker, check your connection, then retry.</span>
            )}
          </span>
          {status === "failed" && (
            <button
              type="button"
              onClick={reset}
              className="ml-auto shrink-0 rounded-lg border border-white/15 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-white transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400 active:scale-95"
            >
              Retry
            </button>
          )}
        </div>
      )}
    </div>
  );

  const ready = !active || token !== undefined;
  const note =
    ready || bare ? null : (
      <p className="text-left text-[11px] text-neutral-400">
        {status === "failed" ? HUMAN_CHECK_FAILED : status === "click" ? "Tick the box above, then press the button." : "The “not a robot” check above is still running — one moment."}
      </p>
    );

  return { widget, token, ready, status, reset, waitForToken, note };
}

/** What a form says when it was submitted before the check had passed. */
export function humanCheckMessage(status: HumanStatus): string {
  return status === "failed" ? HUMAN_CHECK_FAILED : HUMAN_CHECK_PENDING;
}
