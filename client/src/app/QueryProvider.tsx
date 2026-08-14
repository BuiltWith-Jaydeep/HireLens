// TanStack Query client + provider.
//
// Defaults tuned for the mock adapter: no aggressive refetching (the data is
// local), one retry so a simulated failure surfaces quickly rather than
// spinning for ages (rules.md Rule 10: show the error as soon as you can).

import { useState } from "react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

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

  return (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}
