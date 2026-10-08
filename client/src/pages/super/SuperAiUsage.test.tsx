// The super-admin's AI usage page (B13): it shows counts and key positions,
// and saves the two limits. B15b: a key can be added and removed, and the page
// never shows more of it than its last 4 characters.
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SuperAiUsage from "./SuperAiUsage";
import { renderApp } from "../../test/render";
import { db } from "../../test/fake-server/store";

const rhea = () => db.users.find((u) => u.id === "u-super-1")!;

describe("super-admin — AI usage", () => {
  it("shows today's use, the keys by position and the saved limits", async () => {
    renderApp(<SuperAiUsage />, { as: rhea(), route: "/super/ai", path: "/super/ai" });
    expect(await screen.findByText("AI calls today")).toBeInTheDocument();
    expect(screen.getByText("of 1,000 allowed")).toBeInTheDocument();
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
    expect(screen.getByText("Key 1")).toBeInTheDocument();
    expect(screen.getAllByText(/Groq \(backup\)/).length).toBeGreaterThan(0);
    expect(screen.getByLabelText("AI calls a day, whole platform")).toHaveValue("1000");
    expect(screen.getByLabelText("New resume files a day, per candidate")).toHaveValue("5");
    expect(screen.getByRole("button", { name: "Save limits" })).toBeDisabled();
  });

  it("saves new limits, and refuses a value out of range before sending it", async () => {
    const user = userEvent.setup();
    renderApp(<SuperAiUsage />, { as: rhea(), route: "/super/ai", path: "/super/ai" });
    const files = await screen.findByLabelText("New resume files a day, per candidate");
    const save = screen.getByRole("button", { name: "Save limits" });

    await user.clear(files);
    await user.type(files, "99");
    expect(screen.getByText(/at most 50 files a day/)).toBeInTheDocument();
    expect(save).toBeDisabled();

    await user.clear(files);
    await user.type(files, "3");
    await user.click(save);
    expect(await screen.findByText("Limits saved")).toBeInTheDocument();
    await waitFor(() => expect(db.settings.aiResumeFilesPerDay).toBe(3));
    expect(db.auditLog.some((row) => row.action === "settings.updated")).toBe(true);
  });

  it("adds a key without ever showing it, and removes it again", async () => {
    const user = userEvent.setup();
    renderApp(<SuperAiUsage />, { as: rhea(), route: "/super/ai", path: "/super/ai" });
    const field = await screen.findByLabelText("New key");
    const add = screen.getByRole("button", { name: "Add key" });
    expect(add).toBeDisabled();

    await user.type(field, "too short");
    expect(add).toBeDisabled();
    await user.clear(field);
    await user.type(field, "FAKE-KEY-typed-in-the-test-9zX4");
    await user.click(add);

    expect(await screen.findByText("Key added")).toBeInTheDocument();
    expect(await screen.findByText("Key 3")).toBeInTheDocument();
    expect(field).toHaveValue("");
    expect(document.body.textContent).not.toContain("FAKE-KEY-typed-in-the-test");
    expect(db.auditLog.some((row) => row.action === "aikey.added" && !row.summary.includes("FAKE-KEY"))).toBe(true);

    await user.click(screen.getByRole("button", { name: "Remove key ending in 9zX4" }));
    await user.click(await screen.findByRole("button", { name: "Remove key" }));
    await waitFor(() => expect(screen.queryByText("Key 3")).not.toBeInTheDocument());
  });
});
