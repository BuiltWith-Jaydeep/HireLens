// UI tests for the multi-company auth flows: the hidden super-admin gate,
// login → email code, the verify page, both company-aware signup wizards and
// the admin's Access requests tab.

import { choose, comboShowing, optionsOf } from "../../test/select";
import { fakeAccountStatus, setFakeGatePassphrase } from "../../test/fake-server/auth";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LoginForm from "./LoginForm";
import RecruiterSignupForm from "./RecruiterSignupForm";
import CompanySignupForm from "./CompanySignupForm";
import VerifyEmailPage from "../../pages/VerifyEmailPage";
import Recruiters from "../../pages/admin/Recruiters";
import { renderApp } from "../../test/render";
import { latestCode } from "../../test/fixtures";
import * as api from "../../lib/api";
import { registerCandidate, registerCompany } from "../../lib/api";
import { forgetSignupPassword, holdSignupPassword } from "./signupPassword";
import { useSessionStore } from "../../stores/sessionStore";
import { COMPANY_SIZE_LABEL, COMPANY_SIZES } from "@shared/types";
import { withActor } from "../../test/withActor";
import { heldApprovalDecision, heldApprovalTicket } from "./approvalTicket";

const approveCompanyRequest = withActor(api.approveCompanyRequest);
const getCompanyRequests = withActor(api.getCompanyRequests);

afterEach(() => {
  vi.unstubAllEnvs();
  sessionStorage.clear();
});

/** Trace a circle of radius r around the gate's logo with pointer moves. */
async function drawLoop(r = 60) {
  const gate = screen.getByTestId("lens-gate");
  gate.getBoundingClientRect = () => ({ left: 200, top: 100, width: 120, height: 40, right: 320, bottom: 140, x: 200, y: 100, toJSON: () => ({}) });
  const cx = 260;
  const cy = 120;
  await act(async () => {
    for (let i = 0; i <= 26; i++) {
      const a = (2 * Math.PI * i) / 24;
      window.dispatchEvent(new MouseEvent("pointermove", { clientX: cx + r * Math.cos(a), clientY: cy + r * Math.sin(a) }));
    }
  });
}

const login = () =>
  renderApp(<LoginForm />, { route: "/login", path: "/login", extraPaths: ["/super", "/recruiter", "/app", "/verify-email", "/setup-account"] });

describe("hidden super-admin gate on the login page", () => {
  it("shows nothing until a full circle is drawn around the logo", async () => {
    login();
    expect(screen.queryByLabelText("Passphrase")).toBeNull();
    await drawLoop(400); // far from the logo: ignored
    expect(screen.queryByLabelText("Passphrase")).toBeNull();
    await drawLoop();
    expect(await screen.findByLabelText("Passphrase")).toBeInTheDocument();
  });

  it("a wrong passphrase makes the field quietly disappear — nothing else happens", async () => {
    setFakeGatePassphrase("right one");
    login();
    await drawLoop();
    await userEvent.type(await screen.findByLabelText("Passphrase"), "wrong{Enter}");
    await waitFor(() => expect(screen.queryByLabelText("Passphrase")).toBeNull());
    expect(useSessionStore.getState().user).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("the right passphrase opens the super-admin panel", async () => {
    setFakeGatePassphrase("right one");
    login();
    await drawLoop();
    await userEvent.type(await screen.findByLabelText("Passphrase"), "right one{Enter}");
    expect(await screen.findByText("at /super")).toBeInTheDocument();
    expect(useSessionStore.getState().user?.role).toBe("superadmin");
  });

  it("nothing on the page offers a super-admin login", () => {
    login();
    expect(screen.queryByRole("button", { name: /super/i })).toBeNull();
  });
});

describe("login → email code", () => {
  it("an unverified candidate is sent to the code screen", async () => {
    await registerCandidate({ firstName: "Neel", surname: "Shah", email: "neel@example.com", mobile: "9876543210", password: "Secret#123", location: "Surat", skills: ["React"] });
    login();
    await userEvent.type(screen.getByLabelText("Email Address"), "neel@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "Secret#123");
    await userEvent.click(screen.getByRole("button", { name: "Log In" }));
    expect(await screen.findByText("at /verify-email")).toBeInTheDocument();
  });

  it("a pending recruiter is told whose approval they're waiting for", async () => {
    login();
    await userEvent.type(screen.getByLabelText("Email Address"), "nikhil@hirelens.com");
    await userEvent.type(screen.getByLabelText("Password"), "Password1!");
    await userEvent.click(screen.getByRole("button", { name: "Log In" }));
    expect(await screen.findByText(/waiting for its admin's approval/)).toBeInTheDocument();
  });
});

describe("verify-email page", () => {
  const neel = { firstName: "Neel", surname: "Shah", email: "neel@example.com", mobile: "9876543210", password: "Secret#123", location: "Surat", skills: ["React"] };

  afterEach(() => forgetSignupPassword());

  it("straight after signup the password is already held: only the code is asked for", async () => {
    await registerCandidate(neel);
    holdSignupPassword("neel@example.com", "Secret#123");
    renderApp(<VerifyEmailPage />, { route: "/verify-email?email=neel@example.com", path: "/verify-email", extraPaths: ["/app"] });
    expect(screen.queryByLabelText(/Your password/)).toBeNull();
    await userEvent.type(screen.getByLabelText("Digit 1"), await latestCode("neel@example.com"));
    expect(await screen.findByText("at /app")).toBeInTheDocument();
    expect(useSessionStore.getState().user?.email).toBe("neel@example.com");
  });

  it("from the link in the email the password is asked for too, and code + password sign the candidate in", async () => {
    await registerCandidate(neel);
    renderApp(<VerifyEmailPage />, { route: "/verify-email?email=neel@example.com", path: "/verify-email", extraPaths: ["/app"] });
    await userEvent.type(screen.getByLabelText(/Your password/), "Secret#123");
    await userEvent.type(screen.getByLabelText("Digit 1"), await latestCode("neel@example.com"));
    expect(await screen.findByText("at /app")).toBeInTheDocument();
  });

  it("NEGATIVE (audit GA-001): the right code without the signup password does not sign anyone in", async () => {
    await registerCandidate(neel);
    renderApp(<VerifyEmailPage />, { route: "/verify-email?email=neel@example.com", path: "/verify-email", extraPaths: ["/app"] });
    // The code is typed first: with no password, nothing is sent.
    await userEvent.type(screen.getByLabelText("Digit 1"), await latestCode("neel@example.com"));
    await userEvent.click(screen.getByRole("button", { name: "Verify email" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/password/i);
    expect(useSessionStore.getState().user).toBeNull();
    expect(screen.queryByText("at /app")).toBeNull();

    // A wrong password with the right code is refused with the one shared answer.
    await userEvent.type(screen.getByLabelText(/Your password/), "Not#MyPass1");
    await userEvent.click(screen.getByRole("button", { name: "Verify email" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/code or password isn't right/);
    expect(useSessionStore.getState().user).toBeNull();
  });

  it("explains a wrong code in the same words as a wrong password", async () => {
    await registerCandidate(neel);
    holdSignupPassword("neel@example.com", "Secret#123");
    renderApp(<VerifyEmailPage />, { route: "/verify-email?email=neel@example.com", path: "/verify-email" });
    await userEvent.type(screen.getByLabelText("Digit 1"), "000000");
    expect(await screen.findByRole("alert")).toHaveTextContent(/code or password isn't right/);
    // The password field comes back so both can be checked.
    expect(screen.getByLabelText(/Your password/)).toBeInTheDocument();
  });

  // BUG-007 follow-up (review): the server's ticket only answers a decided
  // request ONCE — its hash is cleared on that read. A reload right after
  // must not lose the decision, so the client keeps its own copy too.
  describe("a decision survives a reload", () => {
    // A real reload tears the page down WITHOUT running React's cleanups (the
    // "forget when they leave" effect), and keeps only sessionStorage. RTL's
    // unmount() runs those cleanups, so put back what a reload would have kept.
    function unmountLikeReload(view: { unmount: () => void }) {
      const kept = Object.entries(sessionStorage);
      view.unmount();
      sessionStorage.clear();
      for (const [k, v] of kept) sessionStorage.setItem(k, v);
    }

    async function awaitingCompany() {
      await registerCompany({
        fullName: "Kiran Shah",
        email: "kiran@loomcraft.in",
        mobile: "9812312312",
        password: "Loom#2026",
        designation: "Founder",
        company: {
          name: "Loomcraft Textiles",
          website: "https://loomcraft.in",
          linkedInUrl: "https://www.linkedin.com/company/loomcraft",
          industryId: "textiles-crafts",
          size: "11-50",
          hqCity: "Surat",
          about: "Loomcraft weaves and sells handloom textiles across India.",
        },
      });
      const view = renderApp(<VerifyEmailPage />, {
        route: "/verify-email?email=kiran@loomcraft.in",
        path: "/verify-email",
        extraPaths: ["/login"],
      });
      await userEvent.type(screen.getByLabelText(/Your password/), "Loom#2026");
      await userEvent.type(screen.getByLabelText("Digit 1"), await latestCode("kiran@loomcraft.in"));
      expect(await screen.findByText("Your company is in the review queue.")).toBeInTheDocument();
      return view;
    }

    it("approved: a reload during the hand-off still shows 'You're approved', not a blank screen", async () => {
      const view = await awaitingCompany();
      const req = (await getCompanyRequests("u-super-1")).find((r) => r.applicant.email === "kiran@loomcraft.in")!;
      await approveCompanyRequest("u-super-1", req.id);
      // The real page's trigger for this (besides the 20s poll) is coming back
      // to the tab (TanStack Query listens for visibilitychange) — simulate that
      // instead of waiting out the interval.
      act(() => {
        window.dispatchEvent(new Event("visibilitychange"));
      });

      await waitFor(() => expect(screen.getByRole("heading", { name: /You're approved/i })).toBeInTheDocument(), { timeout: 5000 });
      expect(heldApprovalDecision()).toMatchObject({ status: "approved", companyName: "Loomcraft Textiles" });

      // Reload: a fresh mount, fresh query cache — only sessionStorage survives.
      unmountLikeReload(view);
      renderApp(<VerifyEmailPage />, { route: "/verify-email", path: "/verify-email", extraPaths: ["/login"] });
      expect(screen.getByText(/You're approved/i)).toBeInTheDocument();
      expect(screen.queryByText(/Enter the email you signed up with/)).toBeNull();
    });

    it("rejected: a reload keeps showing the outcome until the person leaves", async () => {
      const view = await awaitingCompany();
      const req = (await getCompanyRequests("u-super-1")).find((r) => r.applicant.email === "kiran@loomcraft.in")!;
      await withActor(api.rejectCompanyRequest)("u-super-1", req.id, "Could not verify the company.");
      act(() => {
        window.dispatchEvent(new Event("visibilitychange"));
      });

      await waitFor(() => expect(screen.getByRole("heading", { name: /not approved/i })).toBeInTheDocument(), { timeout: 5000 });
      expect(heldApprovalDecision()).toMatchObject({ status: "rejected", companyName: "Loomcraft Textiles" });

      unmountLikeReload(view);
      renderApp(<VerifyEmailPage />, { route: "/verify-email", path: "/verify-email", extraPaths: ["/signup"] });
      expect(screen.getByRole("heading", { name: /not approved/i })).toBeInTheDocument();

      // Only forgotten once they actually leave (here: the "Sign up again" link).
      expect(heldApprovalTicket()).not.toBeNull();
      await userEvent.click(screen.getByRole("link", { name: /Sign up again/i }));
      expect(heldApprovalDecision()).toBeNull();
      expect(heldApprovalTicket()).toBeNull();
    });
  });
});

describe("recruiter signup wizard", () => {
  const open = () => renderApp(<RecruiterSignupForm />, { route: "/signup/recruiter", path: "/signup/recruiter", extraPaths: ["/verify-email"] });

  async function step1(name: string, email: string) {
    await userEvent.type(screen.getAllByRole("textbox")[0], name);
    await userEvent.type(screen.getByPlaceholderText("name@company.com"), email);
    await userEvent.type(screen.getByPlaceholderText("9876543210"), "9876512345");
    await userEvent.type(screen.getByPlaceholderText("••••••••"), "Pooja#2026");
    // Only the current card is exposed to assistive tech (the others are aria-hidden).
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
  }

  it("accepts names like D'Souza and offers non-overlapping size bands", async () => {
    open();
    await userEvent.type(screen.getAllByRole("textbox")[0], "Joseph D'Souza");
    expect(screen.queryByText(/Use letters, spaces/)).toBeNull();
    const sizes = (await optionsOf((await screen.findAllByRole("combobox", { hidden: true }))[0]!)).map((o) => o.text);
    // Nothing is preselected: the list opens on "Choose a size", then the six bands.
    expect(sizes).toEqual(["Choose a size", ...COMPANY_SIZES.map((s) => COMPANY_SIZE_LABEL[s])]);
  });

  it("explains that the company must be registered by its admin first", async () => {
    open();
    await step1("Pooja Kulkarni", "pooja@nowhere.in");
    await userEvent.type(await screen.findByRole("textbox", { name: "Company name" }), "Nowhere Ltd");
    await choose(await comboShowing(/Choose a size/), "11-50");
    await choose(await comboShowing(/Choose your designation/), "Recruiter");
    await choose(await comboShowing(/Choose an industry/), "retail-fashion");
    await userEvent.type(screen.getByPlaceholderText("e.g. Surat"), "Pune");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await userEvent.type(screen.getByPlaceholderText("yourcompany.com"), "nowhere.in");
    await userEvent.type(screen.getByPlaceholderText("linkedin.com/company/…"), "https://www.linkedin.com/in/pooja");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Send request" }));
    expect(await screen.findByText(/We couldn't find “Nowhere Ltd” on HireLens/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Register your company/ })).toBeInTheDocument();
  });
});

describe("company signup wizard", () => {
  it("registers the company and moves on to the email code", async () => {
    renderApp(<CompanySignupForm />, { route: "/signup/company", path: "/signup/company", extraPaths: ["/verify-email"] });
    await userEvent.type(screen.getAllByRole("textbox")[0], "Kiran D'Costa");
    await userEvent.type(screen.getByPlaceholderText("you@yourcompany.com"), "kiran@loomcraft.in");
    await userEvent.type(screen.getByPlaceholderText("9876543210"), "9812312312");
    await choose(await comboShowing(/Choose your designation/), "Founder");
    await userEvent.type(screen.getByPlaceholderText("••••••••"), "Loom#2026");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));

    const companyName = await screen.findByRole("textbox", { name: "Company name" });
    await userEvent.type(companyName, "Loomcraft Textiles");
    await choose(await comboShowing(/Choose an industry/), "textiles-crafts");
    await choose(await comboShowing(/Choose a size/), "51-200");
    await userEvent.type(screen.getByPlaceholderText("e.g. Surat"), "Surat");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));

    await userEvent.type(screen.getByPlaceholderText("yourcompany.com"), "loomcraft.in");
    await userEvent.type(screen.getByPlaceholderText("linkedin.com/company/…"), "https://www.linkedin.com/company/loomcraft");
    await userEvent.type(
      screen.getByPlaceholderText(/What does the company do/),
      "Loomcraft weaves and prints cotton fabric for boutique labels across India."
    );
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Register company" }));
    expect(await screen.findByText("at /verify-email")).toBeInTheDocument();
    await latestCode("kiran@loomcraft.in");
  });

  it("refuses a website that already has a company", async () => {
    renderApp(<CompanySignupForm />, { route: "/signup/company", path: "/signup/company" });
    await userEvent.type(screen.getAllByRole("textbox")[0], "Someone Else");
    await userEvent.type(screen.getByPlaceholderText("you@yourcompany.com"), "someone@hirelens.com");
    await userEvent.type(screen.getByPlaceholderText("9876543210"), "9812312312");
    await choose(await comboShowing(/Choose your designation/), "Founder");
    await userEvent.type(screen.getByPlaceholderText("••••••••"), "Loom#2026");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    const companyName = await screen.findByRole("textbox", { name: "Company name" });
    await userEvent.type(companyName, "HireLens");
    await choose(await comboShowing(/Choose an industry/), "it-software");
    await choose(await comboShowing(/Choose a size/), "11-50");
    await userEvent.type(screen.getByPlaceholderText("e.g. Surat"), "Bengaluru");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await userEvent.type(screen.getByPlaceholderText("yourcompany.com"), "www.hirelens.com");
    await userEvent.type(screen.getByPlaceholderText("linkedin.com/company/…"), "https://www.linkedin.com/company/hl");
    await userEvent.type(screen.getByPlaceholderText(/What does the company do/), "A company description that is certainly longer than fifty characters.");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Register company" }));
    expect(await screen.findByText(/already on HireLens — each company has exactly one admin/)).toBeInTheDocument();
  });
});

describe("admin → Access requests tab", () => {
  const cardOf = async (name: string) =>
    (await screen.findByText(name, { selector: "p" })).closest(`[aria-label="Request from ${name}"]`) as HTMLElement;

  it("approves a verified request after a confirm", async () => {
    renderApp(<Recruiters />, { as: "admin", route: "/admin/recruiters?tab=requests", path: "/admin/recruiters" });
    expect(await screen.findByRole("tab", { name: "Access requests (2)" })).toHaveAttribute("aria-selected", "true");
    const card = await cardOf("Nikhil Rao");
    expect(within(card).getByText("No warnings")).toBeInTheDocument();
    await userEvent.click(within(card).getByRole("button", { name: "Approve" }));
    const dialog = await screen.findByRole("dialog", { name: "Approve Nikhil Rao?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Approve" }));
    await waitFor(async () => expect(await fakeAccountStatus("u-rec-7")).toBe("active"));
  });

  it("shows the impersonation warnings, and rejecting needs a reason", async () => {
    renderApp(<Recruiters />, { as: "admin", route: "/admin/recruiters?tab=requests", path: "/admin/recruiters" });
    const card = await cardOf("Amit Verma");
    expect(within(card).getByText(/Same name as an existing person here: Amit Verma/)).toBeInTheDocument();
    await userEvent.click(within(card).getByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("dialog", { name: "Reject Amit Verma?" });
    const go = within(dialog).getByRole("button", { name: "Reject request" });
    expect(go).toBeDisabled();
    await userEvent.type(within(dialog).getByRole("textbox"), "We don't know this person.");
    expect(go).toBeEnabled();
    await userEvent.click(go);
    await waitFor(async () => expect(await fakeAccountStatus("u-rec-8")).toBe("rejected"));
  });
});
