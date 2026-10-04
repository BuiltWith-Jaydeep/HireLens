// Test setup: DOM matchers, cleanup between tests, an instant mock API (no
// simulated latency) with a fresh seed database for every test, and MSW
// answering HTTP calls with the fake server (phases.md B4).
import "@testing-library/jest-dom/vitest";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { setFailureRate, setLatencyEnabled } from "../lib/api/client";
import { resetDb } from "../lib/api/store";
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
  setLatencyEnabled(false);
  setFailureRate(0);
  resetDb();
  setFakeSession(null);
  setFakeGatePassphrase(null);
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
});

afterAll(() => server.close());
