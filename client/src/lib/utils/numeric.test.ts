import { describe, expect, it } from "vitest";
import { cleanNumeric, refusesKey } from "./numeric";

const key = (k: string) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false });

describe("cleanNumeric", () => {
  it("int keeps digits only", () => {
    expect(cleanNumeric("5asd", "int")).toBe("5");
    expect(cleanNumeric("-12", "int")).toBe("12");
    expect(cleanNumeric("1e5", "int")).toBe("15");
    expect(cleanNumeric("1.5", "int")).toBe("15");
  });
  it("decimal keeps digits and one point", () => {
    expect(cleanNumeric("12.5.7", "decimal")).toBe("12.57");
    expect(cleanNumeric("-.5", "decimal")).toBe(".5");
  });
  it("money keeps the way a salary is written", () => {
    expect(cleanNumeric("₹6,00,000", "money")).toBe("₹6,00,000");
    expect(cleanNumeric("1.2cr", "money")).toBe("1.2cr");
    expect(cleanNumeric("-6L!", "money")).toBe("6L");
  });
  it("phone keeps digits, plus, dash, brackets and spaces", () => {
    expect(cleanNumeric("+91 (98765)-43210 ext", "phone")).toBe("+91 (98765)-43210 ");
  });
});

describe("refusesKey", () => {
  it("refuses a character the kind doesn't allow, never a control key or a shortcut", () => {
    expect(refusesKey(key("a"), "int", "")).toBe(true);
    expect(refusesKey(key("-"), "int", "")).toBe(true);
    expect(refusesKey(key("7"), "int", "")).toBe(false);
    expect(refusesKey(key("Backspace"), "int", "")).toBe(false);
    expect(refusesKey({ ...key("v"), ctrlKey: true }, "int", "")).toBe(false);
  });
  it("a second decimal point is refused", () => {
    expect(refusesKey(key("."), "decimal", "1")).toBe(false);
    expect(refusesKey(key("."), "decimal", "1.5")).toBe(true);
  });
});
