// The super-admin's matching lists and timers (phases.md B17).
//
// Lists: shared website hosts, words ignored in company names, free email
// providers. Every company stores keys worked out FROM the first two
// (`domainKey`, `sharedHost`, `nameKey`), so an edit recomputes them for every
// company in the same transaction — and is refused when it would make two
// companies look the same (owner decision 2026-10-08). The free-email list
// only feeds a reviewer's flag, so it changes nothing that is stored.
//
// Timers: the eight PlatformSetting values of signup-and-approval-flow.md §13.
// The AI limits are set on /super/ai and are not touched here.
import { companyNameKey, parseWebUrl, websiteKey } from "@shared/company/normalize.js";
import {
  LOOKUP_LISTS,
  TIMER_SETTING_KEYS,
  type EditableLookups,
  type LookupList,
  type MatchingLookups,
  type TimerSettings,
} from "@shared/types/index.js";
import { LOOKUP_LIST_MAX, type TimerSettingsBody } from "@shared/validation/platform.js";
import type { Db } from "../lib/accounts.js";
import { audit } from "../lib/audit.js";
import { prisma } from "../lib/db.js";
import { HttpError } from "../lib/errors.js";
import { getSettings } from "../lib/settings.js";
import type { Actor } from "../middleware/requireAuth.js";
import { loadLookups } from "./signup.js";

const LIST_NAME: Record<LookupList, string> = {
  sharedHosts: "shared website hosts",
  nameStopwords: "ignored company-name words",
  freeEmailDomains: "free email providers",
};

const bad = (message: string, action: string) => new HttpError(400, message, action);

/** What the screen shows: the three lists, sorted. */
function editable(lookups: MatchingLookups): EditableLookups {
  const sorted = (values: string[]) => [...values].sort((a, b) => a.localeCompare(b));
  return {
    sharedHosts: sorted(lookups.sharedHosts),
    nameStopwords: sorted(lookups.nameStopwords),
    freeEmailDomains: sorted(lookups.freeEmailDomains),
  };
}

/** GET /api/super/lookups */
export async function getLookups(): Promise<EditableLookups> {
  return editable(await loadLookups());
}

/**
 * The value as it is stored. A host may be pasted as a full address
 * ("https://www.Wixsite.com/x" → "wixsite.com"); a name word is one word of
 * letters and digits, the way `companyNameKey` splits a name.
 */
function clean(list: LookupList, typed: string): string {
  const value = typed.trim().toLowerCase();
  if (!value) throw bad("Type a value first.", "Enter it, then add it.");
  if (list === "nameStopwords") {
    if (!/^[a-z0-9]{1,40}$/.test(value)) {
      throw bad("An ignored word is one word of letters or digits.", 'Type a single word, for example "holdings".');
    }
    return value;
  }
  const host = (parseWebUrl(value.includes("@") ? value.slice(value.lastIndexOf("@") + 1) : value)?.hostname ?? "")
    .toLowerCase()
    .replace(/^www\./, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || host.length > 100) {
    throw bad("That doesn't look like a domain.", 'Type a domain such as "example.com".');
  }
  return host;
}

function table(db: Db, list: LookupList) {
  const tables = {
    sharedHosts: db.sharedHost,
    nameStopwords: db.companyNameStopword,
    freeEmailDomains: db.freeEmailDomain,
  };
  // The three delegates share the one-column shape; TypeScript can't see it.
  return tables[list] as unknown as {
    create(args: { data: { value: string } }): Promise<unknown>;
    deleteMany(args: { where: { value: string } }): Promise<{ count: number }>;
  };
}

/** Companies whose website holds its place: a rejected one has given it up. */
const LIVE = ["pending", "active", "disabled"] as const;

/**
 * Recompute every company's stored keys under `next`, refusing when the edit
 * would make two live companies share a website key, or share a name key they
 * didn't share before. Returns how many companies changed.
 */
async function rekeyCompanies(tx: Db, before: MatchingLookups, next: MatchingLookups): Promise<number> {
  const companies = await tx.company.findMany({
    select: { id: true, name: true, website: true, domainKey: true, sharedHost: true, nameKey: true, status: true },
  });
  const rekeyed = companies.map((c) => {
    const site = websiteKey(c.website, next);
    return {
      ...c,
      live: (LIVE as readonly string[]).includes(c.status),
      newDomainKey: site?.key ?? c.domainKey,
      newSharedHost: site?.sharedHost ?? c.sharedHost,
      newNameKey: companyNameKey(c.name, next.nameStopwords),
      oldNameKey: companyNameKey(c.name, before.nameStopwords),
    };
  });

  const clash = (a: (typeof rekeyed)[number], b: (typeof rekeyed)[number], what: string) =>
    new HttpError(
      409,
      `This change would make ${a.name} and ${b.name} look like the same company (${what}).`,
      "Nothing was changed. Leave the list as it is, or sort the two companies out first."
    );

  const live = rekeyed.filter((c) => c.live);
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i]!;
      const b = live[j]!;
      if (a.newDomainKey === b.newDomainKey) throw clash(a, b, `the same website key, ${a.newDomainKey}`);
      // Two companies that already shared a name are left alone: only a NEW pair is a clash.
      if (a.newNameKey === b.newNameKey && a.oldNameKey !== b.oldNameKey) {
        throw clash(a, b, `the same name once the ignored words are dropped, "${a.newNameKey}"`);
      }
    }
  }

  const changed = rekeyed.filter(
    (c) => c.newDomainKey !== c.domainKey || c.newSharedHost !== c.sharedHost || c.newNameKey !== c.nameKey
  );
  for (const c of changed) {
    await tx.company.update({
      where: { id: c.id },
      data: { domainKey: c.newDomainKey, sharedHost: c.newSharedHost, nameKey: c.newNameKey },
    });
  }
  return changed.length;
}

export interface LookupsChanged extends EditableLookups {
  /** Companies whose stored keys were recomputed by this edit. */
  companiesUpdated: number;
}

async function changeList(actor: Actor, list: LookupList, typed: string, adding: boolean): Promise<LookupsChanged> {
  if (!(LOOKUP_LISTS as readonly string[]).includes(list)) throw new HttpError(404, "We don't know that list.");
  const value = clean(list, typed);
  const before = await loadLookups();
  const has = before[list].includes(value);
  if (adding && has) throw new HttpError(409, `"${value}" is already in the list.`, "Nothing to add.");
  if (!adding && !has) throw new HttpError(404, `"${value}" is not in the list.`, "Refresh the page.");
  if (adding && before[list].length >= LOOKUP_LIST_MAX) {
    throw bad(`A list can hold at most ${LOOKUP_LIST_MAX} values.`, "Remove one you no longer need first.");
  }
  const next: MatchingLookups = {
    ...before,
    [list]: adding ? [...before[list], value] : before[list].filter((v) => v !== value),
  };

  let companiesUpdated = 0;
  try {
    await prisma.$transaction(async (tx) => {
      if (adding) await table(tx, list).create({ data: { value } });
      else await table(tx, list).deleteMany({ where: { value } });
      if (list !== "freeEmailDomains") companiesUpdated = await rekeyCompanies(tx, before, next);
      await audit(tx, actor.user, {
        companyId: null,
        action: adding ? "lookup.added" : "lookup.removed",
        targetType: "setting",
        targetId: list,
        summary: `${adding ? "Added" : "Removed"} "${value}" ${adding ? "to" : "from"} the ${LIST_NAME[list]}${
          companiesUpdated ? ` (${companiesUpdated} compan${companiesUpdated === 1 ? "y" : "ies"} re-keyed)` : ""
        }.`,
      });
    });
  } catch (err) {
    // Two edits at the same moment, or a key the clash check couldn't foresee.
    if ((err as { code?: string }).code === "P2002") {
      throw new HttpError(409, "The list changed while you were editing it.", "Refresh the page and try again.");
    }
    throw err;
  }
  return { ...editable(next), companiesUpdated };
}

/** POST /api/super/lookups/:list */
export const addLookup = (actor: Actor, list: LookupList, value: string) => changeList(actor, list, value, true);

/** DELETE /api/super/lookups/:list?value= */
export const removeLookup = (actor: Actor, list: LookupList, value: string) => changeList(actor, list, value, false);

// ------------------------------------------------------------------ timers ---

function timersOf(all: Awaited<ReturnType<typeof getSettings>>): TimerSettings {
  const out = {} as TimerSettings;
  for (const key of TIMER_SETTING_KEYS) out[key] = all[key];
  return out;
}

/** GET /api/super/settings */
export async function getTimerSettings(): Promise<TimerSettings> {
  return timersOf(await getSettings());
}

/** PATCH /api/super/settings — the body was checked by timerSettingsSchema. */
export async function updateTimerSettings(actor: Actor, input: TimerSettingsBody): Promise<TimerSettings> {
  const before = await getSettings();
  const changed = TIMER_SETTING_KEYS.filter((key) => before[key] !== input[key]);
  if (changed.length > 0) {
    await prisma.$transaction(async (tx) => {
      for (const key of changed) {
        await tx.platformSetting.upsert({ where: { key }, create: { key, value: input[key] }, update: { value: input[key] } });
      }
      await audit(tx, actor.user, {
        companyId: null,
        action: "settings.updated",
        targetType: "setting",
        targetId: "timers",
        summary: `Changed the timers: ${changed.map((key) => `${key} ${before[key]} → ${input[key]}`).join(", ")}.`,
      });
    });
  }
  return timersOf({ ...before, ...input });
}
