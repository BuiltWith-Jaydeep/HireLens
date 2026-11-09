// /api/lookups — the dropdown lists the public signup forms need (B7).
import { Router } from "express";
import { ADMIN_DESIGNATIONS, COMPANY_SIZES, RECRUITER_DESIGNATIONS } from "@shared/types/index.js";
import { prisma } from "../lib/db.js";

export const lookupsRouter = Router();

// Public: industries come from the Industry table, the rest are fixed sets.
lookupsRouter.get("/signup", async (_req, res) => {
  const [industries, sharedHosts, secondLevelSuffixes] = await Promise.all([
    prisma.industry.findMany({ where: { active: true }, orderBy: { order: "asc" } }),
    prisma.sharedHost.findMany({ select: { value: true }, orderBy: { value: "asc" } }),
    prisma.secondLevelSuffix.findMany({ select: { value: true }, orderBy: { value: "asc" } }),
  ]);
  res.json({
    industries: industries.map((i) => ({
      id: i.id,
      name: i.name,
      active: i.active,
      order: i.order,
      createdAt: i.createdAt.toISOString(),
    })),
    companySizes: COMPANY_SIZES,
    adminDesignations: ADMIN_DESIGNATIONS,
    recruiterDesignations: RECRUITER_DESIGNATIONS,
    // For the live "we'll match you by …" line on the company signups (the same lists the server's matching uses).
    websiteLists: {
      sharedHosts: sharedHosts.map((r) => r.value),
      secondLevelSuffixes: secondLevelSuffixes.map((r) => r.value),
    },
  });
});
