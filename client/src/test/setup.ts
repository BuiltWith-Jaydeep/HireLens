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

// The command palette's list (cmdk) observes its size and scrolls the chosen
// row into view — jsdom implements neither.
class NoResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= NoResizeObserver as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => {};

// MSW 3's name for v2's `onUnhandledRequest`.
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));

beforeEach(() => {
  resetDb();
  setFakeSession(null);
  setFakeGatePassphrase(null);
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
});

afterAll(() => server.close());
