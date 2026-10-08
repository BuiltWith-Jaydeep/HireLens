// Search by meaning on the screens (phases.md B13b): the Kanban box, Find
// candidates, the public board, "Recommended for you", "Similar roles" and the
// super-admin's search limits. The fake server answers with a word match —
// who may search what, and the numbers, are tested on the server.
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import FindCandidates from "./FindCandidates";
import KanbanBoard from "../recruiter/KanbanBoard";
import AdminJobDetail from "../admin/AdminJobDetail";
import PublicJobList from "../public/PublicJobList";
import JobDetail from "../public/JobDetail";
import CandidateDashboard from "../candidate/CandidateDashboard";
import SuperAiUsage from "../super/SuperAiUsage";
import { renderApp } from "../../test/render";
import { API, server } from "../../test/msw/server";
import { db } from "../../test/fake-server/store";

const cardsBy = (look: "match" | "dim") => document.querySelectorAll(`[data-app-id][data-search="${look}"]`).length;
const boardSearch = () => screen.findByRole("searchbox", { name: "Search this job's applicants" });

describe("the Kanban box", () => {
  const open = () => renderApp(<KanbanBoard />, { as: "recruiter", route: "/recruiter/jobs/job-1/board", path: "/recruiter/jobs/:id/board" });

  it("a typed name lights that card up at once and dims the rest — no card moves or disappears", async () => {
    const user = userEvent.setup();
    open();
    const box = await boardSearch();
    const total = document.querySelectorAll("[data-app-id]").length;
    expect(total).toBeGreaterThan(2);
    expect(cardsBy("dim")).toBe(0);

    const someone = db.users.find((u) => u.id === db.applications.find((a) => a.jobId === "job-1")!.candidateId)!;
    await user.type(box, someone.name);
    await waitFor(() => expect(cardsBy("match")).toBeGreaterThan(0));
    expect(document.querySelectorAll("[data-app-id]").length).toBe(total);
    expect(cardsBy("match") + cardsBy("dim")).toBe(total);
    expect(screen.getByText(/\d+ match(es)?$/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(cardsBy("dim")).toBe(0));
    expect(box).toHaveValue("");
  });

  it("Enter asks the server for resumes that mean the same, and the matches light up", async () => {
    db.applications.find((a) => a.id === "app-2")!.aiSummary = "Built a Razorpay checkout for an online store.";
    const user = userEvent.setup();
    open();
    const box = await boardSearch();
    await user.type(box, "razorpay");
    // Names only so far: nobody is called that.
    await waitFor(() => expect(screen.getByText("0 matches")).toBeInTheDocument());
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByText("1 match")).toBeInTheDocument());
    expect(document.querySelector('[data-app-id="app-2"]')).toHaveAttribute("data-search", "match");
  });

  it("when the AI can't be asked it says so and keeps the name and exact-word matches", async () => {
    // The server found the words in one resume, without the AI.
    server.use(
      http.get(`${API}/jobs/:id/applications/search`, () => HttpResponse.json({ ids: ["app-2"], smart: "busy", unsearchable: 0 }))
    );
    const user = userEvent.setup();
    open();
    await user.type(await boardSearch(), "payments{Enter}");
    expect(await screen.findByText(/Smart search is busy.*names and exact words only/)).toBeInTheDocument();
    expect(document.querySelector('[data-app-id="app-2"]')).toHaveAttribute("data-search", "match");
  });

  it("the admin's read-only board has the same box", async () => {
    renderApp(<AdminJobDetail />, { as: "admin", route: "/admin/jobs/job-1", path: "/admin/jobs/:id" });
    expect(await boardSearch()).toBeInTheDocument();
  });

  it("a link from Find candidates opens that person's panel", async () => {
    renderApp(<KanbanBoard />, {
      as: "recruiter",
      route: "/recruiter/jobs/job-1/board?candidate=app-1",
      path: "/recruiter/jobs/:id/board",
    });
    const panel = await screen.findByRole("dialog");
    expect(within(panel).getAllByText(/Priya Sharma/).length).toBeGreaterThan(0);
  });
});

describe("Find candidates", () => {
  const page = (route: string, as: "recruiter" | "admin" = "recruiter") =>
    renderApp(<FindCandidates />, {
      as,
      route,
      path: `/${as}/candidates`,
      extraPaths: ["/recruiter/jobs/:id/board", "/admin/jobs/:id"],
    });

  it("starts with what the page is for and three example searches", async () => {
    page("/recruiter/candidates");
    expect(await screen.findByText("Search your applicants")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "tests software for bugs" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search" })).toBeDisabled();
  });

  it("one row per person with their stage and other applications; a row opens that job's board", async () => {
    const user = userEvent.setup();
    page("/recruiter/candidates?q=priya");
    const row = await screen.findByRole("row", { name: /Priya Sharma/ });
    expect(screen.getAllByRole("row", { name: /Priya Sharma/ }).length).toBe(1);
    expect(within(row).getByText(/\+\d+ other application/)).toBeInTheDocument();
    expect(within(row).getByText("Name")).toBeInTheDocument();
    await user.click(row);
    expect(await screen.findByText("at /recruiter/jobs/:id/board")).toBeInTheDocument();
  });

  it("the search runs when it is submitted, and nobody found offers a way forward", async () => {
    const user = userEvent.setup();
    page("/recruiter/candidates");
    const box = await screen.findByRole("searchbox", { name: "Search candidates" });
    await user.type(box, "zz");
    expect(screen.getByText("Type at least 3 letters.")).toBeInTheDocument();
    await user.type(box, "zzqq{Enter}");
    expect(await screen.findByText("Nobody matches “zzzzqq”")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear the search" }));
    expect(await screen.findByText("Search your applicants")).toBeInTheDocument();
  });

  it("marks how each person was found: by name, by the words in their resume, or by meaning", async () => {
    const hit = (n: number, by: string) => ({
      candidateId: `u-${n}`,
      name: `Person ${n}`,
      email: `p${n}@example.com`,
      applicationId: `app-${n}`,
      jobId: "job-1",
      jobTitle: "Frontend Engineer",
      stage: { id: "applied", name: "Applied", kind: "applied", position: 0, total: 5 },
      appliedAt: new Date().toISOString(),
      otherApplications: 0,
      by,
    });
    server.use(
      http.get(`${API}/search/candidates`, () =>
        HttpResponse.json({ items: [hit(1, "name"), hit(2, "words"), hit(3, "meaning")], total: 3, page: 1, pageSize: 20, smart: "used" })
      )
    );
    page("/recruiter/candidates?q=chess");
    expect(within(await screen.findByRole("row", { name: /Person 1/ })).getByText("Name")).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Person 2/ })).getByText("Found in resume")).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Person 3/ })).getByText("Meaning")).toBeInTheDocument();
  });

  it("says when the answer is by names only", async () => {
    server.use(
      http.get(`${API}/search/candidates`, () =>
        HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20, smart: "limit" })
      )
    );
    page("/admin/candidates?q=payments", "admin");
    expect(await screen.findByText(/used this hour's smart searches/)).toBeInTheDocument();
  });
});

describe("the public board", () => {
  const seen: string[] = [];
  const spy = () =>
    server.use(
      http.get(`${API}/jobs`, ({ request }) => {
        seen.push(new URL(request.url).search);
        return undefined; // the fake server answers
      })
    );

  it("a guest's Enter stays a word search — meaning search is never asked for", async () => {
    seen.length = 0;
    spy();
    const user = userEvent.setup();
    renderApp(<PublicJobList />, { route: "/jobs", path: "/jobs" });
    await user.type(await screen.findByRole("searchbox", { name: "Search jobs" }), "react{Enter}");
    await waitFor(() => expect(seen.some((s) => s.includes("q=react"))).toBe(true));
    expect(seen.some((s) => s.includes("smart"))).toBe(false);
    expect(screen.queryByText(/match what you mean/)).not.toBeInTheDocument();
  });

  it("a signed-in person's Enter asks for the meaning too, and related roles are listed after the word matches", async () => {
    seen.length = 0;
    const related = db.jobs.find((j) => j.status === "published" && !j.title.toLowerCase().includes("react"))!;
    server.use(
      http.get(`${API}/jobs`, ({ request }) => {
        const url = new URL(request.url);
        seen.push(url.search);
        if (url.searchParams.get("smart") !== "1") return undefined;
        const words = db.jobs.filter((j) => j.status === "published" && j.title.toLowerCase().includes("react"));
        return HttpResponse.json({
          items: [...words, related],
          total: words.length + 1,
          page: 1,
          pageSize: 24,
          suggestion: null,
          smart: "used",
          related: [related.id],
        });
      })
    );
    const user = userEvent.setup();
    renderApp(<PublicJobList />, { as: "candidate", route: "/jobs", path: "/jobs" });
    const box = await screen.findByRole("searchbox", { name: "Search jobs" });
    await user.type(box, "react");
    expect(await screen.findByText("Press Enter to also find roles that match what you mean.")).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(await screen.findByText("Also showing roles that match what you meant.")).toBeInTheDocument();
    expect(seen.some((s) => s.includes("smart=1"))).toBe(true);
    const heading = screen.getByRole("heading", { name: "Related to what you meant" });
    const card = screen.getByRole("link", { name: new RegExp(related.title) });
    expect(heading.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("recommended and similar roles", () => {
  it("the candidate dashboard lists recommended roles as plain job cards — no score", async () => {
    renderApp(<CandidateDashboard />, { as: "candidate", route: "/app", path: "/app" });
    const heading = await screen.findByRole("heading", { name: "Recommended for you" });
    const section = heading.closest("section")!;
    await waitFor(() => expect(within(section).getAllByRole("link").length).toBeGreaterThan(0));
    expect(within(section).getAllByRole("link").length).toBeLessThanOrEqual(5);
    expect(section.textContent).not.toMatch(/\d+\s*%|match score/i);
    // Never a role the candidate already applied to.
    const applied = db.applications.filter((a) => a.candidateId === "u-cand-1").map((a) => a.jobId);
    for (const link of within(section).getAllByRole("link")) {
      expect(applied.some((id) => link.getAttribute("href")?.endsWith(`/jobs/${id}`))).toBe(false);
    }
  });

  it("no resume on the profile: one line inviting an upload, not an empty block", async () => {
    db.profiles.find((p) => p.userId === "u-cand-1")!.resume = null;
    renderApp(<CandidateDashboard />, { as: "candidate", route: "/app", path: "/app" });
    expect(await screen.findByText(/Add your resume and we'll suggest roles/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Upload a resume" })).toHaveAttribute("href", "/app/profile");
  });

  it("the recommendations failing leaves the rest of the dashboard working", async () => {
    server.use(http.get(`${API}/me/recommended-jobs`, () => HttpResponse.json({ error: { message: "Down" } }, { status: 500 })));
    renderApp(<CandidateDashboard />, { as: "candidate", route: "/app", path: "/app" });
    expect(await screen.findByText("Active applications")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Your applications" })).toBeInTheDocument();
  });

  it("a job's page lists similar roles for a guest, and nothing when there are none", async () => {
    // The fake server calls two open roles of the same type "similar".
    const job = db.jobs.find((j) => j.id === "job-2")!;
    const first = renderApp(<JobDetail />, { route: `/jobs/${job.id}`, path: "/jobs/:id" });
    expect(await screen.findByRole("heading", { name: "Similar roles" })).toBeInTheDocument();
    first.unmount();

    server.use(http.get(`${API}/jobs/:id/similar`, () => HttpResponse.json([])));
    renderApp(<JobDetail />, { route: `/jobs/${job.id}`, path: "/jobs/:id" });
    await screen.findByRole("heading", { name: job.title });
    expect(screen.queryByRole("heading", { name: "Similar roles" })).not.toBeInTheDocument();
  });
});

describe("super-admin — smart search", () => {
  const rhea = () => db.users.find((u) => u.id === "u-super-1")!;

  it("shows the search budget apart from scoring's, and saves the two search limits", async () => {
    const user = userEvent.setup();
    renderApp(<SuperAiUsage />, { as: rhea(), route: "/super/ai", path: "/super/ai" });
    expect(await screen.findByText("Search calls today")).toBeInTheDocument();
    expect(screen.getByText("of 1,500 allowed")).toBeInTheDocument();
    const hourly = screen.getByLabelText("New smart searches an hour, per person");
    expect(hourly).toHaveValue("30");
    const save = screen.getByRole("button", { name: "Save search limits" });
    expect(save).toBeDisabled();

    await user.clear(hourly);
    await user.type(hourly, "5000");
    expect(screen.getByText(/at most 1,000 an hour/)).toBeInTheDocument();
    expect(save).toBeDisabled();

    await user.clear(hourly);
    await user.type(hourly, "12");
    await user.click(save);
    expect(await screen.findByText("Search limits saved")).toBeInTheDocument();
    await waitFor(() => expect(db.settings.aiSearchesPerHour).toBe(12));
    // The scoring limits are their own form and were not touched.
    expect(db.settings.aiDailyCalls).toBe(1000);
  });
});
