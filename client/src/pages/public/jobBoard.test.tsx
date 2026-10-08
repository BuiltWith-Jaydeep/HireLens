// The public job board is paged on the server (phases.md B10): numbered pages,
// the page number in the URL, search and filters over every job.
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PublicJobList from "./PublicJobList";
import { pageList } from "../../lib/utils/pageList";
import { renderApp } from "../../test/render";
import { db } from "../../test/fake-server/store";
import { JOBS_PAGE_SIZE } from "../../lib/api";

/** Enough published jobs for three pages (the seed has 8 public ones). */
function addJobs(count: number) {
  const template = db.jobs.find((j) => j.id === "job-1")!;
  for (let i = 1; i <= count; i++) {
    db.jobs.push({
      ...structuredClone(template),
      id: `job-extra-${i}`,
      title: `Warehouse Associate ${i}`,
      createdAt: new Date(Date.UTC(2020, 0, i)).toISOString(),
    });
  }
}
const pages = () => screen.getByRole("navigation", { name: "Job results" });

describe("public job board — pages", () => {
  it("shows one page of jobs with numbered pages, and the page lives in the URL", async () => {
    const user = userEvent.setup();
    addJobs(50);
    renderApp(<PublicJobList />, { route: "/jobs", path: "/jobs" });
    expect(await screen.findByText(/58 roles open — showing 1–24/)).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(JOBS_PAGE_SIZE);
    expect(within(pages()).getByRole("button", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
    expect(within(pages()).getByRole("button", { name: "Previous" })).toBeDisabled();

    await user.click(within(pages()).getByRole("button", { name: "Page 3" }));
    expect(await screen.findByText(/showing 49–58/)).toBeInTheDocument();
    expect(within(pages()).getByRole("button", { name: "Page 3" })).toHaveAttribute("aria-current", "page");
    expect(within(pages()).getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("opens straight on the page in the link, and a page past the end falls back to the last one", async () => {
    addJobs(50);
    renderApp(<PublicJobList />, { route: "/jobs?page=9", path: "/jobs" });
    expect(await screen.findByText(/showing 49–58/)).toBeInTheDocument();
  });

  it("a search runs over every page and starts again at page 1", async () => {
    const user = userEvent.setup();
    addJobs(50);
    renderApp(<PublicJobList />, { route: "/jobs?page=2", path: "/jobs" });
    expect(await screen.findByText(/showing 25–48/)).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Search jobs" }), "Associate 50");
    expect(await screen.findByText("1 role match your filters")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Job results" })).not.toBeInTheDocument();
  });

  it("a search that finds nothing offers the server's suggestion", async () => {
    const user = userEvent.setup();
    renderApp(<PublicJobList />, { route: "/jobs", path: "/jobs" });
    await screen.findByText(/roles open/);
    await user.type(screen.getByRole("searchbox", { name: "Search jobs" }), "enginer");
    const suggestion = await screen.findByRole("button", { name: /engineer/i });
    await user.click(suggestion);
    await waitFor(() => expect(screen.getByText(/match your filters/)).toBeInTheDocument());
  });

  it("the page list keeps the first, the last and the neighbours, with gaps", () => {
    expect(pageList(1, 1)).toEqual([1]);
    expect(pageList(1, 3)).toEqual([1, 2, 3]);
    expect(pageList(6, 12)).toEqual([1, null, 5, 6, 7, null, 12]);
    expect(pageList(3, 12)).toEqual([1, 2, 3, 4, null, 12]);
    expect(pageList(12, 12)).toEqual([1, null, 11, 12]);
  });
});
