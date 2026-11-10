import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import NotFoundPage from "./NotFoundPage";
import { renderApp } from "../test/render";

describe("404 page", () => {
  it("guests get Go home and Browse jobs at once, and see the address they typed", async () => {
    renderApp(<NotFoundPage />, { as: null, route: "/jobz?token=secret", path: "*" });
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByText("/jobz")).toBeInTheDocument();
    expect(screen.queryByText(/secret/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Go home/ })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: /Browse jobs/ })).toHaveAttribute("href", "/jobs");
  });

  it("a signed-in person gets their own dashboard", () => {
    renderApp(<NotFoundPage />, { as: "recruiter", route: "/nope", path: "*" });
    expect(screen.getByRole("link", { name: /Go to your dashboard/ })).toHaveAttribute("href", "/recruiter");
  });
});
