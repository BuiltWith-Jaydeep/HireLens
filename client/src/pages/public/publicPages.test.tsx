// Phase 9: the contact form, the /stories page and the reworked landing sections.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ContactPage from "./ContactPage";
import StoriesPage from "./StoriesPage";
import RoleDoors from "../../components/landing/RoleDoors";
import Stories from "../../components/landing/Stories";
import Statement from "../../components/landing/Statement";
import { renderApp } from "../../test/render";
import * as api from "../../lib/api";

// jsdom has no matchMedia: a pointer that is not fine, and no reduced-motion preference.
beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => vi.restoreAllMocks());

const message = "The board is lovely, but I could not find where to see my notes.";

async function fillValid(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Your name"), "Riya Shah");
  await user.type(screen.getByLabelText("Email"), "riya@example.com");
  await user.click(screen.getByLabelText("Feedback"));
  await user.type(screen.getByLabelText("Message"), message);
}

describe("contact page", () => {
  const open = () => renderApp(<ContactPage />, { as: null, route: "/contact", path: "/contact" });

  it("shows the other ways to reach the team beside the form", () => {
    open();
    expect(screen.getByRole("heading", { name: "Talk to us." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Instagram/ })).toHaveAttribute("href", expect.stringContaining("instagram.com"));
    expect(screen.getByRole("link", { name: /GitHub/ })).toHaveAttribute("href", expect.stringContaining("/issues"));
    expect(screen.getByRole("link", { name: /Help/ })).toHaveAttribute("href", "/help");
    expect(screen.getByRole("form", { name: "Contact form" })).toBeInTheDocument();
  });

  it("send is never disabled: an empty send counts the gaps and puts the cursor on the first", async () => {
    const send = vi.spyOn(api, "sendContactMessage").mockResolvedValue();
    const user = userEvent.setup();
    open();
    const button = screen.getByRole("button", { name: /Send message/ });
    expect(button).toBeEnabled();
    await user.click(button);
    expect(await screen.findByText("4 fields need attention.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Your name")).toHaveFocus());
    expect(send).not.toHaveBeenCalled();
  });

  it("sends exactly the four fields (and the hidden one, empty) then thanks the visitor", async () => {
    const send = vi.spyOn(api, "sendContactMessage").mockResolvedValue();
    const user = userEvent.setup();
    open();
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: /Send message/ }));
    expect(await screen.findByText("Message sent.")).toBeInTheDocument();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({
      name: "Riya Shah",
      email: "riya@example.com",
      topic: "feedback",
      message,
      website: "",
      turnstileToken: undefined,
    });
  });

  it("a filled hidden field is sent as typed, so the server can drop it", async () => {
    const send = vi.spyOn(api, "sendContactMessage").mockResolvedValue();
    const user = userEvent.setup();
    const { container } = open();
    await fillValid(user);
    fireEvent.change(container.querySelector(".ct-trap input")!, { target: { value: "https://spam.example" } });
    await user.click(screen.getByRole("button", { name: /Send message/ }));
    await waitFor(() => expect(send).toHaveBeenCalled());
    expect(send.mock.calls[0]![0]).toMatchObject({ website: "https://spam.example" });
  });

  it("two quick presses send one message", async () => {
    let release: () => void = () => {};
    const send = vi.spyOn(api, "sendContactMessage").mockImplementation(() => new Promise<void>((r) => (release = r)));
    const user = userEvent.setup();
    open();
    await fillValid(user);
    const button = screen.getByRole("button", { name: /Send message/ });
    await user.click(button);
    await user.click(screen.getByRole("button", { name: /Sending/ }));
    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => release());
    expect(await screen.findByText("Message sent.")).toBeInTheDocument();
  });

  it("a refusal from the server is said in words and the typing is kept", async () => {
    vi.spyOn(api, "sendContactMessage").mockRejectedValue(
      new api.ApiError("Too many messages for now.", 429, "Try again in a little while, or message us on Instagram.")
    );
    const user = userEvent.setup();
    open();
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: /Send message/ }));
    const alert = await screen.findByText("Too many messages for now.");
    expect(within(alert.closest("[role=alert]") as HTMLElement).getByText(/message us on Instagram/)).toBeInTheDocument();
    expect(screen.getByLabelText("Message")).toHaveValue(message);
  });

  it("the message box counts characters against the real limit", async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByLabelText("Message"), "hello");
    expect(screen.getByText("5 / 2000")).toBeInTheDocument();
  });
});

describe("stories page", () => {
  it("follows one hire through all four roles, in order, with a screen for each step", () => {
    renderApp(<StoriesPage />, { as: null, route: "/stories", path: "/stories" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("One hire, told by the people in it.");
    const steps = within(screen.getByRole("list", { name: "One hire, step by step" })).getAllByRole("listitem");
    expect(steps).toHaveLength(7);
    for (const role of ["Super-admin", "Company admin", "Recruiter", "Candidate"]) {
      expect(within(screen.getByRole("list", { name: "One hire, step by step" })).getAllByText(role).length).toBeGreaterThan(0);
    }
  });

  it("every example is labelled as an example, two per role, with the not-real-customers line", () => {
    renderApp(<StoriesPage />, { as: null, route: "/stories", path: "/stories" });
    const wall = screen.getByRole("region", { name: "Example stories" });
    const quotes = within(wall).getAllByRole("figure");
    expect(quotes).toHaveLength(8);
    for (const q of quotes) expect(within(q).getByText("Example story")).toBeInTheDocument();
    expect(within(wall).getByText(/not quotes from real customers/)).toBeInTheDocument();
    for (const role of ["Candidate", "Recruiter", "Company admin", "Super-admin"]) {
      expect(quotes.filter((q) => within(q).queryByText(role))).toHaveLength(2);
    }
    // No stars, ratings or percentages dressed up as measurements.
    expect(wall.textContent).not.toMatch(/★|\d+\s?%|\d\/5/);
  });
});

describe("landing: pick your side", () => {
  it("keeps the three destinations and tells each role what happens next", () => {
    renderApp(<RoleDoors />, { as: null });
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/signup/candidate", "/signup/recruiter", "/signup/company"]);
    expect(links.map((l) => l.textContent)).toEqual([
      expect.stringContaining("Join as a candidate"),
      expect.stringContaining("Join as a recruiter"),
      expect.stringContaining("Register your company"),
    ]);
    for (const link of links) expect(within(link).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getAllByText(/6-digit code/)).toHaveLength(3);
  });
});

describe("landing: role stories", () => {
  it("has previous and next buttons, arrow keys and a counter, and the same five stories", () => {
    const scrollBy = vi.fn();
    Element.prototype.scrollBy = scrollBy;
    renderApp(<Stories />, { as: null });
    expect(screen.getAllByRole("article")).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Previous story" })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("button", { name: "Next story" }));
    expect(scrollBy).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole("group", { name: /Stories by role/ }), { key: "ArrowRight" });
    expect(scrollBy).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("link", { name: "Read the full stories" })).toHaveAttribute("href", "/stories");
  });
});

describe("landing: opening statement", () => {
  it("keeps the sentence word for word, with the pipeline picture described for screen readers", () => {
    const { container } = renderApp(<Statement />, { as: null });
    const text = container.querySelector(".lp-statement-text")!;
    expect(text.textContent!.replace(/\s+/g, " ").trim()).toBe(
      "HireLens replaces the spreadsheet, the email thread and the group chat with one pipeline that everyone in the hire can see."
    );
    expect(screen.getByRole("img", { name: /settle into one pipeline/ })).toBeInTheDocument();
  });
});
