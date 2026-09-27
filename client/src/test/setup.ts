// Test setup: DOM matchers, cleanup between tests, and an instant mock API
// (no simulated latency) with a fresh seed database for every test.
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { setFailureRate, setLatencyEnabled } from "../lib/api/client";
import { resetDb } from "../lib/api/store";

beforeEach(() => {
  setLatencyEnabled(false);
  setFailureRate(0);
  resetDb();
});

afterEach(() => {
  cleanup();
});
