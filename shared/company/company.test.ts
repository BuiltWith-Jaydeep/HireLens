import { describe, expect, it } from "vitest";
import { mockLookups as L } from "../demo/mockPlatform.js";
import { companyRequestFlags, matchCompany, recruiterRequestFlags, type MatchableCompany } from "./matching.js";
import { companyNameKey, linkedInKey, normalizeWebsite, parseCompanyWebsite, parseWebUrl, personNameKey, phoneKey, websiteKey } from "./normalize.js";
import { isPersonName } from "../validation/names.js";

const key = (w: string) => websiteKey(w, L)?.key;

describe("website → matching key (decided: same domain = same company)", () => {
  it("treats all five forms of one website as the same company", () => {
    const forms = ["https://www.acme.com/careers", "acme.com", "http://acme.com/", "careers.acme.com", "HTTPS://WWW.ACME.COM"];
    expect(new Set(forms.map(key))).toEqual(new Set(["acme.com"]));
  });

  it("keeps different top-level domains apart (acme.com ≠ acme.co.in ≠ acme.io)", () => {
    expect(key("acme.co.in")).toBe("acme.co.in");
    expect(key("careers.acme.co.in")).toBe("acme.co.in");
    expect(new Set([key("acme.com"), key("acme.co.in"), key("acme.io")]).size).toBe(3);
  });

  it("keeps the site's own part on shared hosts, and flags them", () => {
    expect(websiteKey("https://sites.google.com/view/sunrise-tutors/home", L)).toEqual({
      key: "sites.google.com/view/sunrise-tutors",
      sharedHost: true,
    });
    expect(key("acme.wixsite.com/shop")).toBe("acme.wixsite.com/shop");
    expect(key("https://sites.google.com/view/a")).not.toBe(key("https://sites.google.com/view/b"));
  });

  it("rejects things that aren't websites", () => {
    expect(parseWebUrl("")).toBeNull();
    expect(parseWebUrl("acme")).toBeNull();
    expect(parseWebUrl("ftp://acme.com")).toBeNull();
    expect(parseWebUrl("acme dot com")).toBeNull();
    expect(normalizeWebsite("WWW.Acme.com/careers/")).toBe("https://acme.com/careers");
  });

  it("a bare IP address is not a company website, so it never gets a key (audit GA-017)", () => {
    for (const ip of ["https://192.168.1.5", "10.0.0.7/careers", "http://8.8.8.8"]) {
      expect(parseCompanyWebsite(ip)).toBeNull();
      expect(websiteKey(ip, L)).toBeNull();
    }
    // Other links still accept it (a portfolio is not a company website); names are fine.
    expect(parseWebUrl("https://192.168.1.5")).not.toBeNull();
    expect(parseCompanyWebsite("https://acme.com")).not.toBeNull();
    expect(parseCompanyWebsite("https://192.example.com")).not.toBeNull();
  });
});

describe("company name → key (decided: legal suffixes and case don't matter)", () => {
  it("matches every spelling of one name", () => {
    const names = ["Acme Pvt Ltd", "ACME Private Limited", "Acme", "Acme Technologies", "acme."];
    expect(new Set(names.map((n) => companyNameKey(n, L.nameStopwords)))).toEqual(new Set(["acme"]));
  });

  it("keeps a real second word ('Acme Foods' ≠ 'Acme') and handles &", () => {
    expect(companyNameKey("Acme Foods", L.nameStopwords)).toBe("acme foods");
    expect(companyNameKey("Brew & Bloom Cafe", L.nameStopwords)).toBe(companyNameKey("Brew and Bloom Cafe", L.nameStopwords));
  });
});

describe("LinkedIn, people and phones", () => {
  it("reads company pages and personal profiles (both accepted for now)", () => {
    expect(linkedInKey("https://www.linkedin.com/company/Acme-Pvt/about/")).toEqual({ key: "company/acme-pvt", kind: "company" });
    expect(linkedInKey("in.linkedin.com/in/amit-verma")).toEqual({ key: "in/amit-verma", kind: "person" });
    expect(linkedInKey("https://twitter.com/acme")).toBeNull();
  });

  it("compares people by name and last 10 digits", () => {
    expect(personNameKey("  Amit   VERMA ")).toBe(personNameKey("amit verma"));
    expect(phoneKey("+91 98123-45670")).toBe("9812345670");
  });
});

describe("person names (the D'Souza fix)", () => {
  it("accepts real names with apostrophes, hyphens, dots and accents", () => {
    for (const n of ["Joseph D'Souza", "O’Brien", "Anne-Marie", "Nair K. V.", "José", "Łukasz"]) expect(isPersonName(n)).toBe(true);
  });
  it("still refuses digits, symbols and empty names", () => {
    for (const n of ["", "  ", "R2D2", "Amit@Verma", "'Leading", "Amit  Verma"]) expect(isPersonName(n)).toBe(false);
  });
});

const co = (id: string, name: string, website: string, linkedIn: string | null = null): MatchableCompany => ({
  id,
  name,
  website,
  domainKey: key(website)!,
  nameKey: companyNameKey(name, L.nameStopwords),
  linkedInKey: linkedIn ? linkedInKey(linkedIn)!.key : null,
});

const acme = co("c1", "Acme Pvt Ltd", "https://acme.com", "https://linkedin.com/company/acme");
const globex = co("c2", "Globex", "https://globex.in", "https://linkedin.com/company/globex-india");

describe("matching order: website → name → LinkedIn (website wins)", () => {
  it("matches by website even when the name says another company", () => {
    const r = matchCompany({ name: "Globex", website: "careers.acme.com", linkedInUrl: "" }, [acme, globex], L);
    expect(r).toMatchObject({ status: "matched", by: "website", company: { id: "c1" } });
  });

  it("falls back to the name (ignoring Corp/India/Pvt…), then to the LinkedIn company page", () => {
    expect(matchCompany({ name: "Globex Corp India", website: "globex-hr.com", linkedInUrl: "" }, [acme, globex], L)).toMatchObject({
      by: "name",
      company: { id: "c2" },
    });
    expect(matchCompany({ name: "ACME Private Limited", website: "acme-jobs.com", linkedInUrl: "" }, [acme, globex], L)).toMatchObject({
      status: "matched",
      by: "name",
    });
    expect(
      matchCompany({ name: "GX Holdings", website: "globex-hr.com", linkedInUrl: "linkedin.com/company/globex-india" }, [acme, globex], L)
    ).toMatchObject({ status: "matched", by: "linkedin", company: { id: "c2" } });
  });

  it("a personal LinkedIn profile never matches a company", () => {
    expect(matchCompany({ name: "Initech", website: "initech.com", linkedInUrl: "linkedin.com/in/acme" }, [acme], L)).toEqual({ status: "none" });
  });

  it("two companies with the same name and no other clue is ambiguous", () => {
    const acme2 = co("c3", "Acme", "https://acme.io");
    expect(matchCompany({ name: "Acme", website: "acme-hr.net", linkedInUrl: "" }, [acme, acme2], L)).toMatchObject({ status: "ambiguous" });
  });
});

describe("reviewer flags", () => {
  const members = [{ id: "u1", name: "Amit Verma", email: "amit@acme.com", phone: "9812345670", linkedIn: "https://linkedin.com/in/amit-verma" }];

  it("a clean request by a colleague on the company domain has no warnings", () => {
    const flags = recruiterRequestFlags(
      {
        applicant: { name: "Nikhil Rao", email: "nikhil@acme.com", phone: "9000000001", linkedIn: "https://linkedin.com/in/nikhil" },
        typed: { name: "Acme", website: "acme.com", linkedInUrl: "https://linkedin.com/company/acme" },
        company: acme,
        by: "website",
        members,
      },
      L
    );
    expect(flags.filter((f) => f.severity === "warning")).toEqual([]);
  });

  it("flags someone posing as an existing colleague (S14)", () => {
    const codes = recruiterRequestFlags(
      {
        applicant: { name: "amit  verma", email: "amit.verma.hr@gmail.com", phone: "+91 98123 45670", linkedIn: "https://linkedin.com/in/amit-verma" },
        typed: { name: "Acme Pvt Ltd", website: "acme-careers.com", linkedInUrl: "https://linkedin.com/in/amit-verma" },
        company: acme,
        by: "name",
        members,
      },
      L
    ).map((f) => f.code);
    expect(codes).toEqual(
      expect.arrayContaining(["matched-by-name", "website-differs", "duplicate-name", "duplicate-phone", "duplicate-linkedin", "free-email"])
    );
  });

  it("flags a company registration that copies an existing company or uses a shared host", () => {
    const codes = companyRequestFlags(
      {
        applicant: { email: "owner@gmail.com" },
        typed: { name: "ACME Technologies", website: "sites.google.com/view/acme", linkedInUrl: "https://linkedin.com/company/acme" },
        others: [acme],
      },
      L
    ).map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining(["similar-company-name", "duplicate-linkedin", "shared-host", "free-email"]));
  });
});
