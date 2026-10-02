import { describe, expect, test } from "bun:test";
import request from "supertest";
import { createApp } from "../src/app.js";

describe("GET /api/health", () => {
  test("answers 200 JSON with ok + db up + time", async () => {
    const res = await request(createApp()).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.body.ok).toBe(true);
    expect(res.body.db).toBe("up");
    expect(Number.isNaN(Date.parse(res.body.time))).toBe(false);
    expect(res.headers["x-request-id"]).toBeTruthy();
    expect(res.headers["x-powered-by"]).toBeUndefined();
  }, 30_000);
});
