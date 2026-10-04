// The AI key pool (B15b): the keys of the server's environment plus the ones
// the super-admin added from the app (the AiKey table, sealed with
// KEYS_SECRET). Gemini keys first, then the backup's; inside a provider the
// environment's keys come first. A key is never logged or sent to a browser —
// only its fingerprint (the id) and its last 4 characters.
import { createHash } from "node:crypto";
import type { AiProvider } from "@shared/types/index.js";
import { config } from "../config.js";
import { prisma } from "./db.js";
import { unseal } from "./secretBox.js";

export interface PoolKey {
  /** A fingerprint of the key. */
  id: string;
  provider: AiProvider;
  key: string;
  source: "env" | "app";
  last4: string;
  /** Switched off by the super-admin, or stored under another KEYS_SECRET. */
  disabled: boolean;
  unreadable: boolean;
}

export const fingerprint = (key: string): string => createHash("sha256").update(key).digest("hex").slice(0, 12);

/** Vercel functions share no memory: each one re-reads the table this often. */
const POOL_TTL_MS = 30_000;
let cached: { at: number; pool: PoolKey[] } | null = null;
export function forgetAiPool(): void {
  cached = null;
}

/** Every key, switched off or not, in the order they are tried. */
export async function loadAiPool(): Promise<PoolKey[]> {
  if (cached && Date.now() - cached.at < POOL_TTL_MS) return cached.pool;
  const rows = await prisma.aiKey.findMany({ orderBy: { createdAt: "asc" } });
  const off = new Set(rows.filter((r) => r.disabled).map((r) => r.fingerprint));
  const fromEnv: PoolKey[] = config.ai.keys.map(({ provider, key }) => {
    const id = fingerprint(key);
    return { id, provider, key, source: "env", last4: key.slice(-4), disabled: off.has(id), unreadable: false };
  });
  const known = new Set(fromEnv.map((k) => k.id));
  const fromApp: PoolKey[] = rows
    .filter((r) => r.secret !== null && !known.has(r.fingerprint))
    .map((r) => {
      const key = unseal(r.secret!);
      return {
        id: r.fingerprint,
        provider: r.provider === "groq" ? "groq" : "gemini",
        key: key ?? "",
        source: "app",
        last4: r.last4,
        disabled: r.disabled || key === null,
        unreadable: key === null,
      };
    });
  const all = [...fromEnv, ...fromApp];
  const pool = [...all.filter((k) => k.provider === "gemini"), ...all.filter((k) => k.provider === "groq")];
  cached = { at: Date.now(), pool };
  return pool;
}
