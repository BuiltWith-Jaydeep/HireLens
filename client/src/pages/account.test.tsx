// B17 — forgot password, the Account page, and the super-admin's matching
// lists and timers. Through MSW → the fake server.
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ForgotPasswordPage from "./ForgotPasswordPage";
import AccountPage from "./shared/AccountPage";
import SuperLookups from "./super/SuperLookups";
import SuperSettings from "./super/SuperSettings";
import { renderApp } from "../test/render";
import { latestCode, outbox } from "../test/fixtures";
import { db } from "../test/fake-server/store";
import { signInWithPassword } from "../lib/api";

const rhea = () => db.users.find((u) => u.id === "u-super-1")!;
const NEW_PASSWORD = "Fresh#2026";

describe("forgot password", () => {
  const open = () => renderApp(<ForgotPasswordPage />, { route: "/forgot-password", path: "/forgot-password", extraPaths: ["/login"] });

  it("email → code → new password → the login page; the new password logs in", async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByLabelText("Email Address"), "Priya@Example.com");
    await user.click(screen.getByRole("button", { name: "Send the code" }));

    expect(await screen.findByRole("heading", { name: "Choose a new password" })).toBeInTheDocument();
    const code = await latestCode("priya@example.com");
    await user.type(screen.getByLabelText("Digit 1"), code);
    await user.type(screen.getByLabelText("New password"), NEW_PASSWORD);
    await user.type(screen.getByLabelText("Confirm password"), NEW_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Save the new password" }));

    expect(await screen.findByText("at /login")).toBeInTheDocument();
    expect((await signInWithPassword("priya@example.com", NEW_PASSWORD)).id).toBe("u-cand-1");
  });

  it("an unknown email sees the very same next step, and no email is sent", async () => {
    const user = userEvent.setup();
    open();
    const before = outbox().length;
    await user.type(screen.getByLabelText("Email Address"), "nobody@example.com");
    await user.click(screen.getByRole("button", { name: "Send the code" }));
    expect(await screen.findByRole("heading", { name: "Choose a new password" })).toBeInTheDocument();
    expect(screen.getByText(/If nobody@example.com has a HireLens account/)).toBeInTheDocument();
    expect(outbox().length).toBe(before);
  });

  it("the buttons stay clickable and say what is missing", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Send the code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter the email address of your account.");

    await user.type(screen.getByLabelText("Email Address"), "priya@example.com");
    await user.click(screen.getByRole("button", { name: "Send the code" }));
    await screen.findByRole("heading", { name: "Choose a new password" });
    await user.click(screen.getByRole("button", { name: "Save the new password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter the 6-digit code from the email.");

    await user.type(screen.getByLabelText("Digit 1"), "000000");
    await user.type(screen.getByLabelText("New password"), NEW_PASSWORD);
    await user.type(screen.getByLabelText("Confirm password"), NEW_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Save the new password" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("That code isn't right, or it has expired."));
  });
});

describe("the Account page", () => {
  it("changes the password with the current one, and keeps the person signed in", async () => {
    const user = userEvent.setup();
    db.passwords["u-rec-1"] = "Old#Pass1";
    renderApp(<AccountPage />, { as: "recruiter", route: "/recruiter/account", path: "/recruiter/account" });
    expect(screen.getByText("amit@hirelens.com")).toBeInTheDocument();

    // Nothing typed: every field says what it needs, nothing is sent.
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("Enter the password you log in with today.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Current password"), "Wrong#Pass1");
    await user.type(screen.getByLabelText("New password"), NEW_PASSWORD);
    await user.type(screen.getByLabelText("Confirm new password"), NEW_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText(/Your current password isn't right/)).toBeInTheDocument();
    expect(db.passwords["u-rec-1"]).toBe("Old#Pass1");

    await user.clear(screen.getByLabelText("Current password"));
    await user.type(screen.getByLabelText("Current password"), "Old#Pass1");
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("Password changed")).toBeInTheDocument();
    expect(db.passwords["u-rec-1"]).toBe(NEW_PASSWORD);
    expect(screen.getByLabelText("Current password")).toHaveValue("");
  });
});

describe("super-admin — matching lists", () => {
  it("adds and removes a value, and keeps a clash next to the field", async () => {
    const user = userEvent.setup();
    renderApp(<SuperLookups />, { as: rhea(), route: "/super/lookups", path: "/super/lookups" });
    expect(await screen.findByText("gmail.com")).toBeInTheDocument();

    await user.type(screen.getByLabelText("New email provider"), "https://www.FastMail.com/login");
    // One Add button per list, in the order of the page: hosts, words, providers.
    await user.click(screen.getAllByRole("button", { name: "Add" })[2]!);
    expect(await screen.findByText("fastmail.com")).toBeInTheDocument();
    expect(db.lookups.freeEmailDomains).toContain("fastmail.com");

    await user.click(screen.getByRole("button", { name: "Remove fastmail.com" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByText("fastmail.com")).not.toBeInTheDocument());

    // Two companies would look the same: refused, and the reason stays on the page.
    const [a, b] = db.companies.filter((c) => c.status !== "rejected");
    a!.name = "Quartz";
    b!.name = "Quartz Foods";
    await user.type(screen.getByLabelText("New ignored word"), "foods");
    await user.keyboard("{Enter}");
    expect(await screen.findByText(/would make Quartz and Quartz Foods look like the same company/)).toBeInTheDocument();
    expect(db.lookups.nameStopwords).not.toContain("foods");
  });
});

describe("super-admin — timers", () => {
  it("shows the eight timers, refuses a value out of range, saves a good one", async () => {
    const user = userEvent.setup();
    renderApp(<SuperSettings />, { as: rhea(), route: "/super/settings", path: "/super/settings" });
    const ttl = await screen.findByLabelText("A code works for (minutes)");
    expect(ttl).toHaveValue("10");
    expect(screen.getAllByRole("textbox")).toHaveLength(8);
    expect(screen.getByRole("link", { name: "AI usage" })).toBeInTheDocument();

    await user.clear(ttl);
    await user.type(ttl, "0");
    await user.click(screen.getByRole("button", { name: "Save timers" }));
    expect(await screen.findByText("Enter a number from 1 to 60.")).toBeInTheDocument();
    expect(db.settings.otpTtlMinutes).toBe(10);

    await user.clear(ttl);
    await user.type(ttl, "15");
    await user.click(screen.getByRole("button", { name: "Save timers" }));
    expect(await screen.findByText("Timers saved")).toBeInTheDocument();
    expect(db.settings.otpTtlMinutes).toBe(15);
    expect(db.settings.aiDailyCalls).toBe(1000);
  });
});
