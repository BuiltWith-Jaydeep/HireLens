import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { RoleRoute } from "./RoleRoute";
import { renderApp } from "../test/render";
import { NAV } from "../components/shared/navConfig";

const Guarded = () => (
  <RoleRoute role="admin">
    <p>admin area</p>
  </RoleRoute>
);

describe("role access (frontend gating is UX only; backend RBAC later)", () => {
  it("admin reaches admin-only screens", async () => {
    renderApp(<Guarded />, { as: "admin", route: "/admin/recruiters", path: "/admin/recruiters", extraPaths: ["/recruiter", "/app", "/login"] });
    expect(await screen.findByText("admin area")).toBeInTheDocument();
  });

  it("a recruiter is sent to their own home instead of admin management", async () => {
    renderApp(<Guarded />, { as: "recruiter", route: "/admin/recruiters", path: "/admin/recruiters", extraPaths: ["/recruiter"] });
    expect(await screen.findByText("at /recruiter")).toBeInTheDocument();
    expect(screen.queryByText("admin area")).toBeNull();
  });

  it("a candidate is sent to their own home instead of admin management", async () => {
    renderApp(<Guarded />, { as: "candidate", route: "/admin/jobs", path: "/admin/jobs", extraPaths: ["/app"] });
    expect(await screen.findByText("at /app")).toBeInTheDocument();
  });

  it("a signed-out visitor is sent to login", async () => {
    renderApp(<Guarded />, { as: null, route: "/admin/jobs", path: "/admin/jobs", extraPaths: ["/login"] });
    expect(await screen.findByText("at /login")).toBeInTheDocument();
  });

  it("admin-only destinations appear only in the admin navigation", () => {
    const adminOnly = ["/admin/jobs", "/admin/recruiters", "/admin/users"];
    expect(NAV.admin.map((i) => i.to)).toEqual(expect.arrayContaining(adminOnly));
    for (const role of ["candidate", "recruiter"] as const) {
      expect(NAV[role].some((i) => i.to.startsWith("/admin"))).toBe(false);
    }
    expect(NAV.candidate.some((i) => i.to.startsWith("/recruiter"))).toBe(false);
  });
});
