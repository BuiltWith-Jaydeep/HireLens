// The super-admin's two "update emails" switches (owner decisions 2026-10-08).
// Through MSW → the fake server.
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SuperEmail from "./SuperEmail";
import SuperDashboard from "./SuperDashboard";
import { EmailUpdatesSwitch } from "../../components/shared/EmailUpdatesSwitch";
import { renderApp } from "../../test/render";
import { db } from "../../test/fake-server/store";

const rhea = () => db.users.find((u) => u.id === "u-super-1")!;

describe("super-admin — update emails on or off for everyone", () => {
  it("asks before switching a group off, shows it everywhere, and switches back on at once", async () => {
    const user = userEvent.setup();
    const page = renderApp(<SuperEmail />, { as: rhea(), route: "/super/email", path: "/super/email" });
    const candidate = await screen.findByRole("switch", { name: "Candidate updates" });
    const company = screen.getByRole("switch", { name: "Company updates" });
    expect(candidate).toHaveAttribute("aria-checked", "true");
    expect(company).toHaveAttribute("aria-checked", "true");

    // Cancel changes nothing.
    await user.click(candidate);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/never sent later/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(candidate).toHaveAttribute("aria-checked", "true");

    await user.click(candidate);
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Switch off" }));
    await waitFor(() => expect(candidate).toHaveAttribute("aria-checked", "false"));
    expect(company).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/Candidate update emails are switched off for everyone/)).toBeInTheDocument();
    page.unmount();

    // The overview warns; a candidate's own switch says why no email comes.
    const overview = renderApp(<SuperDashboard />, { as: rhea(), route: "/super", path: "/super" });
    expect(await screen.findByText(/Candidate update emails are switched off for everyone/)).toBeInTheDocument();
    overview.unmount();
    const profile = renderApp(<EmailUpdatesSwitch />, { as: "candidate" });
    expect(await screen.findByText(/HireLens has paused update emails for now/)).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Email me about updates" })).toHaveAttribute("aria-checked", "true");
    profile.unmount();
    const admin = renderApp(<EmailUpdatesSwitch />, { as: "admin" });
    await screen.findByRole("switch", { name: "Email me about updates" });
    expect(screen.queryByText(/HireLens has paused update emails/)).not.toBeInTheDocument();
    admin.unmount();

    // On again: no question asked.
    renderApp(<SuperEmail />, { as: rhea(), route: "/super/email", path: "/super/email" });
    const again = await screen.findByRole("switch", { name: "Candidate updates" });
    await user.click(again);
    await waitFor(() => expect(again).toHaveAttribute("aria-checked", "true"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText(/switched off for everyone/)).not.toBeInTheDocument();
  });
});
