import { describe, expect, test } from "bun:test";
import request from "supertest";
import { z } from "zod";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { describeError, HttpError } from "../src/lib/errors.js";
import { scrubEvent } from "../src/lib/monitoring.js";
import { validate } from "../src/middleware/validate.js";

const app = createApp({
  extendApi(api) {
    api.get("/_test/http-error", () => {
      throw new HttpError(409, "Your request is waiting for approval.", "Wait for the review.", "pending-approval", {
        email: "a@b.co",
      });
    });
    api.get("/_test/crash", () => {
      throw new Error("secret database detail");
    });
    api.get("/_test/async-crash", async () => {
      await Promise.resolve();
      throw new Error("secret async detail");
    });
    api.post(
      "/_test/validate",
      validate({ body: z.object({ email: z.email("Enter a valid email address.") }) }),
      (req, res) => {
        res.json(req.body);
      }
    );
    api.get(
      "/_test/query",
      validate({ query: z.object({ page: z.coerce.number().int().min(1) }) }),
      (req, res) => {
        res.json(req.query);
      }
    );
  },
});

describe("error shape", () => {
  test("unknown route → 404 { error: { message } }", async () => {
    for (const path of ["/api/nope", "/nope"]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(404);
      expect(typeof res.body.error.message).toBe("string");
    }
  });

  test("HttpError → its exact status and body", async () => {
    const res = await request(app).get("/api/_test/http-error");
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: {
        message: "Your request is waiting for approval.",
        action: "Wait for the review.",
        code: "pending-approval",
        data: { email: "a@b.co" },
      },
    });
  });

  test("a plain Error → 500 generic message, nothing leaked", async () => {
    for (const path of ["/api/_test/crash", "/api/_test/async-crash"]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(500);
      expect(res.body).toEqual({
        error: { message: "Something went wrong on our side — please try again." },
      });
      expect(res.text).not.toContain("secret");
      expect(res.text).not.toContain("at ");
    }
  });

  test("Zod failure → 400 with a readable message", async () => {
    const res = await request(app).post("/api/_test/validate").send({ email: "nope" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { message: "Enter a valid email address." } });
  });

  test("valid body passes through, unknown keys stripped", async () => {
    const res = await request(app).post("/api/_test/validate").send({ email: "a@b.co", role: "admin" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ email: "a@b.co" });
  });

  test("query is validated and replaced with the parsed value", async () => {
    const ok = await request(app).get("/api/_test/query?page=2");
    expect(ok.body).toEqual({ page: 2 });
    const bad = await request(app).get("/api/_test/query?page=0");
    expect(bad.status).toBe(400);
  });

  test("malformed JSON → 400, oversize body → 413", async () => {
    const bad = await request(app)
      .post("/api/_test/validate")
      .set("Content-Type", "application/json")
      .send("{not json");
    expect(bad.status).toBe(400);
    expect(typeof bad.body.error.message).toBe("string");
    expect(bad.headers["x-request-id"]).toBeTruthy();

    const big = await request(app)
      .post("/api/_test/validate")
      .send({ email: "a@b.co", pad: "x".repeat(1024 * 1024 + 1) });
    expect(big.status).toBe(413);
    expect(big.headers["x-request-id"]).toBeTruthy();
  });
});

describe("500 log (audit GE-014)", () => {
  test("keeps the name, code and frames, masks emails, drops the rest of the message", () => {
    const err = Object.assign(new Error("duplicate key for amit@x.com\nDETAIL: Key (email)=(amit@x.com)"), { code: "23505" });
    const line = describeError(err);
    expect(line).toContain("Error [23505]: duplicate key for <email>");
    expect(line).not.toContain("amit@x.com");
    expect(line).not.toContain("DETAIL");
    expect(line).toContain("at ");
    expect(describeError("boom")).toBe("non-Error thrown (string)");
  });
});

describe("config", () => {
  const good = { JWT_SECRET: "x".repeat(48), DATABASE_URL: "postgresql://u:p@localhost/db", S3_ENDPOINT: "https://s3.eu-central-003.backblazeb2.com", S3_REGION: "eu-central-003", S3_BUCKET: "b", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s" };

  test("defaults for everything optional", () => {
    const config = loadConfig(good);
    expect(config.port).toBe(5000);
    expect(config.nodeEnv).toBe("development");
    expect(config.clientUrl).toBe("http://localhost:5173");
    expect(config.jwtExpiresIn).toBe("1d");
  });

  test("missing JWT_SECRET → start-up error naming it", () => {
    expect(() => loadConfig({})).toThrow(/JWT_SECRET is missing/);
  });

  test("bad values are named too", () => {
    expect(() => loadConfig({ ...good, PORT: "abc" })).toThrow(/PORT/);
    expect(() => loadConfig({ JWT_SECRET: "short" })).toThrow(/JWT_SECRET: must be at least 32/);
  });

  test("a Vercel production deployment is production without NODE_ENV (audit GA-007)", () => {
    expect(loadConfig({ ...good, VERCEL: "1", VERCEL_ENV: "production" }).isProduction).toBe(true);
    expect(loadConfig({ ...good, VERCEL: "1", VERCEL_ENV: "preview" }).nodeEnv).toBe("development");
    expect(loadConfig({ ...good, NODE_ENV: "test", VERCEL_ENV: "production" }).isTest).toBe(true);
  });

  test("CLIENT_URL falls back to the Vercel deployment URL", () => {
    expect(loadConfig({ ...good, VERCEL_URL: "x.vercel.app" }).clientUrl).toBe("https://x.vercel.app");
    expect(loadConfig({ ...good, CLIENT_URL: "https://hl.app", VERCEL_URL: "x.vercel.app" }).clientUrl).toBe(
      "https://hl.app"
    );
  });
});

describe("config — database", () => {
  test("missing DATABASE_URL → start-up error naming it", () => {
    expect(() => loadConfig({ JWT_SECRET: "x".repeat(48) })).toThrow(/DATABASE_URL is missing/);
  });

  test("a non-postgres DATABASE_URL is refused", () => {
    expect(() => loadConfig({ JWT_SECRET: "x".repeat(48), DATABASE_URL: "mysql://x" })).toThrow(/DATABASE_URL/);
  });
});

describe("error reports to Sentry carry nothing personal (B19 step 8)", () => {
  test("no user, no request, the message cut to one line with emails masked", () => {
    const event = scrubEvent({
      type: undefined,
      user: { email: "asha@example.com" },
      request: { url: "https://x.app/api/me", cookies: { hl_session: "x" } },
      breadcrumbs: [{ message: "x" }],
      exception: { values: [{ type: "PrismaClientKnownRequestError", value: "Unique failed for asha@example.com\nINSERT INTO ..." }] },
    });
    expect(event.user).toBeUndefined();
    expect(event.request).toBeUndefined();
    expect(event.breadcrumbs).toBeUndefined();
    expect(event.exception?.values?.[0]?.value).toBe("Unique failed for <email>");
  });
});
