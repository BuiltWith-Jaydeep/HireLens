// TanStack Query client + provider.
//
// Defaults tuned for the mock adapter: no aggressive refetching (the data is
// local), one retry so a simulated failure surfaces quickly rather than
// spinning for ages (rules.md Rule 10: show the error as soon as you can).

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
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

  // A different signed-in user (sign out, sign in, demo role switch) must
  // never see the previous user's cached data.
  const userId = useSessionStore((s) => s.user?.id ?? null);
  const lastUserId = useRef(userId);
  useEffect(() => {
    if (userId !== lastUserId.current) {
      client.clear();
      lastUserId.current = userId;
    }
  }, [userId, client]);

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
