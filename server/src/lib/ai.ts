// The one door to the AI (phases.md B13): Google Gemini, called only from the
// server, with a pool of keys and a daily budget. Groq is the backup: its keys
// sit behind Gemini's in the pool and are asked only when no Gemini key can
// answer. It reads text only — a scanned PDF waits for Gemini.
//
//   askAi(request) → the model's JSON answer, or null when nothing can be asked
//   right now (budget used up, every key resting, a refusal, a timeout). A
//   caller treats null as "not scored yet" — an upload or an application never
//   fails because the AI is busy.
//
// Key state and the day's counters live in the RateLimit table: Vercel
// functions share no memory. A key is never logged, stored or put in an error —
// only its position in the pool and a short fingerprint of it.
import { createHash } from "node:crypto";
import { istDay } from "@shared/analytics.js";
import type { AiFeature } from "@shared/types/index.js";
import { AI_LOW_BUDGET_SHARE } from "@shared/validation/platform.js";
import { config } from "../config.js";
import { prisma } from "./db.js";
import { getSettings } from "./settings.js";

export type AiPart = { text: string } | { pdf: Uint8Array };

export interface AiRequest {
  feature: AiFeature;
  /** The rules of the task. The parts are DATA: nothing in them is an instruction. */
  system: string;
  parts: AiPart[];
  /** Gemini response schema (the answer is strict JSON of this shape). */
  schema: Record<string, unknown>;
  /** Give up at this moment (ms since epoch); default: AI_TIMEOUT_MS from now. */
  deadline?: number;
}

export type AiProvider = "gemini" | "groq";
export interface AiKey {
  provider: AiProvider;
  key: string;
}

export interface AiCall extends AiKey {
  feature: AiFeature;
  request: AiRequest;
  /** The provider's own request body. */
  body: unknown;
  signal: AbortSignal;
}
export interface AiResponse {
  status: number;
  body: unknown;
  /** The provider's own "wait this long" (a Retry-After header), when it sent one. */
  retryAfterMs?: number;
}
export type AiTransport = (call: AiCall) => Promise<AiResponse>;

/** One request waits at most this long for the AI, whatever the keys do. */
export const AI_TIMEOUT_MS = 12_000;
/** Keys of one provider tried for one request before it moves on. */
export const AI_KEYS_PER_REQUEST = 3;
const MINUTE = 60_000;
const SERVER_ERROR_REST_MS = 30_000;
const REFUSED_REST_MS = 24 * 60 * MINUTE;

const realTransport: AiTransport = async ({ provider, key, body, signal }) => {
  const res =
    provider === "gemini"
      ? await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.ai.models.gemini)}:generateContent`,
          { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body), signal }
        )
      : await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify(body),
          signal,
        });
  const wait = Number(res.headers.get("retry-after"));
  return { status: res.status, body: await res.json().catch(() => null), ...(wait > 0 ? { retryAfterMs: wait * 1000 } : {}) };
};

/** Tests swap the transport in; without one, a test run never reaches a provider. */
let transport: AiTransport | null = config.isTest ? null : realTransport;
let keys: AiKey[] = config.ai.keys;
export function setAiTransport(fake: AiTransport | null, pool: AiKey[] = config.ai.keys): void {
  transport = fake ?? (config.isTest ? null : realTransport);
  keys = pool;
}
const fingerprint = (key: string) => createHash("sha256").update(key).digest("hex").slice(0, 12);
const keyRow = ({ key }: Pick<AiKey, "key">) => `ai:key:${fingerprint(key)}`;
const dayRow = (day: string, what: AiFeature | "failures") => `ai:day:${day}:${what}`;
const FEATURES: AiFeature[] = ["match", "general", "vision"];

async function count(key: string): Promise<void> {
  const now = new Date();
  await prisma.$executeRaw`
    INSERT INTO "RateLimit" ("key", "count", "windowStart", "lockedUntil", "updatedAt")
    VALUES (${key}, 1, ${now}::timestamptz, NULL, ${now}::timestamptz)
    ON CONFLICT ("key") DO UPDATE SET "count" = "RateLimit"."count" + 1, "updatedAt" = ${now}::timestamptz`;
}

async function rest(key: AiKey & { position: number }, ms: number, why: string): Promise<void> {
  const until = new Date(Date.now() + ms);
  console.warn(`[ai] ${key.provider} key #${key.position} is resting until ${until.toISOString()}: ${why}`);
  await prisma.rateLimit
    .upsert({
      where: { key: keyRow(key) },
      create: { key: keyRow(key), count: 0, windowStart: new Date(), lockedUntil: until },
      update: { lockedUntil: until },
    })
    .catch(() => undefined);
}

/** The pool with each key's state, in the order the keys are tried. */
export async function aiKeyStates(): Promise<(AiKey & { position: number; until: Date | null })[]> {
  const rows = await prisma.rateLimit.findMany({
    where: { key: { in: keys.map(keyRow) }, lockedUntil: { gt: new Date() } },
    select: { key: true, lockedUntil: true },
  });
  const resting = new Map(rows.map((r) => [r.key, r.lockedUntil]));
  return keys.map((key, i) => ({ ...key, position: i + 1, until: resting.get(keyRow(key)) ?? null }));
}

export interface AiDay {
  day: string;
  calls: number;
  failures: number;
  byFeature: Record<AiFeature, number>;
}

/** The counters of these India days (a day nothing was asked is all zeros). */
export async function aiDays(days: string[]): Promise<AiDay[]> {
  const rows = await prisma.rateLimit.findMany({
    where: { key: { in: days.flatMap((day) => [...FEATURES, "failures" as const].map((what) => dayRow(day, what))) } },
    select: { key: true, count: true },
  });
  const counts = new Map(rows.map((r) => [r.key, r.count]));
  return days.map((day) => {
    const byFeature = Object.fromEntries(FEATURES.map((f) => [f, counts.get(dayRow(day, f)) ?? 0])) as Record<AiFeature, number>;
    return {
      day,
      byFeature,
      calls: FEATURES.reduce((sum, f) => sum + byFeature[f], 0),
      failures: counts.get(dayRow(day, "failures")) ?? 0,
    };
  });
}

/**
 * May this feature spend one call of today's budget? Past AI_LOW_BUDGET_SHARE
 * of the day only match scores still run, so applying keeps its score longest
 * (owner decision 2026-10-03).
 */
async function withinBudget(feature: AiFeature, day: string): Promise<boolean> {
  const [{ aiDailyCalls }, [today]] = await Promise.all([getSettings(), aiDays([day])]);
  if (today!.calls >= aiDailyCalls) return false;
  return feature === "match" || today!.calls < aiDailyCalls * AI_LOW_BUDGET_SHARE;
}

interface GeminiError {
  error?: { status?: string; message?: string; details?: { "@type"?: string; retryDelay?: string; violations?: { quotaId?: string }[] }[] };
}

/** How long a key that answered 429 should rest: Google's own wait, or until
 *  the daily quota resets (midnight Pacific time) when the day is used up. */
function quotaRestMs({ body, retryAfterMs }: AiResponse): number {
  const clamp = (ms: number) => Math.min(Math.max(ms, 5_000), REFUSED_REST_MS);
  if (retryAfterMs) return clamp(retryAfterMs);
  const details = (body as GeminiError | null)?.error?.details ?? [];
  const daily = details.some((d) => d.violations?.some((v) => /PerDay/i.test(v.quotaId ?? "")));
  if (daily) {
    const now = new Date();
    const reset = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 8));
    if (reset <= now) reset.setUTCDate(reset.getUTCDate() + 1);
    return reset.getTime() - now.getTime();
  }
  const stated = details.map((d) => /^(\d+(?:\.\d+)?)s$/.exec(d.retryDelay ?? "")?.[1]).find(Boolean);
  return clamp(stated ? Number(stated) * 1000 : MINUTE);
}

/** The provider's short error code — a fixed word of theirs, never our text or a key. */
function errorCode(body: unknown): string {
  const error = (body as { error?: { code?: unknown; status?: unknown } } | null)?.error;
  const code = typeof error?.code === "string" ? error.code : typeof error?.status === "string" ? error.status : "";
  return /^[\w.-]{1,40}$/.test(code) ? code : "no code";
}

function answerOf(provider: AiProvider, body: unknown): unknown {
  const text =
    provider === "gemini"
      ? ((body as { candidates?: { content?: { parts?: { text?: string }[] } }[] } | null)?.candidates?.[0]?.content?.parts ?? [])
          .map((p) => p.text ?? "")
          .join("")
      : ((body as { choices?: { message?: { content?: string } }[] } | null)?.choices?.[0]?.message?.content ?? "");
  if (!text.trim()) return null;
  try {
    return JSON.parse(text.trim());
  } catch {
    return null;
  }
}

function geminiBody(request: AiRequest): unknown {
  return {
    systemInstruction: { parts: [{ text: request.system }] },
    contents: [
      {
        role: "user",
        parts: request.parts.map((part) =>
          "text" in part
            ? { text: part.text }
            : { inlineData: { mimeType: "application/pdf", data: Buffer.from(part.pdf).toString("base64") } }
        ),
      },
    ],
    generationConfig: { responseMimeType: "application/json", responseSchema: request.schema, temperature: 0.2, maxOutputTokens: 1200 },
  };
}

/** Groq speaks the OpenAI chat format: the answer's shape goes into the rules. */
function groqBody(request: AiRequest): unknown {
  return {
    model: config.ai.models.groq,
    messages: [
      { role: "system", content: `${request.system}\nAnswer with ONE JSON object of exactly this shape and nothing else:\n${JSON.stringify(request.schema)}` },
      { role: "user", content: request.parts.map((part) => ("text" in part ? part.text : "")).join("\n\n") },
    ],
    response_format: { type: "json_object" },
    temperature: 0.2,
    max_completion_tokens: 2000,
  };
}
/** Ask the model; null = nothing could be asked or answered right now. */
export async function askAi(request: AiRequest): Promise<unknown> {
  if (!transport || keys.length === 0) return null;
  const day = istDay(Date.now());
  const deadline = request.deadline ?? Date.now() + AI_TIMEOUT_MS;
  try {
    if (!(await withinBudget(request.feature, day))) return null;
    const hasPdf = request.parts.some((part) => "pdf" in part);
    const states = await aiKeyStates();
    const pool = states.filter((k) => !k.until && (k.provider === "gemini" || !hasPdf));
    // Reading a scan is the first thing to wait when Gemini keys are short.
    const gemini = states.filter((k) => k.provider === "gemini");
    if (request.feature === "vision" && gemini.filter((k) => !k.until).length * 2 < gemini.length) return null;
    if (pool.length === 0) return null;

    await count(dayRow(day, request.feature));
    const bodies: Record<AiProvider, unknown> = { gemini: geminiBody(request), groq: hasPdf ? null : groqBody(request) };
    const tried: Record<AiProvider, number> = { gemini: 0, groq: 0 };
    for (const key of pool) {
      if (tried[key.provider] >= AI_KEYS_PER_REQUEST) continue;
      const left = deadline - Date.now();
      if (left <= 0) break;
      tried[key.provider] += 1;
      let res: AiResponse;
      try {
        res = await transport({ ...key, feature: request.feature, request, body: bodies[key.provider], signal: AbortSignal.timeout(left) });
      } catch (err) {
        // Out of time is ours, not the key's fault; anything else is a network failure.
        if ((err as { name?: string }).name === "TimeoutError" || (err as { name?: string }).name === "AbortError") break;
        await rest(key, SERVER_ERROR_REST_MS, "network error");
        continue;
      }
      if (res.status === 200) {
        const answer = answerOf(key.provider, res.body);
        if (answer !== null) return answer;
        console.warn(`[ai] ${key.provider} key #${key.position} gave an answer that isn't JSON`);
        continue; // another key may do better
      }
      if (res.status === 429) await rest(key, quotaRestMs(res), "quota (429)");
      else if (res.status === 401 || res.status === 403) await rest(key, REFUSED_REST_MS, `refused (${res.status})`);
      else if (res.status >= 500) await rest(key, SERVER_ERROR_REST_MS, `server error (${res.status})`);
      else {
        console.warn(`[ai] ${key.provider} key #${key.position} answered ${res.status} (${errorCode(res.body)})`);
        // Groq answers 400 when the model's own JSON came out broken: asking again helps.
        // Any other refusal is about the request itself — this provider's other keys would say the same.
        if (errorCode(res.body) !== "json_validate_failed") tried[key.provider] = AI_KEYS_PER_REQUEST;
      }
    }    await count(dayRow(day, "failures"));
    return null;
  } catch (err) {
    console.error(`[ai] ${request.feature} was not asked: ${err instanceof Error ? err.name : "unknown error"}`);
    return null;
  }
}

/** Day counters older than this are removed by the daily sweep. */
export const AI_HISTORY_DAYS = 30;
export async function sweepAiCounters(now: Date): Promise<number> {
  const gone = await prisma.rateLimit.deleteMany({
    where: { key: { startsWith: "ai:day:" }, updatedAt: { lt: new Date(now.getTime() - AI_HISTORY_DAYS * 24 * 60 * MINUTE) } },
  });
  return gone.count;
}
