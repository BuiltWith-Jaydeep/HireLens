import { describe, expect, it } from "vitest";
import { hasLetter, indianMobile, isLabel, isMobileOrEmpty, isPlace, isTitle } from "./fieldRules";
import { adminDetailsSchema, createRecruiterSchema, profileSchema } from "./formSchemas";
import { candidateSignupSchema } from "./signup";

describe("field rules (BUG-011)", () => {
  it("titles need a letter but may carry numbers and the usual punctuation", () => {
    for (const ok of ["Talent Partner", "Level 2 Support", "Sr. C++ Developer (Backend)", "C# Engineer", "Python Developer III", "Frontend Developer · React & TypeScript", "SDE @ Flipkart | Java", "100% Remote SDE", ""]) {
      expect(isTitle(ok), ok).toBe(true);
    }
    for (const bad of ["5656", "12345", "!!!@@@", "---", "Recruiter <b>"]) expect(isTitle(bad), bad).toBe(false);
  });

  it("places need a letter; sector numbers are fine", () => {
    for (const ok of ["Pune", "New Delhi", "Navi Mumbai (Sector 15)", "St. John's", "Thiruvananthapuram", "São Paulo", ""]) {
      expect(isPlace(ok), ok).toBe(true);
    }
    for (const bad of ["411001", "@@@", "Pune!", "<city>"]) expect(isPlace(bad), bad).toBe(false);
  });

  it("labels (skills, company and stage names) just can't be only symbols", () => {
    for (const ok of ["C#", ".NET", "3M", "7-Eleven", "R", ""]) expect(isLabel(ok), ok).toBe(true);
    for (const bad of ["!!!", "--", "..."]) expect(isLabel(bad), bad).toBe(false);
    expect(hasLetter("Textiles")).toBe(true);
    expect(hasLetter("1234")).toBe(false);
  });

  it("every mobile form becomes the same 10 digits; anything else is refused", () => {
    for (const raw of ["9876543210", "98765 43210", "+91-98765-43210", "+91 98765 43210", "919876543210", "09876543210", "(98765) 43210", "0091 98765 43210"]) {
      expect(indianMobile(raw), raw).toBe("9876543210");
    }
    for (const bad of ["12345", "5876543210", "98765432101", "98765abc10", "+44 7700 900123"]) expect(indianMobile(bad), bad).toBeNull();
    expect(isMobileOrEmpty("")).toBe(true);
  });

  it("the schemas use them", () => {
    expect(createRecruiterSchema.safeParse({ name: "Asha Rao", email: "a@b.co", designation: "5656", phone: "" }).success).toBe(false);
    expect(createRecruiterSchema.safeParse({ name: "Asha Rao", email: "a@b.co", designation: "Recruiter 2", phone: "+91 98765 43210" }).success).toBe(true);
    expect(profileSchema.safeParse({ skills: ["!!!"] }).success).toBe(false);
    expect(profileSchema.safeParse({ skills: ["C#"], location: "Pune", headline: "Frontend Developer" }).success).toBe(true);
    expect(adminDetailsSchema.safeParse({ name: "Asha Rao", phone: "98765 43210", designation: "Founder" }).success).toBe(true);
    expect(adminDetailsSchema.safeParse({ name: "Asha Rao", phone: "", designation: "Founder" }).success).toBe(false);
  });

  it("signup limits match the profile's, so a signup can always be saved there later", () => {
    const base = { firstName: "Asha", surname: "Rao", email: "a@b.co", mobile: "9876543210", password: "x", skills: ["React"] };
    expect(candidateSignupSchema.safeParse({ ...base, location: "P".repeat(61) }).success).toBe(false);
    expect(candidateSignupSchema.safeParse({ ...base, location: "Pune", jobTitle: "D".repeat(81) }).success).toBe(false);
    expect(candidateSignupSchema.safeParse({ ...base, location: "Pune", jobTitle: "Developer" }).success).toBe(true);
  });
});
