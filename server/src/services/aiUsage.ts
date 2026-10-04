// The super-admin's AI usage screen (phases.md B13): how much of the day's
// budget is used, which keys are working, what is waiting for the nightly
// retry, and the two limits the super-admin sets. Counts and key POSITIONS
// only — never a key, a resume, a score or a candidate.
//
// B15b: the super-admin can add, switch off and remove keys here. A key that
// was added is sealed in the AiKey table and is never sent back — the screen
// gets its fingerprint and its last 4 characters.
import { istDay, trendDays } from "@shared/analytics.js";
import type { AiKeyInfo, AiSearchSettings, AiSettings, AiUsage } from "@shared/types/index.js";
import { AI_KEYS_MAX, type AiKeyAddBody, type AiSettingsBody } from "@shared/validation/platform.js";
import type { AiSearchSettingsBody } from "@shared/validation/search.js";
import { config } from "../config.js";
import { aiDays, aiKeyDay, aiKeyStates, embedState } from "../lib/ai.js";
import { fingerprint, forgetAiPool, loadAiPool } from "../lib/aiKeys.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import { HttpError } from "../lib/errors.js";
import { canSeal, seal } from "../lib/secretBox.js";
import { getSettings } from "../lib/settings.js";
import type { Actor } from "../middleware/requireAuth.js";
import { waitingEmbeddings } from "./embeddings.js";
import { probeAiKey } from "./health.js";
import { waitingScores } from "./scoring.js";

const HISTORY_DAYS = 7;

const PROVIDER_NAME = { gemini: "Gemini", groq: "Groq" } as const;

/** The keys in the order they are tried, then the ones that are switched off. */
async function keyList(day: string): Promise<AiKeyInfo[]> {
  const [states, pool] = await Promise.all([aiKeyStates(), loadAiPool()]);
  const known = new Map(pool.map((k) => [k.id, k]));
  const active = states.map((k) => ({ ...k, id: fingerprint(k.key) }));
  const off = pool.filter((k) => k.disabled);
  const counts = await aiKeyDay(day, [...active.map((k) => k.id), ...off.map((k) => k.id)]);
  return [
    ...active.map((k) => ({
      id: k.id,
      position: k.position,
      provider: k.provider,
      source: known.get(k.id)?.source ?? ("env" as const),
      last4: k.key.slice(-4),
      state: k.until ? ("resting" as const) : ("working" as const),
      until: k.until?.toISOString() ?? null,
      ...counts.get(k.id)!,
    })),
    ...off.map((k, i) => ({
      id: k.id,
      position: active.length + i + 1,
      provider: k.provider,
      source: k.source,
      last4: k.last4,
      state: "off" as const,
      until: null,
      ...counts.get(k.id)!,
    })),
  ];
}

/** POST /api/super/ai/keys — asked once before it is saved, so a mistyped key never joins the pool. */
export async function addAiKey(actor: Actor, input: AiKeyAddBody): Promise<AiUsage> {
  if (!canSeal()) {
    throw new HttpError(503, "Keys can't be added from the app on this server.", "Set KEYS_SECRET in the server's environment, or add the key there.");
  }
  forgetAiPool();
  const pool = await loadAiPool();
  const id = fingerprint(input.key);
  if (pool.some((k) => k.id === id)) throw new HttpError(409, "That key is already in the pool.", "Paste a different key.");
  if (pool.filter((k) => k.source === "app").length >= AI_KEYS_MAX) {
    throw new HttpError(409, `The app can hold ${AI_KEYS_MAX} keys.`, "Remove one you no longer use.");
  }
  const probe = await probeAiKey(input.provider, input.key);
  if (probe.state === "broken") {
    throw new HttpError(400, `${PROVIDER_NAME[input.provider]} did not accept that key. ${probe.detail}`, "Check that you copied the whole key and chose the right provider.");
  }
  const last4 = input.key.slice(-4);
  await prisma.$transaction(async (tx) => {
    // An environment key that was switched off and later left the environment may have left its switch behind.
    await tx.aiKey.deleteMany({ where: { fingerprint: id } });
    await tx.aiKey.create({ data: { fingerprint: id, provider: input.provider, secret: seal(input.key), last4 } });
    await audit(tx, actor.user, {
      companyId: null,
      action: "aikey.added",
      targetType: "setting",
      targetId: id,
      summary: `Added a ${PROVIDER_NAME[input.provider]} key ending in ${last4}.`,
    });
  });
  forgetAiPool();
  return getAiUsage();
}

/** PATCH /api/super/ai/keys/:id — a key that is off is never asked. */
export async function switchAiKey(actor: Actor, id: string, disabled: boolean): Promise<AiUsage> {
  forgetAiPool();
  const key = (await loadAiPool()).find((k) => k.id === id);
  if (!key) throw new HttpError(404, "We couldn't find that key.", "Refresh the page.");
  if (key.unreadable) throw new HttpError(409, "That key can't be read any more.", "Remove it and add it again.");
  if (key.disabled !== disabled) {
    await prisma.$transaction(async (tx) => {
      if (key.source === "app") await tx.aiKey.update({ where: { fingerprint: id }, data: { disabled } });
      else if (disabled) await tx.aiKey.create({ data: { fingerprint: id, provider: key.provider, secret: null, last4: key.last4, disabled: true } });
      else await tx.aiKey.deleteMany({ where: { fingerprint: id, secret: null } });
      await audit(tx, actor.user, {
        companyId: null,
        action: "aikey.switched",
        targetType: "setting",
        targetId: id,
        summary: `Switched the ${PROVIDER_NAME[key.provider]} key ending in ${key.last4} ${disabled ? "off" : "on"}.`,
      });
    });
    forgetAiPool();
  }
  return getAiUsage();
}

/** DELETE /api/super/ai/keys/:id — only a key that was added from the app. */
export async function removeAiKey(actor: Actor, id: string): Promise<AiUsage> {
  forgetAiPool();
  const key = (await loadAiPool()).find((k) => k.id === id);
  if (!key) throw new HttpError(404, "We couldn't find that key.", "Refresh the page.");
  if (key.source === "env") {
    throw new HttpError(409, "That key is set in the server's environment.", "Switch it off here, or remove it from the environment.");
  }
  await prisma.$transaction(async (tx) => {
    await tx.aiKey.delete({ where: { fingerprint: id } });
    await audit(tx, actor.user, {
      companyId: null,
      action: "aikey.removed",
      targetType: "setting",
      targetId: id,
      summary: `Removed the ${PROVIDER_NAME[key.provider]} key ending in ${key.last4}.`,
    });
  });
  forgetAiPool();
  return getAiUsage();
}

/** GET /api/super/ai */
export async function getAiUsage(): Promise<AiUsage> {
  const days = trendDays(HISTORY_DAYS);
  const [counts, keys, waiting, settings, embeds, unread] = await Promise.all([
    aiDays(days.map((d) => d.key)),
    keyList(istDay(Date.now())),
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
    keys,
    canAddKeys: canSeal(),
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
