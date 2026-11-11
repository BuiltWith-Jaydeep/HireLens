// Barrel for the API adapter layer: one function per server endpoint.
// Pages import from here (or from the hooks), never `fetch` on their own.

export * from "./client";
export * from "./jobs";
export * from "./applications";
export * from "./evaluations";
export * from "./exams";
export * from "./notifications";
export * from "./emailUpdates";
export * from "./analytics";
export * from "./users";
export * from "./auth";
export * from "./upload";
export * from "./access";
export * from "./companies";
export * from "./superadmin";
export * from "./templates";
export * from "./audit";
export * from "./search";
export * from "./contact";
