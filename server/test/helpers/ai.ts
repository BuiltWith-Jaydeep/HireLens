// Preloaded before every test file (bunfig.toml), after env.ts. Server tests
// never reach an AI provider: this stand-in answers instead. By default it is a
// model that always answers well (FAKE_GENERAL / FAKE_MATCH); a test that needs
// a failing key or an odd answer passes its own handler to `useFakeAi`.
import { setAiTransport, type AiCall, type AiKey, type AiResponse } from "../../src/lib/ai.js";

export const FAKE_GENERAL = {
  isResume: true,
  score: 72,
  feedback: ["Add numbers to your impact.", "Open with a two-line summary."],
};
export const FAKE_MATCH = {
  score: 64,
  feedback: ["Strong React experience.", "No testing experience shown."],
  summary: "A frontend developer with two years of React. A fair fit for this role.",
  strengths: ["React", "TypeScript"],
  gaps: ["Unit testing"],
};

/** Made-up keys: recognisable in a log or an error, useless anywhere else. */
export const TEST_AI_KEYS: AiKey[] = [
  { provider: "gemini", key: "TESTKEY-gemini-one-000000000000" },
  { provider: "gemini", key: "TESTKEY-gemini-two-000000000000" },
  { provider: "gemini", key: "TESTKEY-gemini-three-0000000000" },
  { provider: "gemini", key: "TESTKEY-gemini-four-00000000000" },
  { provider: "groq", key: "TESTKEY-groq-one-00000000000000" },
];

/** Which question a call asks: the match answer is the one with a summary. */
export const isMatch = (call: AiCall) => "summary" in (call.request.schema as { properties: object }).properties;
export const hasPdf = (call: AiCall) => call.request.parts.some((part) => "pdf" in part);

/** A provider's 200 answer carrying `json` (or any text, for the "not JSON" case). */
export function answer(call: AiCall, json: unknown): AiResponse {
  const text = typeof json === "string" ? json : JSON.stringify(json);
  return {
    status: 200,
    body: call.provider === "gemini" ? { candidates: [{ content: { parts: [{ text }] } }] } : { choices: [{ message: { content: text } }] },
  };
}

export const good = (call: AiCall) => answer(call, isMatch(call) ? FAKE_MATCH : FAKE_GENERAL);

/** Every call made since the last `useFakeAi`. */
export const aiCalls: AiCall[] = [];

export function useFakeAi(handler: (call: AiCall) => AiResponse | Promise<AiResponse> = good, pool: AiKey[] = TEST_AI_KEYS): void {
  aiCalls.length = 0;
  setAiTransport(async (call) => {
    aiCalls.push(call);
    return handler(call);
  }, pool);
}

useFakeAi();
