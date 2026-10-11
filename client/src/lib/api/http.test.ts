// The HTTP transport (phases.md B4), answered by MSW.

import { afterEach, describe, expect, it, vi } from "vitest";
import { http as route, HttpResponse } from "msw";
import { API, server } from "../../test/msw/server";
import { DEMO_USERS, refusal } from "../../test/fixtures";
import { respond } from "../../test/fake-server/respond";
import { requireFakeSession, setFakeSession } from "../../test/fake-server/session";
import { useSessionStore } from "../../stores/sessionStore";
import { ApiError } from "./client";
import { http, NETWORK_ERROR_MESSAGE, SESSION_ENDED_NOTICE, setSessionEndedHandler } from "./http";

afterEach(() => {
  setSessionEndedHandler(null);
  useSessionStore.setState({ user: null });
});

describe("http", () => {
  it("returns the JSON of a successful call (GET /api/health)", async () => {
    server.use(route.get(`${API}/health`, () => HttpResponse.json({ ok: true, db: "up" })));
    expect(await http.get("/health")).toEqual({ ok: true, db: "up" });
  });

  it("sends the cookie, a JSON body and the query string", async () => {
    let seen: { type: string | null; body: unknown; url: string } | undefined;
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    server.use(
      route.post(`${API}/echo`, async ({ request }) => {
        seen = {
          type: request.headers.get("content-type"),
          body: await request.json(),
          url: request.url,
        };
        return HttpResponse.json({ id: "job-1" }, { status: 201 });
      })
    );
    const out = await http.post("/echo", { title: "Dev" }, { query: { page: 2, q: "a b", skip: undefined } });
    expect(out).toEqual({ id: "job-1" });
    expect(fetchSpy.mock.calls[0][1]).toMatchObject({ method: "POST", credentials: "include" });
    fetchSpy.mockRestore();
    expect(seen).toEqual({
      type: "application/json",
      body: { title: "Dev" },
      url: `${API}/echo?page=2&q=a+b`,
    });
  });

  it("returns undefined for an empty answer (204)", async () => {
    server.use(route.delete(`${API}/thing`, () => new HttpResponse(null, { status: 204 })));
    expect(await http.delete("/thing")).toBeUndefined();
  });

  it("turns the server's error body into an ApiError, keeping action, code and data", async () => {
    server.use(
      route.post(`${API}/auth/login`, () =>
        HttpResponse.json(
          {
            error: {
              message: "Verify your email first.",
              action: "Enter the code we emailed you.",
              code: "verify-email",
              data: { email: "a@b.co" },
            },
          },
          { status: 403 }
        )
      )
    );
    const err = await refusal(http.post("/auth/login", {}, { auth: false }));
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      message: "Verify your email first.",
      status: 403,
      action: "Enter the code we emailed you.",
      code: "verify-email",
      data: { email: "a@b.co" },
    });
  });

  it("a proxy's 502 / 503 / 504 says the server is unavailable, with what to do (CL-023)", async () => {
    server.use(route.get(`${API}/broken`, () => new HttpResponse("<html>Bad gateway</html>", { status: 502 })));
    const err = await refusal(http.get("/broken"));
    expect(err.status).toBe(502);
    expect(err.message).toBe("HireLens is temporarily unavailable.");
    expect(err.action).toMatch(/wait a minute/i);
  });

  it("any other error answer that is not JSON keeps the general message", async () => {
    server.use(route.get(`${API}/broken`, () => new HttpResponse("oops", { status: 500 })));
    const err = await refusal(http.get("/broken"));
    expect(err.status).toBe(500);
    expect(err.message).toBe("Something went wrong on our side — please try again.");
  });

  it("says the server can't be reached on a network failure", async () => {
    server.use(route.get(`${API}/health`, () => HttpResponse.error()));
    const err = await refusal(http.get("/health"));
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe(NETWORK_ERROR_MESSAGE);
  });

  it("ends the session on a 401 from an authenticated call — once", async () => {
    server.use(route.get(`${API}/jobs`, () => respond(() => requireFakeSession())));
    useSessionStore.setState({ user: DEMO_USERS.recruiter });
    const toLogin = vi.fn();
    setSessionEndedHandler(toLogin);

    const [a, b] = await Promise.all([refusal(http.get("/jobs")), refusal(http.get("/jobs"))]);
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(useSessionStore.getState().user).toBeNull();
    expect(toLogin).toHaveBeenCalledTimes(1);
    expect(toLogin).toHaveBeenCalledWith(SESSION_ENDED_NOTICE);
  });

  it("keeps the session on a public call's 401 (wrong password)", async () => {
    server.use(
      route.post(`${API}/auth/login`, () =>
        HttpResponse.json({ error: { message: "Invalid credentials" } }, { status: 401 })
      )
    );
    useSessionStore.setState({ user: DEMO_USERS.candidate });
    const toLogin = vi.fn();
    setSessionEndedHandler(toLogin);

    const err = await refusal(http.post("/auth/login", { email: "x", password: "y" }, { auth: false }));
    expect(err.message).toBe("Invalid credentials");
    expect(useSessionStore.getState().user).toEqual(DEMO_USERS.candidate);
    expect(toLogin).not.toHaveBeenCalled();
  });

  it("fails a call that no handler answers", async () => {
    await expect(http.get("/nobody-home")).rejects.toBeInstanceOf(ApiError);
  });
});

describe("fake server", () => {
  it("answers a mock function's result as JSON, with the fake session as the actor", async () => {
    server.use(route.get(`${API}/auth/me`, () => respond(() => requireFakeSession())));
    setFakeSession(DEMO_USERS.admin);
    expect(await http.get("/auth/me")).toEqual(DEMO_USERS.admin);
  });

  it("answers a thrown ApiError in the server's error shape", async () => {
    server.use(
      route.get(`${API}/thing`, () =>
        respond(() => {
          throw new ApiError("Wait a day.", 429, "Try again tomorrow.", { code: "cooldown", data: { until: "x" } });
        })
      )
    );
    expect(await refusal(http.get("/thing"))).toMatchObject({
      message: "Wait a day.",
      status: 429,
      action: "Try again tomorrow.",
      code: "cooldown",
      data: { until: "x" },
    });
  });
});
