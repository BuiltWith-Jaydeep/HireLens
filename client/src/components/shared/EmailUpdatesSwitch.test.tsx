// B15 — the "email me about updates" switch and the web copy of an email.
// Through MSW → the fake server.
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { EmailUpdatesSwitch } from "./EmailUpdatesSwitch";
import NotificationsPage from "../../pages/shared/NotificationsPage";
import EmailViewPage from "../../pages/public/EmailViewPage";
import { renderApp } from "../../test/render";
import { API, server } from "../../test/msw/server";

describe("email me about updates", () => {
  it("is on by default, turns off, and stays off when the page is opened again", async () => {
    const first = renderApp(<EmailUpdatesSwitch />, { as: "candidate" });
    const toggle = await screen.findByRole("switch", { name: "Email me about updates" });
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "false"));
    first.unmount();

    renderApp(<EmailUpdatesSwitch />, { as: "candidate" });
    const again = await screen.findByRole("switch", { name: "Email me about updates" });
    await waitFor(() => expect(again).toHaveAttribute("aria-checked", "false"));
    await userEvent.click(again);
    await waitFor(() => expect(again).toHaveAttribute("aria-checked", "true"));
    // Let the 5 s window pass so the save lands before the test ends (the fake
    // server is then left as it was).
    await new Promise((r) => setTimeout(r, 5600));
  }, 20_000);

  it("goes back when the server refuses", async () => {
    server.use(http.patch(`${API}/me/email-updates`, () => HttpResponse.json({ error: { message: "Down" } }, { status: 500 })));
    renderApp(<EmailUpdatesSwitch />, { as: "admin" });
    const toggle = await screen.findByRole("switch", { name: "Email me about updates" });
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));
    await userEvent.click(toggle);
    // Shown at once, saved only after the 5 s Undo window; refused → it goes back.
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "false"));
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"), { timeout: 8000 });
    expect((await screen.findAllByText("Down")).length).toBeGreaterThan(0);
  }, 20_000);

  it("Undo inside the window sends nothing", async () => {
    let sent = 0;
    server.use(
      http.patch(`${API}/me/email-updates`, () => {
        sent += 1;
        return HttpResponse.json({ enabled: false, paused: false });
      })
    );
    renderApp(<EmailUpdatesSwitch />, { as: "candidate" });
    const toggle = await screen.findByRole("switch", { name: "Email me about updates" });
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "false"));
    await userEvent.click(await screen.findByRole("button", { name: /Undo/ }));
    await waitFor(() => expect(toggle).toHaveAttribute("aria-checked", "true"));
    expect(sent).toBe(0);
  });

  it("sits on the recruiter's notifications page, not on the admin's (theirs is on the company profile)", async () => {
    const recruiter = renderApp(<NotificationsPage />, { as: "recruiter" });
    expect(await screen.findByRole("switch", { name: "Email me about updates" })).toBeInTheDocument();
    recruiter.unmount();

    renderApp(<NotificationsPage />, { as: "admin" });
    await screen.findByRole("heading", { name: "Notifications" });
    expect(screen.queryByRole("switch", { name: "Email me about updates" })).not.toBeInTheDocument();
  });
});

describe("the web copy of an email", () => {
  const open = () => renderApp(<EmailViewPage />, { route: "/email/abc.def", path: "/email/:token" });

  it("shows the job title and the counts the link carries", async () => {
    server.use(
      http.get(`${API}/email-view/:token`, () =>
        HttpResponse.json({
          kind: "job-closed",
          title: "Frontend Developer",
          meter: { label: "Seats filled", value: 3, of: 4 },
          split: { title: "How 20 applications ended", parts: [{ label: "Selected", value: 3 }, { label: "Withdrew", value: 17 }] },
          table: { title: "Where candidates were at the close", rows: [{ label: "Interview", value: "2" }] },
        })
      )
    );
    open();
    expect(await screen.findByRole("heading", { name: "The closing report" })).toBeInTheDocument();
    expect(screen.getByText(/"Frontend Developer"/)).toBeInTheDocument();
    expect(screen.getByText("3 of 4")).toBeInTheDocument();
    expect(screen.getByText("Withdrew")).toBeInTheDocument();
    expect(screen.getByText("Interview")).toBeInTheDocument();
  });

  it("an old or changed link says it has expired", async () => {
    server.use(http.get(`${API}/email-view/:token`, () => HttpResponse.json({ error: { message: "This link has expired." } }, { status: 404 })));
    open();
    expect(await screen.findByRole("heading", { name: "This link has expired" })).toBeInTheDocument();
  });
});
