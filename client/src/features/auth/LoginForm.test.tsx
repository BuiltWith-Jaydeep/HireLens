import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LoginForm from "./LoginForm";
import { renderApp } from "../../test/render";
import { useSessionStore } from "../../stores/sessionStore";
import * as api from "../../lib/api";
import { withActor } from "../../test/withActor";

const setUserStatus = withActor(api.setUserStatus);

const login = () =>
  renderApp(<LoginForm />, {
    route: "/login",
    path: "/login",
    extraPaths: ["/recruiter", "/admin", "/app"],
  });

async function submit(email: string, password = "Password1!") {
  await userEvent.type(screen.getByLabelText("Email address"), email);
  await userEvent.type(screen.getByLabelText("Password"), password);
  await userEvent.click(screen.getByRole("button", { name: "Log in" }));
}

describe("login with email + password", () => {
  it("logs a recruiter in with email + password", async () => {
    login();
    await submit("amit@hirelens.com");
    expect(await screen.findByText("at /recruiter")).toBeInTheDocument();
    expect(useSessionStore.getState().user?.role).toBe("recruiter");
  });

  it("refuses a disabled account with a clear message", async () => {
    login();
    await submit("farhan@hirelens.com"); // seeded as disabled
    expect(await screen.findByText(/account has been disabled/)).toBeInTheDocument();
    expect(useSessionStore.getState().user).toBeNull();
  });

  it("lets a re-enabled account in again", async () => {
    await setUserStatus("u-admin-1", "u-rec-4", "active");
    login();
    await submit("farhan@hirelens.com");
    expect(await screen.findByText("at /recruiter")).toBeInTheDocument();
  });

  it("Log In stays clickable with nothing typed: it says what is missing and sends nothing", async () => {
    login();
    const button = screen.getByRole("button", { name: "Log in" });
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(await screen.findByText(/Enter the email you signed up with/)).toBeInTheDocument();
    expect(screen.getByText(/Enter your password/)).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toHaveFocus();
    expect(useSessionStore.getState().user).toBeNull();
  });

  it("Keep me signed in says what each choice means, and no robot check shows on a normal login", async () => {
    login();
    expect(screen.getByText(/signed out when you close the browser/)).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText("Keep me signed in"));
    expect(screen.getByText(/stay signed in on this device for a day/)).toBeInTheDocument();
    expect(screen.queryByTestId("human-check")).toBeNull();
  });

  it("offers no one-click demo logins — every login types a real password", () => {
    login();
    expect(screen.queryByText(/demo/i)).toBeNull();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).not.toEqual(expect.arrayContaining([expect.stringMatching(/Candidate|Recruiter|Admin/)]));
  });
});
