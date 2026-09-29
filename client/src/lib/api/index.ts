// Barrel for the mock API adapter layer.
// Pages import from here (or from the hooks), never from mockData directly.
// (internal.ts is deliberately NOT exported — it is the "server side".)

export * from "./client";
export * from "./jobs";
export * from "./applications";
export * from "./evaluations";
export * from "./exams";
export * from "./notifications";
export * from "./analytics";
export * from "./users";
export * from "./auth";
export * from "./upload";
