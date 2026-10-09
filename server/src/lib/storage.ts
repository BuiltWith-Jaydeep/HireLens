// File storage — Backblaze B2 through its S3-compatible API (phases.md B6).
//
// File bytes never pass through the API on their way in (Vercel caps request
// bodies at 4.5 MB): the browser PUTs straight to a presigned URL, and reads
// follow a short-lived presigned GET. The server itself reads an upload once,
// to check and compress it.
//
// Keys here are LOGICAL ("resumes/u-1/abc.pdf", "tmp/…"): the environment's
// folder (STORAGE_PREFIX — dev / prod / test) is added inside this file, so a
// key stored in the database is the same in every environment.
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { config } from "../config.js";

export interface StoredObject {
  size: number;
  contentType: string;
}

export interface PresignedPut {
  url: string;
  /** The browser must send exactly these headers with its PUT. */
  headers: Record<string, string>;
}

export interface DownloadOptions {
  fileName: string;
  contentType: string;
  /** true = show in the browser tab; false = save as a file. */
  inline: boolean;
  expiresIn?: number;
  /** Sent back by the bucket as the file's Cache-Control (logos only — B18). */
  cacheControl?: string;
}

export interface Storage {
  presignPut(key: string, options: { contentType: string; size: number; expiresIn?: number }): Promise<PresignedPut>;
  presignGet(key: string, options: DownloadOptions): Promise<string>;
  /** Null when there is no such object. */
  head(key: string): Promise<StoredObject | null>;
  /** The object's bytes; null when it doesn't exist. Throws when it is larger than `maxBytes`. */
  get(key: string, maxBytes: number): Promise<Uint8Array | null>;
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  copy(fromKey: string, toKey: string): Promise<void>;
  /** Deleting a missing object is not an error. */
  delete(key: string): Promise<void>;
}

export const PRESIGN_PUT_SECONDS = 10 * 60;
export const PRESIGN_GET_SECONDS = 60;
/** How long a browser may keep a company logo (owner decision 2026-10-08, B18). */
export const LOGO_CACHE_SECONDS = 60 * 60;

/** `filename` for old clients (ASCII only) + `filename*` for the real name. */
export function contentDisposition(fileName: string, inline: boolean): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  // RFC 5987: ' ( ) * must be percent-encoded too (encodeURIComponent leaves them) —
  // Backblaze answers 400 to a raw apostrophe here.
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

function isMissing(err: unknown): boolean {
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e?.name === "NotFound" || e?.name === "NoSuchKey" || e?.$metadata?.httpStatusCode === 404;
}

export function createS3Storage(settings = config.storage): Storage {
  const client = new S3Client({
    endpoint: settings.endpoint,
    region: settings.region,
    forcePathStyle: true,
    credentials: { accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey },
    // A bucket that doesn't answer is an error, never a request left hanging (B18).
    requestHandler: { connectionTimeout: 5_000, requestTimeout: 30_000 },
    // B2 doesn't take the SDK's newer default checksum headers.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  const Bucket = settings.bucket;
  const full = (key: string) => `${settings.prefix}/${key}`;

  return {
    async presignPut(key, { contentType, size, expiresIn = PRESIGN_PUT_SECONDS }) {
      // Type and length are part of the signature: a different file size or
      // type than the one that was presigned is refused by the bucket itself.
      const url = await getSignedUrl(
        client,
        new PutObjectCommand({ Bucket, Key: full(key), ContentType: contentType, ContentLength: size }),
        { expiresIn, signableHeaders: new Set(["content-type", "content-length"]) }
      );
      return { url, headers: { "Content-Type": contentType } };
    },

    presignGet(key, { fileName, contentType, inline, expiresIn = PRESIGN_GET_SECONDS, cacheControl }) {
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket,
          Key: full(key),
          ResponseContentType: contentType,
          ResponseContentDisposition: contentDisposition(fileName, inline),
          ...(cacheControl ? { ResponseCacheControl: cacheControl } : {}),
        }),
        { expiresIn }
      );
    },

    async head(key) {
      try {
        const out = await client.send(new HeadObjectCommand({ Bucket, Key: full(key) }));
        return { size: out.ContentLength ?? 0, contentType: out.ContentType ?? "application/octet-stream" };
      } catch (err) {
        if (isMissing(err)) return null;
        throw err;
      }
    },

    async get(key, maxBytes) {
      try {
        const out = await client.send(new GetObjectCommand({ Bucket, Key: full(key) }));
        if ((out.ContentLength ?? 0) > maxBytes) throw new Error(`stored object ${key} is larger than ${maxBytes} bytes`);
        if (!out.Body) return null;
        return await out.Body.transformToByteArray();
      } catch (err) {
        if (isMissing(err)) return null;
        throw err;
      }
    },

    async put(key, bytes, contentType) {
      await client.send(new PutObjectCommand({ Bucket, Key: full(key), Body: bytes, ContentType: contentType }));
    },

    async copy(fromKey, toKey) {
      await client.send(
        new CopyObjectCommand({
          Bucket,
          Key: full(toKey),
          CopySource: `${Bucket}/${full(fromKey).split("/").map(encodeURIComponent).join("/")}`,
        })
      );
    },

    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key: full(key) }));
    },
  };
}

let current: Storage | undefined;

/** The app's storage. Created on first use, so importing this file costs nothing. */
export function storage(): Storage {
  return (current ??= createS3Storage());
}

/** Tests swap in an in-memory stand-in (test/helpers/fakeStorage.ts). */
export function setStorage(next: Storage | undefined): void {
  current = next;
}
