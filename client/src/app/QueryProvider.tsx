// TanStack Query client + provider.
//
// Defaults: no refetch on window focus (the screens that need fresh numbers
// ask for it themselves), one retry so a failure shows quickly instead of
// spinning for ages (rules.md Rule 10: show the error as soon as you can).

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { getSession } from "../lib/api";
import { setSessionEndedHandler } from "../lib/api/http";
import { useSessionStore } from "../stores/sessionStore";
import { ServerUnreachable } from "./ServerUnreachable";

/** Waits between the quiet retries of the start-up session check (CL-020). */
const SESSION_RETRY_DELAYS_MS = [1_000, 2_000, 4_000];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: false,
            staleTime: 30_000,
          },
          mutations: {
            retry: 0,
          },
        },
      })
  );

  // A different signed-in user (sign out, sign in) must
  // never see the previous user's cached data.
  //
  // The first answer to "who is signed in?" after a page load is not a change
  // of user: until then only public data was asked for. Clearing at that
  // moment destroyed the requests a public page had just started, and a
  // reloaded job page stayed on its skeleton for a signed-in user.
  const userId = useSessionStore((s) => s.user?.id ?? null);
  const hydrated = useSessionStore((s) => s.hydrated);
  const lastUserId = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!hydrated) return;
    if (lastUserId.current !== undefined && userId !== lastUserId.current) client.clear();
    lastUserId.current = userId;
  }, [hydrated, userId, client]);

  // Once per page load: ask the server who is signed in (the cookie can't be
  // read from here). "Nobody" (a 401) is an answer; a server that can't be
  // reached is not (audit CL-020): retry quietly, then say so on a full page —
  // the cookie may be fine, so the person is never signed out for a blip.
  const restore = useSessionStore((s) => s.restore);
  const setUnreachable = useSessionStore((s) => s.setUnreachable);
  const unreachable = useSessionStore((s) => s.unreachable);
  const checkSession = useCallback(async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        restore(await getSession());
        return;
      } catch {
        const delay = SESSION_RETRY_DELAYS_MS[attempt];
        if (delay === undefined) break;
        await wait(delay);
      }
    }
    // A login that happened meanwhile already answered the question.
    if (!useSessionStore.getState().hydrated) setUnreachable(true);
  }, [restore, setUnreachable]);
  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  // A 401 from the server ends the session: http.ts signs out, this shows why.
  const navigate = useNavigate();
  useEffect(() => {
    setSessionEndedHandler((notice) => navigate("/login", { replace: true, state: { notice } }));
    return () => setSessionEndedHandler(null);
  }, [navigate]);

  return (
    <QueryClientProvider client={client}>
      {unreachable ? <ServerUnreachable onRetry={checkSession} /> : children}
    </QueryClientProvider>
  );
}
