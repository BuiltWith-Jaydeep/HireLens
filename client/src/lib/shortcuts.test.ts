import { describe, expect, it } from "vitest";
import { NAV } from "../components/shared/navConfig";
import { destinationFor, dialogMainButton, goHint, GO_KEYS, interpretKey } from "./shortcuts";

const key = (k: string, extra: Partial<Parameters<typeof interpretKey>[0]> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  target: document.body as EventTarget,
  ...extra,
});

describe("shortcut map", () => {
  it("gives every sidebar page a letter, and no role uses a letter twice", () => {
    for (const role of Object.keys(NAV) as (keyof typeof NAV)[]) {
      const routes = NAV[role].map((i) => i.to).sort();
      expect(Object.keys(GO_KEYS[role]).sort()).toEqual(routes);
      const letters = Object.values(GO_KEYS[role]);
      expect(new Set(letters).size).toBe(letters.length);
      expect(letters).not.toContain("G");
    }
  });
  it("finds a page by its letter, and writes the hint as G + letter", () => {
    expect(destinationFor("recruiter", "J")).toBe("/recruiter/jobs");
    expect(destinationFor("recruiter", "Z")).toBeUndefined();
    expect(goHint("admin", "/admin/audit")).toBe("G L");
  });
});

describe("interpretKey", () => {
  it("G starts, the next letter goes", () => {
    expect(interpretKey(key("g"), false, false)).toEqual({ kind: "go-start" });
    expect(interpretKey(key("j"), true, false)).toEqual({ kind: "go", letter: "J" });
    expect(interpretKey(key("j"), false, false)).toBeNull();
  });
  it("? opens the sheet, / focuses the search", () => {
    expect(interpretKey(key("?", { shiftKey: true }), false, false)).toEqual({ kind: "help" });
    expect(interpretKey(key("/"), false, false)).toEqual({ kind: "focus-search" });
  });
  it("never fires while typing, with a dialog open, with a browser modifier, or on repeat", () => {
    const input = document.createElement("input");
    const select = document.createElement("button");
    select.setAttribute("aria-haspopup", "listbox");
    expect(interpretKey(key("g", { target: input }), false, false)).toBeNull();
    expect(interpretKey(key("/", { target: input }), false, false)).toBeNull();
    expect(interpretKey(key("g", { target: select }), false, false)).toBeNull();
    expect(interpretKey(key("g"), false, true)).toBeNull();
    expect(interpretKey(key("g", { ctrlKey: true }), false, false)).toBeNull();
    expect(interpretKey(key("g", { metaKey: true }), false, false)).toBeNull();
    expect(interpretKey(key("g", { altKey: true }), false, false)).toBeNull();
    expect(interpretKey(key("g", { repeat: true }), false, false)).toBeNull();
    expect(interpretKey(key("g", { defaultPrevented: true }), false, false)).toBeNull();
  });
  it("Ctrl/⌘+Enter sends the form you type in, also inside a dialog; a button does not", () => {
    const form = document.createElement("form");
    const ta = document.createElement("textarea");
    const btn = document.createElement("button");
    form.append(ta, btn);
    expect(interpretKey(key("Enter", { ctrlKey: true, target: ta }), false, true)).toEqual({ kind: "submit" });
    expect(interpretKey(key("Enter", { metaKey: true, target: ta }), false, false)).toEqual({ kind: "submit" });
    expect(interpretKey(key("Enter", { ctrlKey: true, target: btn }), false, false)).toBeNull();
    expect(interpretKey(key("Enter", { ctrlKey: true, target: document.createElement("textarea") }), false, false)).toBeNull();
    // A textarea inside a dialog that is not a form: the dialog's main button answers (dialogMainButton).
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const dta = document.createElement("textarea");
    dialog.append(dta);
    expect(interpretKey(key("Enter", { ctrlKey: true, target: dta }), false, true)).toEqual({ kind: "submit" });
    expect(interpretKey(key("Enter", { ctrlKey: true, shiftKey: true, target: ta }), false, false)).toBeNull();
  });
});

describe("dialogMainButton", () => {
  const dialog = (...buttons: { text: string; variant?: string; disabled?: boolean }[]) => {
    const d = document.createElement("div");
    const footer = document.createElement("footer");
    for (const b of buttons) {
      const el = document.createElement("button");
      el.textContent = b.text;
      if (b.variant) el.dataset.variant = b.variant;
      el.disabled = !!b.disabled;
      footer.append(el);
    }
    d.append(footer);
    return d;
  };
  it("is the last footer button", () => {
    expect(dialogMainButton(dialog({ text: "Cancel", variant: "secondary" }, { text: "Submit application", variant: "primary" }))?.textContent).toBe("Submit application");
  });
  it("is nothing when that button is disabled or a danger button", () => {
    expect(dialogMainButton(dialog({ text: "Cancel" }, { text: "Submit", disabled: true }))).toBeNull();
    expect(dialogMainButton(dialog({ text: "Cancel" }, { text: "Reject", variant: "danger" }))).toBeNull();
  });
  it("is nothing when the dialog has no footer buttons", () => {
    expect(dialogMainButton(document.createElement("div"))).toBeNull();
  });
});
