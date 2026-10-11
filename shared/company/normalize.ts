// Turning what people type into comparable keys — pure, unit-tested
// (company.test.ts). The word lists come from the database (MatchingLookups),
// so this file holds only the rules.
//
// Website rule (decided): the same DOMAIN is the same company, whatever the
// scheme, "www", sub-domain, path or trailing slash:
//   https://www.acme.com/careers = acme.com = http://acme.com/ = careers.acme.com
// but acme.com, acme.co.in and acme.io are DIFFERENT companies.
// On a shared host (sites.google.com, *.wixsite.com…) the domain says nothing
// about the company, so the key keeps the site's own part and is flagged.

import type { MatchingLookups } from "../types/index.js";

/** Parse a URL a person typed ("acme.com", "http://acme.com/x"). Null when it
 *  can't be a web address. */
export function parseWebUrl(input: string): URL | null {
  const raw = input.trim();
  if (!raw) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    // Needs a dot and no spaces: "localhost" or "acme" aren't websites.
    if (!url.hostname.includes(".") || /\s/.test(raw)) return null;
    return url;
  } catch {
    return null;
  }
}

/**
 * A COMPANY's website: a web address with a name, not a bare IP (audit GA-017).
 * An IP carries no company (its website key would be its last two numbers, so
 * unrelated IP-hosted companies would collide). Null for those; other links
 * (portfolio, LinkedIn) keep using parseWebUrl.
 */
export function parseCompanyWebsite(input: string): URL | null {
  const url = parseWebUrl(input);
  if (!url || /^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname)) return null;
  return url;
}

/** A typed link as it is stored and shown: always with http(s)://, so it can be
 *  used as a link ("linkedin.com/in/x" alone would open inside our own site).
 *  Null when it isn't a web address — never a `javascript:` or `data:` link. */
export function normalizeLink(input: string): string | null {
  const url = parseWebUrl(input);
  return url ? url.href.replace(/\/$/, "") : null;
}

/** "https://acme.com" form for storage and display. */
export function normalizeWebsite(input: string): string {
  const url = parseWebUrl(input);
  if (!url) return input.trim();
  const path = url.pathname.replace(/\/+$/, "");
  return `https://${url.hostname.toLowerCase().replace(/^www\./, "")}${path}`;
}

function hostOf(url: URL): string {
  return url.hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
}

/** Is `host` one of the shared hosts, or a sub-domain of one? */
export function sharedHostOf(host: string, sharedHosts: string[]): string | null {
  const h = host.toLowerCase();
  return sharedHosts.find((s) => h === s || h.endsWith(`.${s}`)) ?? null;
}

/** The registrable domain: "careers.acme.co.in" → "acme.co.in". */
export function registrableDomain(host: string, secondLevelSuffixes: string[]): string {
  const labels = host.toLowerCase().split(".").filter(Boolean);
  if (labels.length <= 2) return labels.join(".");
  const lastTwo = labels.slice(-2).join(".");
  const take = secondLevelSuffixes.includes(lastTwo) ? 3 : 2;
  return labels.slice(-take).join(".");
}

export interface WebsiteKey {
  key: string;
  sharedHost: boolean;
}

/** The matching key of a website, or null when it isn't a valid URL. */
export function websiteKey(
  input: string,
  lookups: Pick<MatchingLookups, "sharedHosts" | "secondLevelSuffixes">
): WebsiteKey | null {
  const url = parseCompanyWebsite(input);
  if (!url) return null;
  const host = hostOf(url);
  const shared = sharedHostOf(host, lookups.sharedHosts);
  if (shared) {
    // The site's own part: its sub-domain (acme.wixsite.com) and the first
    // two path segments (sites.google.com/view/acme).
    const segments = url.pathname.toLowerCase().split("/").filter(Boolean).slice(0, 2);
    return { key: [host, ...segments].join("/"), sharedHost: true };
  }
  return { key: registrableDomain(host, lookups.secondLevelSuffixes), sharedHost: false };
}

/** Company name → comparison key. Case, punctuation, "&"/"and" and the
 *  stop-words (Pvt, Ltd, Private, Limited, Technologies…) are ignored, so
 *  "Acme Pvt Ltd" = "ACME Private Limited" = "Acme" = "Acme Technologies". */
export function companyNameKey(name: string, stopwords: string[]): string {
  const words = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const stop = new Set(stopwords.map((w) => w.toLowerCase()));
  const kept = words.filter((w) => !stop.has(w));
  // A name made only of stop-words ("The Company") keeps its words.
  return (kept.length ? kept : words).join(" ");
}

export interface LinkedInKey {
  key: string;
  kind: "company" | "person";
}

/** "linkedin.com/company/acme-pvt/about" → { key: "company/acme-pvt" }.
 *  Both company pages and personal profiles are accepted for now; only a
 *  company page can match a company. Null when it isn't a LinkedIn URL. */
export function linkedInKey(input: string): LinkedInKey | null {
  const url = parseWebUrl(input);
  if (!url) return null;
  const host = hostOf(url);
  if (host !== "linkedin.com" && !host.endsWith(".linkedin.com")) return null;
  const [section, slug] = url.pathname.toLowerCase().split("/").filter(Boolean);
  if (!slug) return null;
  if (section === "company" || section === "school" || section === "showcase") {
    return { key: `company/${slug}`, kind: "company" };
  }
  if (section === "in") return { key: `in/${slug}`, kind: "person" };
  return null;
}

/** Person name → comparison key (case, extra spaces, punctuation ignored). */
export function personNameKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z\s]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
}

/** Last 10 digits, so "+91 98765-43210" = "9876543210". */
export function phoneKey(phone: string | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : "";
}

export function emailDomain(email: string): string {
  return email.trim().toLowerCase().split("@")[1] ?? "";
}
