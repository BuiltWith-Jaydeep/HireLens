// The transition bridge (phases.md §3): a user who exists only on the server
// is copied into the mock db so still-mocked domains recognise them.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { Company, User } from "@shared/types";
import { db } from "./store";
import { bridgeSession } from "./transition";

const company: Company = { ...db.companies[0], id: "co-real-1", name: "Real Textiles" };
const user: User = {
  id: "u-real-1",
  name: "Asha Patel",
  email: "asha@realtextiles.example",
  role: "recruiter",
  status: "active",
  companyId: company.id,
  createdAt: "2026-10-02T09:00:00.000Z",
};

afterEach(() => vi.unstubAllEnvs());

describe("bridgeSession", () => {
  it("does nothing under tests", () => {
    bridgeSession(user, company);
    expect(db.users.some((u) => u.id === user.id)).toBe(false);
    expect(db.companies.some((c) => c.id === company.id)).toBe(false);
  });

  it("adds a server-only user and their company to the mock db (dev app)", () => {
    vi.stubEnv("MODE", "development");
    const before = db.users.length;
    bridgeSession(user, company);
    expect(db.users).toHaveLength(before + 1);
    expect(db.users.find((u) => u.id === user.id)).toEqual(user);
    expect(db.companies.find((c) => c.id === company.id)).toEqual(company);
  });

  it("replaces the rows of a known user instead of adding twice", () => {
    vi.stubEnv("MODE", "development");
    bridgeSession(user, company);
    const count = db.users.length;
    bridgeSession({ ...user, name: "Asha P. Patel" }, { ...company, name: "Real Textiles Ltd" });
    expect(db.users).toHaveLength(count);
    expect(db.users.find((u) => u.id === user.id)?.name).toBe("Asha P. Patel");
    expect(db.companies.filter((c) => c.id === company.id).map((c) => c.name)).toEqual(["Real Textiles Ltd"]);
  });

  it("keeps a candidate (no company) out of the companies table", () => {
    vi.stubEnv("MODE", "development");
    const companies = db.companies.length;
    bridgeSession({ ...user, role: "candidate", companyId: null }, null);
    expect(db.companies).toHaveLength(companies);
    expect(db.users.some((u) => u.id === user.id)).toBe(true);
  });
});
