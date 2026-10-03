// The tunable rules of the PlatformSetting table (signup-and-approval-flow.md
// §13). A missing or damaged row falls back to the seeded default, so a bad
// value can never switch a limit off.
import { BASE_SETTINGS } from "@shared/demo/baseData.js";
import type { PlatformSettings } from "@shared/types/index.js";
import { prisma } from "./db.js";

export async function getSettings(): Promise<PlatformSettings> {
  const keys = Object.keys(BASE_SETTINGS) as (keyof PlatformSettings)[];
  const rows = await prisma.platformSetting.findMany({ where: { key: { in: keys } } });
  const settings = { ...BASE_SETTINGS };
  for (const row of rows) {
    const value = row.value;
    if (typeof value === "number" && Number.isInteger(value) && value > 0) {
      settings[row.key as keyof PlatformSettings] = value;
    }
  }
  return settings;
}
