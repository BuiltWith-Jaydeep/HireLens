// An in-memory stand-in for the bucket (owner decision 2026-10-03): the rule
// tests run fast, offline and without spending Backblaze's daily quota. The
// real bucket is exercised by test/storage.b2.test.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { contentDisposition, setStorage, type Storage } from "../../src/lib/storage.js";

export const FAKE_HOST = "https://fake-storage.test";

export interface FakeStorage extends Storage {
  objects: Map<string, { bytes: Uint8Array; contentType: string }>;
  /** What the browser does with a presigned URL: put the bytes in the bucket. */
  browserPut(key: string, bytes: Uint8Array, contentType?: string): void;
  keys(prefix?: string): string[];
}

export function createFakeStorage(): FakeStorage {
  const objects = new Map<string, { bytes: Uint8Array; contentType: string }>();
  return {
    objects,
    browserPut(key, bytes, contentType = "application/pdf") {
      objects.set(key, { bytes, contentType });
    },
    keys(prefix = "") {
      return [...objects.keys()].filter((k) => k.startsWith(prefix)).sort();
    },
    async presignPut(key, { contentType, size }) {
      return { url: `${FAKE_HOST}/put/${key}?size=${size}`, headers: { "Content-Type": contentType } };
    },
    async presignGet(key, { fileName, contentType, inline, expiresIn, cacheControl }) {
      const query = new URLSearchParams({ type: contentType, disposition: contentDisposition(fileName, inline) });
      if (expiresIn) query.set("expires", String(expiresIn));
      if (cacheControl) query.set("cache", cacheControl);
      return `${FAKE_HOST}/get/${key}?${query}`;
    },
    async head(key) {
      const o = objects.get(key);
      return o ? { size: o.bytes.length, contentType: o.contentType } : null;
    },
    async get(key, maxBytes) {
      const o = objects.get(key);
      if (!o) return null;
      if (o.bytes.length > maxBytes) throw new Error(`stored object ${key} is larger than ${maxBytes} bytes`);
      return o.bytes;
    },
    async put(key, bytes, contentType) {
      objects.set(key, { bytes, contentType });
    },
    async copy(fromKey, toKey) {
      const o = objects.get(fromKey);
      if (!o) throw new Error(`copy: no object ${fromKey}`);
      objects.set(toKey, { ...o });
    },
    async delete(key) {
      objects.delete(key);
    },
  };
}

/** Swap the app's storage for a fresh fake; returns it. */
export function useFakeStorage(): FakeStorage {
  const fake = createFakeStorage();
  setStorage(fake);
  return fake;
}

// ------------------------------------------------------------ fixtures ---

export const FIXTURES = join(import.meta.dir, "..", "fixtures", "uploads");
/** The full generated sets (large files too) — next to PROJECT/, outside the repo. */
const RESOURCES = join(import.meta.dir, "..", "..", "..", "..", "Resources", "Testing Docs");

export interface Expected {
  file: string;
  group: string;
  what: string;
  verdict: "accept" | "warn" | "reject";
  layer: "browser" | "presign" | "confirm" | "content" | "—";
  expect: string;
  sizeBytes: number;
}

export const expectedResumes = JSON.parse(readFileSync(join(FIXTURES, "resume.expected.json"), "utf8")) as Expected[];
export const expectedLogos = JSON.parse(readFileSync(join(FIXTURES, "logo.expected.json"), "utf8")) as Expected[];

/**
 * The name a fixture has in the repo. The very-long-name case is stored under a
 * short name — git on Windows can't add a 190-character file name — and the
 * tests still upload it under its long one.
 */
const repoName = (file: string) => file.replace(/(_very_long_file_name)+/, "_very_long_file_name");

/** A fixture's bytes — from the repo, else from Resources/ (the big ones); null when absent. */
export function fixture(kind: "resume" | "logo", file: string): Uint8Array | null {
  for (const path of [join(FIXTURES, kind, repoName(file)), join(RESOURCES, kind === "resume" ? "Resume" : "Logo", "files", file)]) {
    try {
      return new Uint8Array(readFileSync(path));
    } catch {
      // try the next place
    }
  }
  return null;
}

/** A fixture that must exist in the repo. */
export function mustFixture(kind: "resume" | "logo", file: string): Uint8Array {
  const bytes = fixture(kind, file);
  if (!bytes) throw new Error(`missing fixture ${kind}/${file}`);
  return bytes;
}
