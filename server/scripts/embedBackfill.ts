// `bun run ai:embed` — gives numbers (embeddings, phases.md B13b) to every
// published job and every resume in use that has none yet, on the database in
// server/.env. Run it once after B13b, and again after changing
// GEMINI_EMBED_MODEL. Safe to repeat: a row that exists is skipped. Each new
// row is one embedding call and counts in the day's embedding budget. It also
// keeps the text of resumes that were read before the exact-word match existed
// (the file is read again; no AI call).
//
// `bun run ai:embed --reread` — first forgets what was read from resumes, so
// every resume is read again (after `db:seed:files --refresh` rewrote the demo
// files: a resume is otherwise read once per file and never again).
//
// `bun run ai:embed --check` — asks every Gemini key for one small embedding
// and prints its position and the outcome. Never prints a key.
import { config } from "../src/config.js";
import { embedState, setEmbedTransport } from "../src/lib/ai.js";
import { prisma } from "../src/lib/db.js";
import { fillEmbeddings, fillResumeTexts, waitingEmbeddings } from "../src/services/embeddings.js";

const geminiKeys = config.ai.keys.filter((k) => k.provider === "gemini").map((k) => k.key);

async function check(): Promise<number> {
  console.log(`Embedding model: ${config.ai.embedModel} · ${geminiKeys.length} Gemini key(s)`);
  let bad = 0;
  for (const [i, key] of geminiKeys.entries()) {
    const started = Date.now();
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.ai.embedModel)}:embedContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ content: { parts: [{ text: "hello" }] }, outputDimensionality: 768 }),
      }
    ).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { embedding?: { values?: number[] }; error?: { status?: string } } | null;
    const ok = res?.status === 200 && body?.embedding?.values?.length === 768;
    if (!ok) bad += 1;
    console.log(`#${i + 1} gemini: ${ok ? "working" : `HTTP ${res?.status ?? "network error"} ${body?.error?.status ?? ""}`} (${Date.now() - started} ms)`);
  }
  return bad;
}

async function backfill(): Promise<number> {
  setEmbedTransport(null);
  if (process.argv.includes("--reread")) {
    const gone = await prisma.$executeRaw`DELETE FROM "Embedding" WHERE "kind" IN ('resume', 'application')`;
    console.log(`Forgot ${gone} resume row(s): they will be read again.`);
  }
  console.log(`Embedding model: ${config.ai.embedModel} · ${await waitingEmbeddings()} row(s) waiting`);
  const total = { jobs: 0, resumes: 0, applications: 0 };
  for (;;) {
    const done = await fillEmbeddings(10 * 60_000);
    total.jobs += done.jobs;
    total.resumes += done.resumes;
    total.applications += done.applications;
    if (done.busy) {
      const state = await embedState();
      console.log(`Stopped: the AI can't be asked right now (${state.calls} embedding calls today, ${state.keys.working} of ${state.keys.total} keys working). Run it again later.`);
      break;
    }
    if (done.jobs + done.resumes + done.applications === 0) break;
  }
  let texts = 0;
  for (let n = await fillResumeTexts(10 * 60_000); n > 0; n = await fillResumeTexts(10 * 60_000)) texts += n;
  if (texts) console.log(`Kept the text of ${texts} resume(s) for the exact-word match.`);
  console.log(`Read ${total.jobs} job(s), ${total.resumes} resume(s) and ${total.applications} scanned application(s). ${await waitingEmbeddings()} still waiting.`);
  return 0;
}

const failed = process.argv.includes("--check") ? await check() : await backfill();
await prisma.$disconnect();
process.exit(failed ? 1 : 0);
