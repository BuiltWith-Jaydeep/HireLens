// Cloudflare Turnstile ("are you a person?") for the forms that make HireLens
// send an email: the three signups and "send a new code" (phases.md B7).
//
// The widget gives a one-time token; the form sends it as `turnstileToken`
// and the SERVER asks Cloudflare whether it is real — nothing here is trusted.
// A token works once, so call `reset()` after every submit.
//
// Without a site key (and in tests) no widget is shown and no token is sent:
// the server then decides, and outside tests it refuses.

import { useCallback, useEffect, useRef, useState } from "react";

interface TurnstileApi {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      theme?: "dark" | "light" | "auto";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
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

/** Loads Cloudflare's script once, however many forms ask for it. */
function loadScript(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      reject(new Error("turnstile failed to load"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export interface HumanCheck {
  /** Put this where the widget should appear (usually above the submit button). */
  widget: React.ReactNode;
  /** The token to send; undefined until the check has passed. */
  token: string | undefined;
  /** False while a check is needed and hasn't passed yet. */
  ready: boolean;
  /** Ask for a fresh token (a token works once). */
  reset: () => void;
}

export const HUMAN_CHECK_PENDING = "Please wait for the “I'm not a robot” check above to finish, then try again.";

export function useTurnstile(): HumanCheck {
  const key = siteKey();
  const holder = useRef<HTMLDivElement | null>(null);
  const widgetId = useRef<string | null>(null);
  const [token, setToken] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!key) return;
    let gone = false;
    loadScript()
      .then(() => {
        if (gone || !holder.current || !window.turnstile) return;
        widgetId.current = window.turnstile.render(holder.current, {
          sitekey: key,
          theme: "dark",
          callback: (value) => setToken(value),
          "expired-callback": () => setToken(undefined),
          "error-callback": () => setToken(undefined),
        });
      })
      // No widget = no token: the server refuses the form and says why.
      .catch(() => undefined);
    return () => {
      gone = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [key]);

  const reset = useCallback(() => {
    setToken(undefined);
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
  }, []);

  return {
    widget: key ? <div ref={holder} className="flex min-h-[65px] justify-center" /> : null,
    token,
    ready: !key || token !== undefined,
    reset,
  };
}
