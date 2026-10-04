// The platform's BASE data — what every environment starts with, production
// included (phases.md B3: industries, global templates, settings, lookups).
// No demo people, companies or jobs live here, so the production base seed
// can import this file without pulling in the demo world.
//
// Used by the server's base seed (server/prisma/seed/base.ts) and by the
// frontend mock (mockPlatform.ts), so both start from exactly the same rows.

import type { MatchingLookups, PlatformSettings } from "../types/index.js";

export const BASE_SETTINGS: PlatformSettings = {
  otpTtlMinutes: 10,
  otpResendSeconds: 60,
  otpMaxAttempts: 5,
  unverifiedTtlHours: 24,
  pendingTtlDays: 5,
  rejectCooldownHours: 24,
  superadminMaxAttempts: 3,
  superadminLockMinutes: 5,
  aiDailyCalls: 1000,
  aiResumeFilesPerDay: 5,
  aiDailyEmbeds: 1500,
  aiSearchesPerHour: 30,
};

export const BASE_LOOKUPS: MatchingLookups = {
  sharedHosts: [
    "sites.google.com",
    "wixsite.com",
    "github.io",
    "linktr.ee",
    "blogspot.com",
    "wordpress.com",
    "weebly.com",
    "notion.site",
    "vercel.app",
    "netlify.app",
    "carrd.co",
    "business.site",
    "godaddysites.com",
    "webflow.io",
    "framer.website",
    "myshopify.com",
    "mydukaan.io",
    "facebook.com",
    "instagram.com",
    "linkedin.com",
  ],
  secondLevelSuffixes: [
    "co.in", "org.in", "net.in", "firm.in", "gen.in", "ind.in", "ac.in", "edu.in", "gov.in", "res.in",
    "co.uk", "org.uk", "ac.uk", "com.au", "net.au", "org.au", "co.nz", "com.sg", "com.my", "co.za",
    "com.br", "co.jp",
  ],
  nameStopwords: [
    "pvt", "private", "ltd", "limited", "llp", "llc", "opc", "inc", "incorporated", "corp", "corporation",
    "co", "company", "the", "technologies", "technology", "tech", "solutions", "services", "india",
    "group", "enterprises", "industries", "international", "global",
  ],
  freeEmailDomains: [
    "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "outlook.com", "hotmail.com", "live.com",
    "rediffmail.com", "icloud.com", "proton.me", "protonmail.com", "aol.com", "zoho.com", "yandex.com",
    "gmx.com", "mail.com",
  ],
};

/** [id, name] in display order. */
export const BASE_INDUSTRIES: readonly (readonly [id: string, name: string])[] = [
  ["it-software", "IT & Software"],
  ["retail-fashion", "Retail & Fashion"],
  ["food-beverage", "Food & Beverage"],
  ["hospitality", "Hospitality & Travel"],
  ["healthcare", "Healthcare & Clinics"],
  ["education", "Education & Training"],
  ["manufacturing", "Manufacturing"],
  ["construction", "Construction & Real Estate"],
  ["logistics", "Logistics & Delivery"],
  ["finance", "Banking & Finance"],
  ["ecommerce", "E-commerce"],
  ["media", "Media & Entertainment"],
  ["marketing", "Marketing & Advertising"],
  ["agriculture", "Agriculture & Food Production"],
  ["beauty-wellness", "Beauty & Wellness"],
  ["automotive", "Automotive"],
  ["textiles-crafts", "Textiles & Handicrafts"],
  ["professional", "Legal, Accounting & Consulting"],
  ["ngo", "NGO & Social Impact"],
  ["public-sector", "Government & Public Sector"],
];

export interface GlobalTemplateSeed {
  id: string;
  name: string;
  description: string;
  stages: string[];
  examStages?: string[];
  isDefault?: boolean;
}

/** The 8 global pipeline templates (signup-and-approval-flow.md §14). */
export const GLOBAL_TEMPLATES: readonly GlobalTemplateSeed[] = [
  { id: "standard", name: "Standard", description: "A classic screen-interview-offer flow.", stages: ["Applied", "Screening", "Interview", "Offer", "Hired"], isDefault: true },
  { id: "quick-exam", name: "Quick exam", description: "One written or online exam decides it.", stages: ["Applied", "Exam", "Selected"], examStages: ["Exam"] },
  { id: "technical", name: "Technical", description: "Engineering roles with a coding round.", stages: ["Applied", "Technical Interview", "Coding Round", "HR Interview", "Selected"] },
  {
    id: "full-corporate",
    name: "Full corporate",
    description: "Screening, two interview loops and an offer.",
    stages: ["Applied", "Resume Screening", "Technical Interview", "Manager Interview", "Offer", "Hired"],
  },
  {
    id: "two-exams",
    name: "Two exams",
    description: "Alternating exam and interview rounds.",
    stages: ["Applied", "Exam 1", "Interview 1", "Exam 2", "Interview 2", "Selected"],
    examStages: ["Exam 1", "Exam 2"],
  },
  { id: "store-staff", name: "Walk-in / Store staff", description: "Shops, cafes and front-desk roles: meet them, then a trial day.", stages: ["Applied", "Interview", "Trial day", "Selected"] },
  { id: "skilled-trade", name: "Skilled trade", description: "Electricians, tailors, drivers, technicians: a practical test decides.", stages: ["Applied", "Phone screen", "Practical test", "Selected"] },
  { id: "creative", name: "Creative / portfolio", description: "Design, fashion, content and media roles.", stages: ["Applied", "Portfolio review", "Interview", "Selected"] },
];

/** The super-admin's fixed id in every environment (templates, audit rows and
 *  notifications refer to it). */
export const SUPERADMIN_ID = "u-super-1";
