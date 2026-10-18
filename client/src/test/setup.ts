// Test setup: DOM matchers, cleanup between tests, a fresh seed database in
// the fake server for every test, and MSW answering the app's HTTP calls with
// that fake server (phases.md B4, B16).
import "@testing-library/jest-dom/vitest";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { resetDb } from "./fake-server/store";
import { setFakeGatePassphrase } from "./fake-server/auth";
import { setFakeSession } from "./fake-server/session";
import { server } from "./msw/server";
import { useUiStore } from "../stores/uiStore";

// The command palette's list (cmdk) observes its size and scrolls the chosen
// row into view — jsdom implements neither.
class NoResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= NoResizeObserver as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => {};

// The auth pages' animated canvas background pauses itself once off-screen —
// jsdom has no IntersectionObserver either. This only matters once the
// canvas shim below makes `getContext` succeed (jsdom's real one returns
// null, which those pages already treat as "skip the animation").
class NoIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
globalThis.IntersectionObserver ??= NoIntersectionObserver as unknown as typeof IntersectionObserver;

// MSW 3's name for v2's `onUnhandledRequest`.
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));

beforeEach(() => {
  resetDb();
  setFakeSession(null);
  setFakeGatePassphrase(null);
  // The signup wizards persist their in-progress state to sessionStorage
  // (survive-a-refresh) — jsdom keeps it across tests otherwise.
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  // Toasts live in a store, not in the rendered tree: a test must not inherit
  // the previous test's (an Undo toast of its own would be clicked by mistake).
  useUiStore.setState({ toasts: [] });
  server.resetHandlers();
});

afterAll(() => server.close());
