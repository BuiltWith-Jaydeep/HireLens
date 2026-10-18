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

// jsdom decodes no image formats, so <img>.onload never fires for a real (or
// fake) picture, naturalWidth/Height stay 0, and it lays out at 0×0 (BUG-002's
// crop modal and its compress/crop step all load the picked file into an
// <img> first — react-easy-crop also needs a believable getBoundingClientRect
// to compute a crop area at all). This shim fires onload on the next
// microtask with a fixed 100×100 "decoded" size, gives every element a 100×100
// layout box, and gives canvas a minimal 2D context — enough for the whole
// pipeline to run for real in tests instead of hanging or staying disabled.
if (!HTMLCanvasElement.prototype.getContext.toString().includes("[test-shim]")) {
  const realSrc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
  Object.defineProperty(HTMLImageElement.prototype, "src", {
    configurable: true,
    get() {
      return realSrc?.get?.call(this) ?? "";
    },
    set(value: string) {
      realSrc?.set?.call(this, value);
      for (const prop of ["width", "height", "naturalWidth", "naturalHeight", "offsetWidth", "offsetHeight"]) {
        Object.defineProperty(this, prop, { value: 100, configurable: true });
      }
      Object.defineProperty(this, "complete", { value: true, configurable: true });
      // React's onLoad listens via addEventListener, not the onload property.
      queueMicrotask(() => this.dispatchEvent(new Event("load")));
    },
  });

  Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
    return { x: 0, y: 0, width: 100, height: 100, top: 0, left: 0, right: 100, bottom: 100, toJSON() {} };
  };

  HTMLCanvasElement.prototype.getContext = function getContext(this: HTMLCanvasElement) {
    return { drawImage() {} } as unknown as CanvasRenderingContext2D;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tagging the stub so a re-run of this file doesn't double-wrap it
  (HTMLCanvasElement.prototype.getContext as any).toString = () => "[test-shim] function getContext";

  HTMLCanvasElement.prototype.toBlob = function toBlob(callback: BlobCallback, type?: string) {
    callback(new Blob([new Uint8Array(100)], { type: type ?? "image/png" }));
  };
}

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
