// Barrel for the mock API adapter layer.
// Pages import from here (or from the hooks), never from mockData directly.
// (internal.ts and views.ts are deliberately NOT exported — they are the
// "server side".)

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
export * from "./access";
export * from "./companies";
export * from "./superadmin";
export * from "./templates";
export * from "./audit";
