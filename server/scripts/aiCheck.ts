// `bun run ai:check` — asks every configured AI key one tiny question and prints
// its position and the outcome. Never prints a key. Uses one request per key.
//
// `bun run ai:check --real` — puts each key, ALONE, through the real work of
// services/scoring.ts with the test kit's files: score a resume, judge a file
// that isn't one, read a scanned PDF (Gemini only) and match a resume with a
// job. Prints each answer. 3–4 requests per key; they count in the day's budget
// of the database in server/.env.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "../src/config.js";
import { setAiTransport } from "../src/lib/ai.js";
import { prisma } from "../src/lib/db.js";
import { judgeMatch, judgeResume } from "../src/services/scoring.js";

const question = 'Reply with the JSON object {"ok":true}';

async function ask(provider: "gemini" | "groq", key: string): Promise<string> {
  const started = Date.now();
  const res =
    provider === "gemini"
      ? await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.ai.models.gemini)}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({ contents: [{ parts: [{ text: question }] }], generationConfig: { responseMimeType: "application/json", maxOutputTokens: 20 } }),
        })
      : await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify({
            model: config.ai.models.groq,
            messages: [{ role: "user", content: question }],
            response_format: { type: "json_object" },
            max_completion_tokens: 300,
          }),
        });
  const body = (await res.json().catch(() => null)) as { error?: { status?: string; code?: string; message?: string } } | null;
  const reason = body?.error ? ` — ${body.error.status ?? body.error.code ?? "error"}: ${(body.error.message ?? "").split(key).join("<key>").slice(0, 140)}` : "";
  return `${res.ok ? "working" : `HTTP ${res.status}`} (${Date.now() - started} ms)${reason}`;
}

const file = (name: string) => new Uint8Array(readFileSync(join(import.meta.dir, "..", "test", "fixtures", "uploads", "resume", name)));
const JOB = {
  title: "Frontend Developer",
  description: "Build and maintain our React web app with a small product team.",
  requirements: ["3+ years of React", "TypeScript", "REST APIs", "Unit testing"],
  responsibilities: ["Ship features end to end", "Review code", "Improve performance"],
};

/** Each key on its own, so an answer can only have come from that key. */
async function realWork(): Promise<number> {
  const [resume, certificate, scan] = [file("A01_standard_one_page.pdf"), file("D06_course_certificate.pdf"), file("C01_scanned_image_only.pdf")];
  let bad = 0;
  const only = Number(process.argv.find((a) => a.startsWith("--key="))?.slice(6)) || 0;
  for (const [i, key] of config.ai.keys.entries()) {
    if (only && only !== i + 1) continue;
    setAiTransport(null, [key]);
    console.log(`\n#${i + 1} ${key.provider}`);
    const line = (label: string, ok: boolean, text: string) => {
      if (!ok) bad += 1;
      console.log(`  ${ok ? "ok  " : "FAIL"} ${label}: ${text}`);
    };
    const general = await judgeResume(null, resume);
    line("resume score", general.kind === "scored" && general.isResume, general.kind === "scored" ? `${general.score}/100 · ${general.feedback[0]}` : "no answer");
    const other = await judgeResume(null, certificate);
    line("not a resume", other.kind === "scored" && !other.isResume, other.kind === "scored" ? `isResume=${other.isResume} · ${other.feedback[0]}` : "no answer");
    if (key.provider === "gemini") {
      const scanned = await judgeResume(null, scan);
      line("scanned PDF", scanned.kind === "scored", scanned.kind === "scored" ? `${scanned.score}/100 · ${scanned.feedback[0]}` : "no answer");
    }
    const match = await judgeMatch(resume, JOB, "I have built two React dashboards.", null);
    line("job match", match !== null, match ? `${match.matchScore}/100 · ${match.aiSummary}` : "no answer");
  }
  await prisma.$disconnect();
  return bad;
}

if (process.argv.includes("--real")) process.exit((await realWork()) ? 1 : 0);

console.log(`Gemini model: ${config.ai.models.gemini} · Groq model: ${config.ai.models.groq} · ${config.ai.keys.length} key(s)`);
let bad = 0;
for (const [i, { provider, key }] of config.ai.keys.entries()) {
  const outcome = await ask(provider, key).catch((err: unknown) => `network error: ${err instanceof Error ? err.name : "unknown"}`);
  if (!outcome.startsWith("working")) bad += 1;
  console.log(`#${i + 1} ${provider}: ${outcome}`);
}
process.exit(bad ? 1 : 0);
