// TanStack Query client + provider.
//
// Defaults: no refetch on window focus (the screens that need fresh numbers
// ask for it themselves), one retry so a failure shows quickly instead of
// spinning for ages (rules.md Rule 10: show the error as soon as you can).

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { getSession } from "../lib/api";
import { setSessionEndedHandler } from "../lib/api/http";
import { useSessionStore } from "../stores/sessionStore";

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
  const userId = useSessionStore((s) => s.user?.id ?? null);
  const lastUserId = useRef(userId);
  useEffect(() => {
    if (userId !== lastUserId.current) {
      client.clear();
      lastUserId.current = userId;
    }
  }, [userId, client]);

  // Once per page load: ask the server who is signed in (the cookie can't be
  // read from here). A server that can't be reached counts as signed out.
  const restore = useSessionStore((s) => s.restore);
  useEffect(() => {
    getSession().then(restore, () => restore(null));
  }, [restore]);

  // A 401 from the server ends the session: http.ts signs out, this shows why.
  const navigate = useNavigate();
  useEffect(() => {
    setSessionEndedHandler((notice) => navigate("/login", { replace: true, state: { notice } }));
    return () => setSessionEndedHandler(null);
  }, [navigate]);

  return (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}
