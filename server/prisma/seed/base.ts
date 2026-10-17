// BASE seed — runs in EVERY environment, production included (phases.md B3):
// the super-admin, industries, the 8 global pipeline templates, platform
// settings, the matching lookups and the hidden gate's counter row.
//
// Idempotent and ADD-ONLY (owner decision): rows that already exist are never
// overwritten, so a super-admin's later edits (a renamed industry, an edited
// global template, a changed setting) survive a re-run. The one exception is
// the super-admin's own email and name, which always follow SUPERADMIN_EMAIL /
// SUPERADMIN_NAME. (A deleted global template comes back on a re-run.)
import {
  BASE_INDUSTRIES,
  BASE_LOOKUPS,
  BASE_SETTINGS,
  GLOBAL_TEMPLATES,
  SUPERADMIN_ID,
} from "@shared/demo/baseData.js";
import type { PrismaClient } from "../../src/generated/prisma/client.js";
import type { NodeEnv } from "./env.js";
import { ENVIRONMENT_KEY } from "./guard.js";

export interface SuperadminIdentity {
  email: string;
  name: string;
}

/** Local-dev fallback (phases.md owner decision). Never used in production. */
export const DEV_SUPERADMIN: SuperadminIdentity = { email: "rhea@hirelens.app", name: "Rhea Menon" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The seeded super-admin: SUPERADMIN_EMAIL + SUPERADMIN_NAME, the dev
 *  fallback outside production, and a refusal in production without them. */
export function resolveSuperadmin(env: Record<string, string | undefined>, nodeEnv: NodeEnv): SuperadminIdentity {
  const email = env.SUPERADMIN_EMAIL?.trim().toLowerCase() || undefined;
  const name = env.SUPERADMIN_NAME?.trim() || undefined;
  if (nodeEnv === "production" && (!email || !name)) {
    throw new Error(
      "Refusing to seed production without SUPERADMIN_EMAIL and SUPERADMIN_NAME — set both (docs/env-setup.md)."
    );
  }
  const identity = { email: email ?? DEV_SUPERADMIN.email, name: name ?? DEV_SUPERADMIN.name };
  if (!EMAIL.test(identity.email)) throw new Error(`SUPERADMIN_EMAIL "${identity.email}" isn't a valid email address.`);
  if (identity.name.length < 2) throw new Error("SUPERADMIN_NAME must be at least 2 characters.");
  return identity;
}

export async function seedBase(
  prisma: PrismaClient,
  opts: { nodeEnv: NodeEnv; superadmin: SuperadminIdentity }
): Promise<void> {
  const now = new Date();
  await prisma.$transaction(
    async (tx) => {
      // The super-admin first: global templates refer to it. No password —
      // the hidden gate is its only door (B8).
      try {
        await tx.user.upsert({
          where: { id: SUPERADMIN_ID },
          create: {
            id: SUPERADMIN_ID,
            name: opts.superadmin.name,
            email: opts.superadmin.email,
            passwordHash: null,
            role: "superadmin",
            status: "active",
            companyId: null,
            emailVerifiedAt: now,
          },
          update: { name: opts.superadmin.name, email: opts.superadmin.email },
        });
      } catch (err) {
        if ((err as { code?: string }).code === "P2002") {
          throw new Error(
            `SUPERADMIN_EMAIL ${opts.superadmin.email} already belongs to another account — use a different address.`,
            { cause: err }
          );
        }
        throw err;
      }

      await tx.industry.createMany({
        data: BASE_INDUSTRIES.map(([id, name], order) => ({ id, name, nameKey: name.toLowerCase(), order })),
        skipDuplicates: true,
      });

      await tx.pipelineTemplate.createMany({
        data: GLOBAL_TEMPLATES.map((t) => ({
          id: t.id,
          name: t.name,
          nameKey: t.name.toLowerCase(),
          description: t.description,
          stages: [...t.stages],
          examStages: [...(t.examStages ?? [])],
          scope: "global" as const,
          companyId: null,
          createdById: SUPERADMIN_ID,
          isDefault: t.isDefault === true,
        })),
        skipDuplicates: true,
      });

      await tx.platformSetting.createMany({
        data: Object.entries(BASE_SETTINGS).map(([key, value]) => ({ key, value })),
        skipDuplicates: true,
      });

      const rows = (values: readonly string[]) => values.map((value) => ({ value }));
      await tx.sharedHost.createMany({ data: rows(BASE_LOOKUPS.sharedHosts), skipDuplicates: true });
      await tx.secondLevelSuffix.createMany({ data: rows(BASE_LOOKUPS.secondLevelSuffixes), skipDuplicates: true });
      await tx.companyNameStopword.createMany({ data: rows(BASE_LOOKUPS.nameStopwords), skipDuplicates: true });
      await tx.freeEmailDomain.createMany({ data: rows(BASE_LOOKUPS.freeEmailDomains), skipDuplicates: true });

      await tx.superadminGate.createMany({ data: [{ id: 1 }], skipDuplicates: true });

      // Mark a production database so destructive tooling refuses it (guard.ts).
      if (opts.nodeEnv === "production") {
        await tx.platformSetting.createMany({
          data: [{ key: ENVIRONMENT_KEY, value: "production" }],
          skipDuplicates: true,
        });
      }
    },
    { timeout: 60_000, maxWait: 20_000 }
  );
}
