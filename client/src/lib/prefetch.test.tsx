import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { qk } from "../hooks/queryKeys";
import { useSessionStore } from "../stores/sessionStore";
import { canWarm, chunkFor, PREFETCH_DELAY_MS, usePrefetcher, warmData } from "./prefetch";

describe("chunkFor", () => {
  it("finds the page code for list pages and for pages with an id", () => {
    expect(chunkFor("/recruiter/jobs")).toBeTypeOf("function");
    expect(chunkFor("/recruiter/jobs/job-1/board")).toBeTypeOf("function");
    expect(chunkFor("/admin/jobs/job-1?candidate=a1")).toBeTypeOf("function");
    expect(chunkFor("/jobs/job-1")).toBeTypeOf("function");
    expect(chunkFor("/super/health")).toBeTypeOf("function");
  });
  it("has nothing for a page it doesn't know", () => {
    expect(chunkFor("/nowhere")).toBeUndefined();
    expect(chunkFor("/recruiter/jobs/job-1/board/extra")).toBeUndefined();
  });
});

describe("warmData", () => {
  const warmed = (qc: QueryClient) => vi.spyOn(qc, "prefetchQuery").mockResolvedValue(undefined);

  it("a recruiter's board warms the job, its applicants and its exam results, with the keys the page uses", () => {
    const qc = new QueryClient();
    const spy = warmed(qc);
    warmData(qc, { id: "u-rec-1", role: "recruiter" }, "/recruiter/jobs/job-9/board");
    expect(spy.mock.calls.map((c) => c[0].queryKey)).toEqual([[...qk.job("job-9"), "u-rec-1"], qk.applications("job-9"), qk.examResults("job-9")]);
  });
  it("a candidate's applications and a recruiter's dashboard warm their lists", () => {
    const qc = new QueryClient();
    const spy = warmed(qc);
    warmData(qc, { id: "c1", role: "candidate" }, "/app/applications");
    warmData(qc, { id: "r1", role: "recruiter" }, "/recruiter");
    expect(spy.mock.calls.map((c) => c[0].queryKey)).toEqual([qk.myApplications("c1"), qk.recruiterJobs("r1"), qk.recruiterApplications("r1")]);
  });
  it("another role's page, or an unknown one, warms nothing", () => {
    const qc = new QueryClient();
    const spy = warmed(qc);
    warmData(qc, { id: "c1", role: "candidate" }, "/recruiter/jobs/job-9/board");
    warmData(qc, { id: "c1", role: "candidate" }, "/nowhere");
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("canWarm", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("is off for Data Saver, a 2g connection and touch screens", () => {
    expect(canWarm()).toBe(true);
    vi.stubGlobal("navigator", { ...navigator, connection: { saveData: true } });
    expect(canWarm()).toBe(false);
    vi.stubGlobal("navigator", { ...navigator, connection: { effectiveType: "2g" } });
    expect(canWarm()).toBe(false);
    vi.stubGlobal("navigator", { ...navigator, connection: { effectiveType: "4g" } });
    expect(canWarm()).toBe(true);
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(canWarm()).toBe(false);
  });
});

describe("usePrefetcher", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useSessionStore.setState({ user: { id: "r1", role: "recruiter" } as never });
  });
  afterEach(() => {
    vi.useRealTimers();
    useSessionStore.setState({ user: null });
  });

  function setup() {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "prefetchQuery").mockResolvedValue(undefined);
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return { spy, ...renderHook(() => usePrefetcher(), { wrapper }) };
  }

  it("fetches only after the pointer has rested, and not at all if it leaves first", () => {
    const { spy, result } = setup();
    const h = result.current("/recruiter/jobs");
    act(() => h.onMouseEnter());
    act(() => void vi.advanceTimersByTime(PREFETCH_DELAY_MS - 10));
    expect(spy).not.toHaveBeenCalled();
    act(() => h.onMouseLeave());
    act(() => void vi.advanceTimersByTime(500));
    expect(spy).not.toHaveBeenCalled();

    act(() => h.onFocus());
    act(() => void vi.advanceTimersByTime(PREFETCH_DELAY_MS + 5));
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
