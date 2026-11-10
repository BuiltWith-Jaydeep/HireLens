import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CandidateProfile } from "@shared/types";
import { qk } from "./queryKeys";

let answer: (() => Promise<unknown>) | null = null;
vi.mock("../lib/api", async (orig) => ({
  ...(await orig<typeof import("../lib/api")>()),
  updateProfile: () => (answer ? answer() : Promise.resolve({})),
}));

import { useUpdateProfile } from "./useUsers";

const before = { userId: "u1", headline: "Old", location: "Pune", phone: "9876543210", skills: ["Go"], resume: null } as CandidateProfile;
const input = { headline: "New", location: "Pune", phone: "9876543210", skills: ["Go", "Rust"] };

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  qc.setQueryData(qk.profile("u1"), before);
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return { qc, ...renderHook(() => useUpdateProfile("u1"), { wrapper }) };
}

describe("useUpdateProfile (optimistic)", () => {
  beforeEach(() => {
    answer = null;
  });

  it("shows the new values before the server answers", async () => {
    let release!: () => void;
    answer = () => new Promise((resolve) => (release = () => resolve({ ...before, ...input })));
    const { qc, result } = setup();
    act(() => {
      void result.current.mutateAsync(input);
    });
    await waitFor(() => expect(qc.getQueryData<CandidateProfile>(qk.profile("u1"))?.headline).toBe("New"));
    expect(qc.getQueryData<CandidateProfile>(qk.profile("u1"))?.skills).toEqual(["Go", "Rust"]);
    release();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it("rolls back to what was saved when the server refuses", async () => {
    answer = () => Promise.reject(new Error("no"));
    const { qc, result } = setup();
    await act(async () => {
      await result.current.mutateAsync(input).catch(() => undefined);
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(qc.getQueryData<CandidateProfile>(qk.profile("u1"))?.headline).toBe("Old");
  });
});
