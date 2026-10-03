// B6 — the REAL bucket, one small round trip (owner decision 2026-10-03: rule
// tests use the in-memory fake; this file proves Backblaze behaves the way the
// fake pretends). Everything is written under test/ and deleted again.
// About 15 calls to B2 per run (free tier: 2,500 of each class a day).
import { afterAll, describe, expect, test } from "bun:test";
import { config } from "../src/config.js";
import { createS3Storage } from "../src/lib/storage.js";
import { mustFixture } from "./helpers/fakeStorage.js";

const T = 60_000;
const s3 = createS3Storage({ ...config.storage, prefix: "test" });
const run = `smoke${Date.now().toString(36)}`;
const tmpKey = `tmp/${run}`;
const finalKey = `resumes/${run}/cv.pdf`;
const body = mustFixture("resume", "A01_standard_one_page.pdf");

afterAll(async () => {
  for (const key of [tmpKey, finalKey, `${tmpKey}x`]) await s3.delete(key).catch(() => undefined);
});

describe("Backblaze B2 (S3-compatible API)", () => {
  test("tests write under test/, never dev/ or prod/", () => {
    expect(config.storage.prefix).toBe("test");
  });

  test("a presigned PUT accepts exactly the file that was presigned", async () => {
    const put = await s3.presignPut(tmpKey, { contentType: "application/pdf", size: body.length });
    expect(new URL(put.url).searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host");
    expect(new URL(put.url).pathname).toContain(`/test/${tmpKey}`);

    // Another size, or another type, breaks the signature: the bucket itself refuses it.
    const smaller = await s3.presignPut(`${tmpKey}x`, { contentType: "application/pdf", size: 10 });
    expect((await fetch(smaller.url, { method: "PUT", headers: smaller.headers, body })).status).toBe(403);
    expect((await fetch(put.url, { method: "PUT", headers: { "Content-Type": "text/html" }, body })).status).toBe(403);
    expect(await s3.head(`${tmpKey}x`)).toBeNull();

    expect((await fetch(put.url, { method: "PUT", headers: put.headers, body })).status).toBe(200);
    expect(await s3.head(tmpKey)).toEqual({ size: body.length, contentType: "application/pdf" });
  }, T);

  test("read, overwrite, copy and delete", async () => {
    const read = await s3.get(tmpKey, body.length);
    expect(Buffer.from(read!).equals(Buffer.from(body))).toBe(true);
    let tooBig = "";
    try {
      await s3.get(tmpKey, 10);
    } catch (err) {
      tooBig = (err as Error).message;
    }
    expect(tooBig).toContain("larger than 10 bytes");

    const shorter = body.slice(0, 500);
    await s3.put(tmpKey, shorter, "application/pdf"); // the compressed copy replaces the upload
    expect((await s3.head(tmpKey))?.size).toBe(500);

    await s3.copy(tmpKey, finalKey);
    expect(await s3.head(finalKey)).toEqual({ size: 500, contentType: "application/pdf" });
    await s3.delete(tmpKey);
    expect(await s3.head(tmpKey)).toBeNull();
    expect(await s3.get(tmpKey, 100)).toBeNull();
    await s3.delete(tmpKey); // deleting what is gone is not an error
  }, T);

  test("a presigned GET serves the file with OUR type and file name — inline to preview, attachment to download", async () => {
    const name = "Résumé – Anne-Marie D'Souza.pdf";
    const preview = await fetch(await s3.presignGet(finalKey, { fileName: name, contentType: "application/pdf", inline: true }));
    expect(preview.status).toBe(200);
    expect(preview.headers.get("content-type")).toBe("application/pdf");
    expect(preview.headers.get("content-disposition")).toMatch(/^inline; filename="R_sum_ _ Anne-Marie D'Souza\.pdf"; filename\*=UTF-8''R%C3%A9sum/);
    expect((await preview.arrayBuffer()).byteLength).toBe(500);

    const download = await fetch(await s3.presignGet(finalKey, { fileName: name, contentType: "application/pdf", inline: false }));
    expect(download.headers.get("content-disposition")).toMatch(/^attachment; /);

    // Without the signature there is no access: the bucket is private.
    const bare = new URL(await s3.presignGet(finalKey, { fileName: name, contentType: "application/pdf", inline: true }));
    expect((await fetch(bare.origin + bare.pathname)).status).toBeGreaterThanOrEqual(400);
  }, T);

  test("CORS: the app's origin may PUT from the browser; another site may not", async () => {
    const put = await s3.presignPut(`${tmpKey}x`, { contentType: "application/pdf", size: 10 });
    const preflight = (origin: string) =>
      fetch(put.url, {
        method: "OPTIONS",
        headers: { Origin: origin, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type" },
      });
    const ours = await preflight("http://localhost:5173");
    expect(ours.status).toBe(200);
    expect(ours.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    const theirs = await preflight("https://evil.example");
    expect(theirs.headers.get("access-control-allow-origin")).toBeNull();
  }, T);
});
