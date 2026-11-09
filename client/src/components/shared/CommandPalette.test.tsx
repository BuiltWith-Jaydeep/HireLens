// The Ctrl+K command palette (phases.md B13a): it opens with the keys and with
// the top bar's button, lists the role's pages and actions, finds jobs through
// the server, remembers what was opened (until sign-out), and keeps working
// when the job search fails.
import { afterEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { AppShell } from "../../layouts/AppShell";
import { renderApp } from "../../test/render";
import { API, server } from "../../test/msw/server";
import { DEMO_USERS, type DemoRole } from "../../test/fixtures";
import { db } from "../../test/fake-server/store";
import { readRecent } from "../../lib/recent";
import { useSessionStore } from "../../stores/sessionStore";
import { useUiStore } from "../../stores/uiStore";
import { usePageActions } from "../../hooks/usePalette";

afterEach(() => {
  localStorage.clear();
  useUiStore.setState({ paletteOpen: false, pageActions: {}, unsavedWork: false });
});

const HOME: Record<DemoRole, string> = { candidate: "/app", recruiter: "/recruiter", admin: "/admin" };

function shell(role: DemoRole, extraPaths: string[] = []) {
  return renderApp(<AppShell role={role} />, { as: role, route: HOME[role], path: HOME[role], extraPaths });
}
const palette = () => screen.findByRole("dialog", { name: "Search pages, actions and jobs" });
const options = (within_: HTMLElement) => within(within_).queryAllByRole("option").map((o) => o.textContent ?? "");
const openWithKeys = (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Control>}k{/Control}");

describe("command palette", () => {
  it("Ctrl+K opens it with pages and actions already listed; Esc closes it", async () => {
    const user = userEvent.setup();
    shell("recruiter");
    expect(screen.queryByRole("dialog", { name: "Search pages, actions and jobs" })).not.toBeInTheDocument();

    await openWithKeys(user);
    const box = await palette();
    // Never an empty box: the sidebar's own pages, and the role's actions.
    const listed = options(box).join(" | ");
    for (const label of ["Dashboard", "Manage jobs", "Find candidates", "Analytics", "Notifications", "Create job", "Log out"]) {
      expect(listed).toContain(label);
    }
    expect(within(box).getByRole("combobox")).toHaveFocus();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Search pages, actions and jobs" })).not.toBeInTheDocument());
  });

  it("the top bar's button opens it too, and shows the shortcut", async () => {
    const user = userEvent.setup();
    shell("admin");
    const button = screen.getByRole("button", { name: "Search" });
    // The key hint is drawn by CSS from data-key (kept out of the accessible name, UI polish Phase 5).
    expect(button.querySelector("kbd")?.getAttribute("data-key")).toMatch(/Ctrl K|⌘K/);
    await user.click(button);
    const box = await palette();
    expect(options(box).join(" | ")).toContain("Add recruiter");
    expect(options(box).join(" | ")).toContain("Company profile");
  });

  it("typing filters the pages, and Enter opens the first match", async () => {
    const user = userEvent.setup();
    shell("recruiter", ["/recruiter/analytics"]);
    await openWithKeys(user);
    const box = await palette();
    await user.type(within(box).getByRole("combobox"), "analy");
    await waitFor(() => expect(options(box).some((o) => o.includes("Analytics"))).toBe(true));
    expect(options(box).some((o) => o.includes("Dashboard"))).toBe(false);

    await user.keyboard("{Enter}");
    expect(await screen.findByText("at /recruiter/analytics")).toBeInTheDocument();
  });

  it("a recruiter finds their own job and opens its board; a colleague's job is not offered", async () => {
    const user = userEvent.setup();
    const mine = db.jobs.find((j) => j.postedByRecruiterId === "u-rec-1")!;
    const theirs = db.jobs.find((j) => j.postedByRecruiterId === "u-rec-2")!;
    theirs.title = `${mine.title} (Sara's copy)`;
    shell("recruiter", [`/recruiter/jobs/${mine.id}/board`]);
    await openWithKeys(user);
    const box = await palette();
    await user.type(within(box).getByRole("combobox"), mine.title.slice(0, 8));

    const hit = await within(box).findByRole("option", { name: new RegExp(`^${mine.title}`) });
    expect(options(box).some((o) => o.includes("Sara's copy"))).toBe(false);
    await user.click(hit);
    expect(await screen.findByText(`at /recruiter/jobs/${mine.id}/board`)).toBeInTheDocument();
  });

  it("the same job opens the admin's job page for the admin and the public page for a candidate", async () => {
    const job = db.jobs.find((j) => j.id === "job-1")!;
    for (const [role, target] of [
      ["admin", `/admin/jobs/${job.id}`],
      ["candidate", `/jobs/${job.id}`],
    ] as const) {
      const user = userEvent.setup();
      const view = shell(role, [target]);
      await openWithKeys(user);
      const box = await palette();
      await user.type(within(box).getByRole("combobox"), job.title);
      await user.click(await within(box).findByRole("option", { name: new RegExp(`^${job.title}`) }));
      expect(await screen.findByText(`at ${target}`)).toBeInTheDocument();
      view.unmount();
    }
  });

  it("the job search failing hides the Jobs group and leaves pages and actions working", async () => {
    server.use(http.get(`${API}/search/jobs`, () => HttpResponse.json({ error: { message: "Down" } }, { status: 500 })));
    const user = userEvent.setup();
    shell("recruiter", ["/recruiter/jobs"]);
    await openWithKeys(user);
    const box = await palette();
    await user.type(within(box).getByRole("combobox"), "manage");
    const page = await within(box).findByRole("option", { name: /Manage jobs/ });
    await waitFor(() => expect(within(box).queryByLabelText("Searching jobs")).not.toBeInTheDocument());
    expect(within(box).queryByText("Jobs")).not.toBeInTheDocument();
    await user.click(page);
    expect(await screen.findByText("at /recruiter/jobs")).toBeInTheDocument();
  });

  it("nothing found says so in one line", async () => {
    const user = userEvent.setup();
    shell("candidate");
    await openWithKeys(user);
    const box = await palette();
    await user.type(within(box).getByRole("combobox"), "zzzzqqqq");
    expect(await within(box).findByText(/Nothing matches “zzzzqqqq”/)).toBeInTheDocument();
  });

  it("what was opened is listed under Recent next time — and forgotten at sign-out", async () => {
    const user = userEvent.setup();
    const first = shell("recruiter", ["/recruiter/analytics"]);
    await openWithKeys(user);
    await user.click(await within(await palette()).findByRole("option", { name: /Analytics/ }));
    await screen.findByText("at /recruiter/analytics");
    expect(readRecent("u-rec-1").map((r) => r.label)).toEqual(["Analytics"]);
    first.unmount();

    shell("recruiter");
    await openWithKeys(user);
    const box = await palette();
    expect(within(box).getByText("Recent")).toBeInTheDocument();

    useSessionStore.getState().signOut();
    expect(readRecent("u-rec-1")).toEqual([]);
  });

  it("a recent job that can no longer be opened drops out of the list", async () => {
    localStorage.setItem(
      "hl:recent:u-rec-1",
      JSON.stringify([
        { kind: "job", to: "/recruiter/jobs/job-1/board", label: "Old title", jobId: "job-1" },
        { kind: "job", to: "/recruiter/jobs/job-gone/board", label: "A job that is gone", jobId: "job-gone" },
      ])
    );
    const user = userEvent.setup();
    shell("recruiter");
    await openWithKeys(user);
    const box = await palette();
    const title = db.jobs.find((j) => j.id === "job-1")!.title;
    await waitFor(() => expect(options(box).some((o) => o.includes("A job that is gone"))).toBe(false));
    // …and the one that stays shows the job's current title.
    expect(options(box).some((o) => o.includes(title))).toBe(true);
    expect(readRecent("u-rec-1").map((r) => r.jobId)).toEqual(["job-1"]);
  });

  it("leaving a page with unsaved work asks first; keeping the work stays on the page", async () => {
    const user = userEvent.setup();
    shell("recruiter", ["/recruiter/jobs"]);
    useUiStore.getState().setUnsavedWork(true);
    await openWithKeys(user);
    await user.click(await within(await palette()).findByRole("option", { name: /Manage jobs/ }));
    const confirm = await screen.findByRole("dialog", { name: "Discard your changes?" });
    await user.click(within(confirm).getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByText("at /recruiter/jobs")).not.toBeInTheDocument();

    await user.click(within(await palette()).getByRole("option", { name: /Manage jobs/ }));
    await user.click(within(await screen.findByRole("dialog", { name: "Discard your changes?" })).getByRole("button", { name: "Discard changes" }));
    expect(await screen.findByText("at /recruiter/jobs")).toBeInTheDocument();
  });

  it("a page's own action is listed while that page is open, and run by the page", async () => {
    let ran = 0;
    function Page() {
      usePageActions([{ id: "mark-all-read", label: "Mark all read", run: () => (ran += 1) }]);
      return null;
    }
    const user = userEvent.setup();
    renderApp(
      <>
        <AppShell role="recruiter" />
        <Page />
      </>,
      { as: "recruiter", route: "/recruiter", path: "/recruiter" }
    );
    await openWithKeys(user);
    await user.click(await within(await palette()).findByRole("option", { name: /Mark all read/ }));
    expect(ran).toBe(1);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Search pages, actions and jobs" })).not.toBeInTheDocument());
  });

  it("it never opens on top of another dialog", async () => {
    const user = userEvent.setup();
    shell("recruiter");
    const other = document.createElement("div");
    other.setAttribute("role", "dialog");
    other.setAttribute("aria-modal", "true");
    document.body.appendChild(other);
    await openWithKeys(user);
    expect(useUiStore.getState().paletteOpen).toBe(false);
    other.remove();
  });

  it("a recruiter can hand the typed words to Find candidates; a candidate is not offered it", async () => {
    const user = userEvent.setup();
    const view = shell("recruiter", ["/recruiter/candidates"]);
    await openWithKeys(user);
    await user.type(within(await palette()).getByRole("combobox"), "payments");
    await user.click(await within(await palette()).findByRole("option", { name: /Find candidates matching “payments”/ }));
    expect(await screen.findByText("at /recruiter/candidates")).toBeInTheDocument();
    view.unmount();

    shell("candidate");
    await openWithKeys(user);
    const box = await palette();
    await user.type(within(box).getByRole("combobox"), "payments");
    await waitFor(() => expect(within(box).queryByLabelText("Searching jobs")).not.toBeInTheDocument());
    expect(options(box).some((o) => o.includes("Find candidates"))).toBe(false);
    expect(DEMO_USERS.candidate.role).toBe("candidate");
  });
});
