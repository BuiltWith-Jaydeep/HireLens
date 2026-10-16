// The health check (B15b): asks every AI key one tiny question and logs in to
// every mail account without sending, then tells the super-admin.
//
//   • once a week by itself, with the daily sweep ("auto");
//   • whenever the super-admin presses "Run check now" ("manual").
//
// Every run leaves an in-app notice and the full result on /super/health. An
// email goes out ONLY from the weekly run and ONLY when there is a shortage:
// half or fewer of the Gemini keys, or of the mail accounts, are working
// (owner decision 2026-10-04) — one broken key among many working ones is not
// worth an email, and the button never sends one.
//
// A key never leaves the server: the report holds its fingerprint, its last 4
// characters and the provider's short error word.
import nodemailer from "nodemailer";
import type { AiProvider, HealthReport, HealthState, HealthStatus } from "@shared/types/index.js";
import { config } from "../config.js";
import { loadAiPool, forgetAiPool } from "../lib/aiKeys.js";
import { prisma } from "../lib/db.js";
import { emailSenders, pausedSenders, sendEmail, withEmailOutbox } from "../lib/email.js";
import { HttpError } from "../lib/errors.js";
import { reportError } from "../lib/monitoring.js";
import { notifyMany } from "../lib/notify.js";
import { spend, type LimitRule } from "../lib/rateLimit.js";

export const HEALTH_EVERY_DAYS = 7;
const REPORT_KEY = "healthReport";
const AUTO_AT_KEY = "healthAutoAt";
const PROBE_TIMEOUT_MS = 15_000;
const RUN_RULE: LimitRule = { limit: 1, windowMs: 60_000, lockMs: 60_000 };

export interface Probe {
  state: HealthState;
  detail: string;
}
export interface HealthProbes {
  ai(provider: AiProvider, key: string): Promise<Probe>;
  /** `index` is the account's place in the sending pool. */
  mail(index: number): Promise<{ ok: boolean; detail: string }>;
}

/** The provider's short error word — a fixed word of theirs, never our text or a key. */
function errorWord(body: unknown): string {
  const error = (body as { error?: { code?: unknown; status?: unknown } } | null)?.error;
  const word = typeof error?.status === "string" ? error.status : typeof error?.code === "string" ? error.code : "";
  return /^[\w.-]{1,40}$/.test(word) ? ` ${word}` : "";
}

const QUESTION = 'Reply with the JSON object {"ok":true}';

const realProbes: HealthProbes = {
  async ai(provider, key) {
    try {
      const signal = AbortSignal.timeout(PROBE_TIMEOUT_MS);
      const res =
        provider === "gemini"
          ? await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.ai.models.gemini)}:generateContent`, {
              method: "POST",
              headers: { "content-type": "application/json", "x-goog-api-key": key },
              body: JSON.stringify({ contents: [{ parts: [{ text: QUESTION }] }], generationConfig: { responseMimeType: "application/json", maxOutputTokens: 20 } }),
              signal,
            })
          : await fetch("https://api.groq.com/openai/v1/chat/completions", {
              method: "POST",
              headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
              body: JSON.stringify({
                model: config.ai.models.groq,
                messages: [{ role: "user", content: QUESTION }],
                response_format: { type: "json_object" },
                max_completion_tokens: 300,
              }),
              signal,
            });
      if (res.ok) return { state: "working", detail: "Answered." };
      const word = errorWord(await res.json().catch(() => null));
      if (res.status === 429) return { state: "used-up", detail: `Out of quota (429${word}). It comes back by itself.` };
      return { state: "broken", detail: `Refused (${res.status}${word}).` };
    } catch (err) {
      const late = (err as { name?: string }).name === "TimeoutError";
      return { state: "broken", detail: late ? "No answer in 15 seconds." : "The provider could not be reached." };
    }
  },
  async mail(index) {
    if (config.email.provider === "resend") {
      try {
        const res = await fetch("https://api.resend.com/domains", {
          headers: { Authorization: `Bearer ${config.email.resendApiKey}` },
          signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        });
        return res.ok ? { ok: true, detail: "The key was accepted." } : { ok: false, detail: `Refused (${res.status}).` };
      } catch {
        return { ok: false, detail: "Resend could not be reached." };
      }
    }
    const account = config.email.senders[index];
    if (!account) return { ok: false, detail: "This account is not set on the server." };
    const line = nodemailer.createTransport({
      service: "gmail",
      auth: { user: account.user, pass: account.pass },
      connectionTimeout: PROBE_TIMEOUT_MS,
      greetingTimeout: PROBE_TIMEOUT_MS,
    });
    try {
      await line.verify();
      return { ok: true, detail: "Logged in." };
    } catch (err) {
      const e = err as { code?: unknown; responseCode?: unknown };
      const code = typeof e.responseCode === "number" ? ` ${e.responseCode}` : "";
      const word = typeof e.code === "string" && /^[\w.-]{1,40}$/.test(e.code) ? e.code : "error";
      return { ok: false, detail: `Login failed (${word}${code}).` };
    } finally {
      line.close();
    }
  },
};

/** In a test run nothing reaches a provider or a mail server: everything "works" unless a test says otherwise. */
const testProbes: HealthProbes = {
  ai: async () => ({ state: "working", detail: "Answered." }),
  mail: async () => ({ ok: true, detail: "Logged in." }),
};
let probes: HealthProbes = config.isTest ? testProbes : realProbes;
export function setHealthProbes(fake: Partial<HealthProbes> | null): void {
  probes = { ...(config.isTest ? testProbes : realProbes), ...fake };
}

/** One key, asked once — also used before a key is saved. */
export const probeAiKey = (provider: AiProvider, key: string): Promise<Probe> => probes.ai(provider, key);

const superAdmins = () => prisma.user.findMany({ where: { role: "superadmin", status: "active", deletedAt: null }, select: { id: true, email: true, name: true } });

const save = (key: string, value: unknown) =>
  prisma.platformSetting.upsert({ where: { key }, create: { key, value: value as object }, update: { value: value as object } });

/** Half or fewer working is a shortage; nothing to count is none — except Gemini, which the platform can't score without. */
const short = (working: number, total: number) => total > 0 && working * 2 <= total;

export async function runHealthCheck(by: HealthReport["by"]): Promise<HealthReport> {
  forgetAiPool();
  const pool = await loadAiPool();
  const ai: HealthReport["ai"] = [];
  for (const k of pool) {
    const base = { id: k.id, provider: k.provider, source: k.source, last4: k.last4 };
    if (k.disabled) {
      ai.push({ ...base, state: "off", detail: k.unreadable ? "Can't be read: KEYS_SECRET changed since it was saved. Remove it and add it again." : "Switched off.", ms: 0 });
      continue;
    }
    const started = Date.now();
    const probe = await probes.ai(k.provider, k.key);
    ai.push({ ...base, ...probe, ms: Date.now() - started });
  }

  const paused = await pausedSenders();
  const mail: HealthReport["mail"] = await Promise.all(
    emailSenders().map(async (address, index) => {
      if (paused.has(address)) return { address, state: "paused" as const, detail: "Paused by you." };
      const probe = await probes.mail(index);
      return { address, state: probe.ok ? ("working" as const) : ("broken" as const), detail: probe.detail };
    })
  );

  const on = (provider: AiProvider) => ai.filter((k) => k.provider === provider && k.state !== "off");
  const working = (rows: { state: string }[]) => rows.filter((r) => r.state === "working").length;
  const gemini = on("gemini");
  const groq = on("groq");
  const accounts = mail.filter((m) => m.state !== "paused");
  const shortage = { ai: gemini.length === 0 || short(working(gemini), gemini.length), mail: short(working(accounts), accounts.length) };
  const emailed = by === "auto" && (shortage.ai || shortage.mail);
  const report: HealthReport = { ranAt: new Date().toISOString(), by, ai, mail, shortage, emailed };

  const line = [
    `${working(gemini)} of ${gemini.length} Gemini keys`,
    ...(groq.length > 0 ? [`${working(groq)} of ${groq.length} Groq keys`] : []),
    `${working(accounts)} of ${accounts.length} mail accounts`,
  ];
  const summary = `${line.slice(0, -1).join(", ")} and ${line.at(-1)} are working.`;
  const nothingSends = accounts.length > 0 && working(accounts) === 0;
  const warning = nothingSends
    ? " URGENT: no mail account can send, so no email reaches anyone."
    : shortage.ai || shortage.mail
      ? " Too few are working."
      : "";

  const admins = await superAdmins();
  await withEmailOutbox(async () => {
    await prisma.$transaction(async (tx) => {
      await tx.platformSetting.upsert({ where: { key: REPORT_KEY }, create: { key: REPORT_KEY, value: report as object }, update: { value: report as object } });
      if (admins.length > 0) {
        await notifyMany(tx, admins.map((a) => ({ userId: a.id, kind: "platform" as const, message: `${by === "auto" ? "Weekly check" : "Check"}: ${summary}${warning}`, href: "/super/health" })));
      }
      if (!emailed) return;
      const count = (rows: { state: string }[], state: string) => String(rows.filter((r) => r.state === state).length);
      for (const admin of admins) {
        await sendEmail(tx, {
          to: admin.email,
          kind: "health-report",
          audience: "superadmin",
          name: admin.name.split(" ")[0] ?? admin.name,
          subject: shortage.ai ? `HireLens check: ${working(gemini)} of ${gemini.length} Gemini keys are working` : `HireLens check: ${working(accounts)} of ${accounts.length} mail accounts are working`,
          text: `This week's check found too few working ${shortage.ai && shortage.mail ? "AI keys and mail accounts" : shortage.ai ? "AI keys" : "mail accounts"}.\n\n${summary}\n\nA key that is used up comes back by itself; a broken one needs you. You get this email only when half or fewer are working.`,
          table: {
            title: "What the check found",
            rows: [
              { label: "Gemini keys working", value: `${working(gemini)} of ${gemini.length}` },
              { label: "Gemini keys used up", value: count(gemini, "used-up") },
              { label: "Gemini keys broken", value: count(gemini, "broken") },
              ...(groq.length > 0 ? [{ label: "Groq keys working", value: `${working(groq)} of ${groq.length}` }] : []),
              { label: "Mail accounts working", value: `${working(accounts)} of ${accounts.length}` },
            ],
          },
          cta: { label: "Open the health page", path: "/super/health" },
        });
      }
    });
  });
  if (by === "auto") await save(AUTO_AT_KEY, report.ranAt);
  return report;
}

async function lastAutoAt(): Promise<Date | null> {
  const row = await prisma.platformSetting.findUnique({ where: { key: AUTO_AT_KEY } });
  const at = typeof row?.value === "string" ? new Date(row.value) : null;
  return at && !Number.isNaN(at.getTime()) ? at : null;
}

/** The daily sweep: run the weekly check when the last one is a week old. Never fails the sweep. */
export async function sweepHealth(now: Date): Promise<boolean> {
  try {
    const last = await lastAutoAt();
    // An hour of slack, so a cron that fires a little early still counts as "a week later".
    if (last && now.getTime() - last.getTime() < HEALTH_EVERY_DAYS * 86_400_000 - 3_600_000) return false;
    await runHealthCheck("auto");
    return true;
  } catch (err) {
    console.error(`[health] the weekly check did not run: ${err instanceof Error ? err.name : "unknown error"}`);
    reportError(err, { sweep: "health" });
    return false;
  }
}

/** GET /api/super/health */
export async function getHealthStatus(): Promise<HealthStatus> {
  const [row, last] = await Promise.all([prisma.platformSetting.findUnique({ where: { key: REPORT_KEY } }), lastAutoAt()]);
  const report = row?.value && typeof row.value === "object" && !Array.isArray(row.value) ? (row.value as unknown as HealthReport) : null;
  return { report, nextAutoAt: last ? new Date(last.getTime() + HEALTH_EVERY_DAYS * 86_400_000).toISOString() : null };
}

/** POST /api/super/health/run — the button: a notice and the result, never an email. */
export async function runHealthCheckNow(): Promise<HealthStatus> {
  await spend([["health:run", RUN_RULE]], () => new HttpError(429, "A check has just run.", "Wait a minute, then run it again."));
  await runHealthCheck("manual");
  return getHealthStatus();
}
