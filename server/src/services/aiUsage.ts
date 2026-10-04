// The super-admin's AI usage screen (phases.md B13): how much of the day's
// budget is used, which keys are working, what is waiting for the nightly
// retry, and the two limits the super-admin sets. Counts and key POSITIONS
// only — never a key, a resume, a score or a candidate.
import { istDay, trendDays } from "@shared/analytics.js";
import type { AiSearchSettings, AiSettings, AiUsage } from "@shared/types/index.js";
import type { AiSettingsBody } from "@shared/validation/platform.js";
import type { AiSearchSettingsBody } from "@shared/validation/search.js";
import { config } from "../config.js";
import { aiDays, aiKeyStates, embedState } from "../lib/ai.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import { getSettings } from "../lib/settings.js";
import type { Actor } from "../middleware/requireAuth.js";
import { waitingEmbeddings } from "./embeddings.js";
import { waitingScores } from "./scoring.js";

const HISTORY_DAYS = 7;

/** GET /api/super/ai */
export async function getAiUsage(): Promise<AiUsage> {
  const days = trendDays(HISTORY_DAYS);
  const [counts, keys, waiting, settings, embeds, unread] = await Promise.all([
    aiDays(days.map((d) => d.key)),
    aiKeyStates(),
    waitingScores(),
    getSettings(),
    embedState(),
    waitingEmbeddings(),
  ]);
  const today = counts[counts.length - 1]!;
  return {
    models: config.ai.models,
    day: istDay(Date.now()),
    calls: today.calls,
    failures: today.failures,
    byFeature: today.byFeature,
    history: counts.map((c, i) => ({ day: c.day, label: days[i]!.label, calls: c.calls, failures: c.failures })),
    keys: keys.map((k) => ({ position: k.position, provider: k.provider, state: k.until ? "resting" : "working", until: k.until?.toISOString() ?? null })),
    waiting,
    settings: { aiDailyCalls: settings.aiDailyCalls, aiResumeFilesPerDay: settings.aiResumeFilesPerDay },
    search: {
      model: config.ai.embedModel,
      calls: embeds.calls,
      failures: embeds.failures,
      byUse: embeds.byUse,
      keys: embeds.keys,
      waiting: unread,
      settings: { aiDailyEmbeds: settings.aiDailyEmbeds, aiSearchesPerHour: settings.aiSearchesPerHour },
    },
  };
}

/** PATCH /api/super/ai/settings — the body was checked by aiSettingsSchema. */
export async function updateAiSettings(actor: Actor, input: AiSettingsBody): Promise<AiSettings> {
  const before = await getSettings();
  const changed = (Object.keys(input) as (keyof AiSettingsBody)[]).filter((key) => before[key] !== input[key]);
  if (changed.length > 0) {
    await prisma.$transaction(async (tx) => {
      for (const key of changed) {
        await tx.platformSetting.upsert({ where: { key }, create: { key, value: input[key] }, update: { value: input[key] } });
      }
      await audit(tx, actor.user, {
        companyId: null,
        action: "settings.updated",
        targetType: "setting",
        targetId: "ai",
        summary: `Changed the AI limits: ${input.aiDailyCalls} calls a day, ${input.aiResumeFilesPerDay} resume files a day per candidate.`,
      });
    });
  }
  return { aiDailyCalls: input.aiDailyCalls, aiResumeFilesPerDay: input.aiResumeFilesPerDay };
}

/** PATCH /api/super/ai/search-settings — the body was checked by aiSearchSettingsSchema. */
export async function updateAiSearchSettings(actor: Actor, input: AiSearchSettingsBody): Promise<AiSearchSettings> {
  const before = await getSettings();
  const changed = (Object.keys(input) as (keyof AiSearchSettingsBody)[]).filter((key) => before[key] !== input[key]);
  if (changed.length > 0) {
    await prisma.$transaction(async (tx) => {
      for (const key of changed) {
        await tx.platformSetting.upsert({ where: { key }, create: { key, value: input[key] }, update: { value: input[key] } });
      }
      await audit(tx, actor.user, {
        companyId: null,
        action: "settings.updated",
        targetType: "setting",
        targetId: "ai-search",
        summary: `Changed the smart search limits: ${input.aiDailyEmbeds} embedding calls a day, ${input.aiSearchesPerHour} searches an hour per person.`,
      });
    });
  }
  return { aiDailyEmbeds: input.aiDailyEmbeds, aiSearchesPerHour: input.aiSearchesPerHour };
}
