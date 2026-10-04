// B14 — exam results and reading an exam PDF:
//   GET /api/jobs/:id/exam-results · GET /api/jobs/:id/exam-imports
//   POST /api/jobs/:id/stages/:stageId/exam-imports · DELETE /api/jobs/:id/exam-imports/:importId
//   POST /api/exam-text · GET /api/files/exams/…
// Ported from the scenarios of client/src/lib/api/exams.test.ts, plus what only
// the server can prove: who may read and import, the company scope, all-or-
// nothing, the kept file and its deletion, and that the AI reads a PDF only
// when its own text can't be used.
// Seed: job-8 has Exam 1 (id exam-1, "in it or past it") and Exam 2 (id
// exam-2, "only in it"); job-5 has one exam stage "Exam" (id exam).
import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import sharp from "sharp";
import request from "supertest";
import type { ExamImport, ExamResult } from "@shared/types/index.js";
import { AI_PDF_READS_PER_HOUR, MAX_AI_PDF_PAGES, type ExamTextResult } from "@shared/validation/exams.js";
import { EXAM_TYPE_BY_EXT } from "@shared/validation/upload.js";
import { createApp } from "../src/app.js";
import { backgroundSettled } from "../src/lib/background.js";
import { sweepExamFiles } from "../src/services/exams.js";
import { aiCalls, answer, useFakeAi } from "./helpers/ai.js";
import { clearRateLimits, loginAs } from "./helpers/auth.js";
import { DB_TIMEOUT, prisma, resetAndSeed } from "./helpers/db.js";
import { useFakeStorage, type FakeStorage } from "./helpers/fakeStorage.js";

const app = createApp();
const T = DB_TIMEOUT;
let fake: FakeStorage;
let neha: string; // admin of co-1
let ritu: string; // admin of co-2
let amit: string; // recruiter of co-1 (u-rec-1) — owns job-8 and job-5
let sara: string; // recruiter of co-1 (u-rec-2)
let rohan: string; // candidate of app-40

beforeAll(async () => {
  await resetAndSeed();
  await clearRateLimits();
  neha = await loginAs(app, "neha@hirelens.com");
  ritu = await loginAs(app, "ritu@threadline.in");
  amit = await loginAs(app, "amit@hirelens.com");
  sara = await loginAs(app, "sara@hirelens.com");
  const { candidate } = await prisma.application.findUniqueOrThrow({ where: { id: "app-40" }, select: { candidate: { select: { email: true } } } });
  rohan = await loginAs(app, candidate.email);
}, T);

beforeEach(async () => {
  fake = useFakeStorage();
  useFakeAi();
  await clearRateLimits();
});

type Method = "get" | "post" | "patch" | "delete";
const call = (method: Method, path: string, cookie?: string, body: object = {}) => {
  const req = request(app)[method](path).set("Cookie", cookie ?? "");
  return method === "get" || method === "delete" ? req : req.send(body);
};
const get = (path: string, cookie?: string) => call("get", path, cookie);
const post = (path: string, cookie?: string, body: object = {}) => call("post", path, cookie, body);
const message = (res: request.Response) => (res.body as { error: { message: string } }).error.message;

const XLSX = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);

/** Presign + the browser's PUT + confirm. Returns the confirm answer. */
async function sendFile(bytes: Uint8Array, fileName: string, cookie = amit) {
  const ext = fileName.slice(fileName.lastIndexOf("."));
  const contentType = EXAM_TYPE_BY_EXT[ext] ?? "application/octet-stream";
  const presigned = await post("/api/uploads/presign", cookie, { kind: "exam", fileName, contentType, size: bytes.length });
  if (presigned.status !== 200) return presigned;
  fake.browserPut(presigned.body.key, bytes, contentType);
  return post("/api/uploads/confirm", cookie, { key: presigned.body.key });
}
async function upload(bytes: Uint8Array = XLSX, fileName = "results.xlsx", cookie = amit): Promise<string> {
  const res = await sendFile(bytes, fileName, cookie);
  if (res.status !== 200) throw new Error(`upload failed: ${res.status} ${JSON.stringify(res.body)}`);
  return (res.body as { key: string }).key;
}

const row = (applicationId: string, obtained: number, total = 50, sourceRow = 2) => ({
  applicationId,
  absent: false,
  obtained,
  total,
  percentage: Math.round((obtained / total) * 10000) / 100,
  fileResult: null,
  sourceRow,
});
type Row = Omit<ReturnType<typeof row>, "obtained" | "total" | "percentage"> & {
  obtained: number | null;
  total: number | null;
  percentage: number | null;
};

/** Upload a file and confirm an import of `rows` into one exam stage. */
async function importRows(jobId: string, stageId: string, rows: Row[], cookie = amit, fileKey?: string) {
  return post(`/api/jobs/${jobId}/stages/${stageId}/exam-imports`, cookie, {
    fileName: "results.xlsx",
    source: "excel",
    fileKey: fileKey ?? (await upload()),
    rowCount: rows.length,
    rows,
    unmatched: 0,
    needsReview: 0,
    excluded: 0,
    invalid: 0,
  });
}
const resultsOf = async (jobId: string, cookie = amit) => (await get(`/api/jobs/${jobId}/exam-results`, cookie)).body as ExamResult[];
const importsOf = async (jobId: string, cookie = amit) => (await get(`/api/jobs/${jobId}/exam-imports`, cookie)).body as ExamImport[];
const stagesOf = async (jobId: string) =>
  (await prisma.application.findMany({ where: { jobId }, select: { id: true, stageId: true, outcome: true }, orderBy: { id: "asc" } })).map(
    (a) => [a.id, a.stageId ?? a.outcome]
  );

/** A real PDF whose words sit at column positions — what exam software exports. */
async function tablePdf(rows: string[][], pages = 1): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let p = 0; p < pages; p++) {
    const page = doc.addPage([595, 842]);
    rows.forEach((cells, i) => cells.forEach((cell, c) => page.drawText(cell, { x: 40 + c * 140, y: 780 - i * 18, size: 10, font })));
  }
  return doc.save();
}
/** A PDF with a picture on every page and no text — a scan. */
async function scanPdf(pages = 1): Promise<Uint8Array> {
  const png = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#eeeeee" } }).png().toBuffer();
  const doc = await PDFDocument.create();
  const image = await doc.embedPng(png);
  for (let p = 0; p < pages; p++) doc.addPage([595, 842]).drawImage(image, { x: 50, y: 500, width: 480, height: 300 });
  return doc.save();
}
const TABLE = [
  ["Candidate Name", "Email", "Marks", "Total"],
  ["Rohan Mehta", "rohan@example.com", "45", "50"],
  ["Ananya Rao", "ananya@example.com", "32", "50"],
];
const READ = { found: true, lines: ["Candidate Name | Email | Marks | Total", "Rohan Mehta | rohan@example.com | 4? | 50"] };
const readPdf = async (bytes: Uint8Array, cookie = amit) => post("/api/exam-text", cookie, { key: await upload(bytes, "results.pdf", cookie) });

describe("exam import", () => {
  test("normal: stores results against that job + stage, keeps the file, moves nobody — and they are still there on a new read", async () => {
    const before = await stagesOf("job-8");
    const res = await importRows("job-8", "exam-1", [row("app-40", 45), row("app-41", 20, 50, 3)]);
    expect(res.status).toBe(201);
    const { batch, results } = res.body as { batch: ExamImport; results: ExamResult[] };
    expect(batch).toMatchObject({ jobId: "job-8", stageId: "exam-1", stageName: "Exam 1", imported: 2, importedBy: "u-rec-1", importedByName: "Amit Verma" });
    expect(results.map((r) => [r.applicationId, r.stageId, r.percentage, r.attempt, r.candidateId])).toEqual([
      ["app-40", "exam-1", 90, 1, "u-cand-2"],
      ["app-41", "exam-1", 40, 1, "u-cand-3"],
    ]);
    // No silent moves.
    expect(await stagesOf("job-8")).toEqual(before);
    // The file moved from tmp/ to exams/<job>/ and the batch points at it.
    expect(fake.keys("tmp/")).toEqual([]);
    expect(fake.keys("exams/job-8/")).toEqual([batch.fileKey!]);
    expect(batch.fileSha256).toMatch(/^[0-9a-f]{64}$/);
    // A fresh read (a page refresh) finds them.
    expect((await resultsOf("job-8")).map((r) => r.id).sort()).toEqual(results.map((r) => r.id).sort());
    expect((await importsOf("job-8")).map((i) => i.id)).toEqual([batch.id]);
    // The admin's log has one row with counts only.
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: "exam.imported", targetId: "job-8" } });
    expect(log.summary).toBe('Imported 2 exam results into "Exam 1" of "Graduate Engineer Trainee" from results.xlsx.');
  }, T);

  test("normal: a re-import keeps earlier attempts; two exam stages stay independent for the same candidate", async () => {
    await importRows("job-8", "exam-1", [row("app-42", 20)]);
    await importRows("job-8", "exam-1", [row("app-42", 44)]);
    // app-46 is in Exam 2 — past Exam 1, which accepts "in it or past it".
    await importRows("job-8", "exam-1", [row("app-46", 30)]);
    await importRows("job-8", "exam-2", [row("app-46", 88, 100)]);
    const all = await resultsOf("job-8");
    expect(all.filter((r) => r.applicationId === "app-42").map((r) => [r.attempt, r.obtained])).toEqual([
      [1, 20],
      [2, 44],
    ]);
    expect(all.filter((r) => r.applicationId === "app-46").map((r) => [r.stageId, r.percentage, r.attempt]).sort()).toEqual([
      ["exam-1", 60, 1],
      ["exam-2", 88, 1],
    ]);
  }, T);

  test("normal: an Absent attempt carries no score; a closing job still takes results", async () => {
    const absent = await importRows("job-8", "exam-1", [{ ...row("app-41", 0), absent: true, obtained: null, total: null, percentage: null }]);
    expect((absent.body as { results: ExamResult[] }).results[0]).toMatchObject({ absent: true, obtained: null, percentage: null });
    // The board is still workable while the job waits for its close.
    expect((await call("patch", "/api/jobs/job-8/close-request", amit)).status).toBe(200);
    expect((await importRows("job-8", "exam-1", [row("app-40", 30)])).status).toBe(201);
    expect((await call("delete", "/api/jobs/job-8/close-request", amit)).status).toBe(200);
  }, T);

  test("edge: never writes into another job's application, and a stage id of another job is not this job's exam", async () => {
    // app-28 is job-5's applicant; job-5 even has a stage called "Exam".
    const wrong = await importRows("job-8", "exam-1", [row("app-28", 30)]);
    expect(wrong.status).toBe(400);
    expect(message(wrong)).toMatch(/isn't part of this job/);
    expect(await resultsOf("job-5")).toEqual([]);
    expect((await resultsOf("job-8")).every((r) => r.jobId === "job-8")).toBe(true);
    const otherStage = await importRows("job-8", "exam", [row("app-40", 30)]);
    expect(message(otherStage)).toMatch(/isn't an exam stage of this job/);
  }, T);

  test("edge: one bad row refuses the whole import and leaves nothing behind", async () => {
    const before = await prisma.examResult.count();
    const files = fake.keys("exams/");
    // Exam 2 accepts only candidates in it; app-45 is in Technical Interview. Rejected is not "past" Exam 1.
    expect(message(await importRows("job-8", "exam-2", [row("app-46", 70, 100), row("app-45", 70, 100, 3)]))).toMatch(/Currently in Technical Interview/);
    expect(message(await importRows("job-8", "exam-1", [row("app-49", 30)]))).toMatch(/Currently in Rejected/);
    expect(message(await importRows("job-8", "tech", [row("app-45", 30)]))).toMatch(/isn't an exam stage/);
    expect(message(await importRows("job-8", "exam-1", [row("app-40", 30), row("app-40", 31, 50, 3)]))).toMatch(/more than once/);
    expect(message(await importRows("job-8", "exam-1", [{ ...row("app-40", 30), obtained: 60 }]))).toMatch(/outside 0–50/);
    expect(message(await importRows("job-8", "exam-1", [{ ...row("app-40", 30), percentage: 140 }]))).toMatch(/no valid percentage/);
    expect(message(await importRows("job-8", "exam-1", []))).toMatch(/no rows ready/);
    expect(await prisma.examResult.count()).toBe(before);
    expect(fake.keys("exams/")).toEqual(files);
  }, T);

  test("edge: only the owner imports — a colleague and the admin are told so, another company and a candidate learn nothing", async () => {
    const key = await upload(XLSX, "results.xlsx", sara);
    const colleague = await importRows("job-8", "exam-1", [row("app-40", 30)], sara, key);
    expect(colleague.status).toBe(403);
    expect(message(colleague)).toMatch(/Only the job's owner/);
    expect((await importRows("job-8", "exam-1", [row("app-40", 30)], neha, key)).status).toBe(403);
    expect((await importRows("job-8", "exam-1", [row("app-40", 30)], ritu, key)).status).toBe(404);
    expect((await importRows("job-8", "exam-1", [row("app-40", 30)], rohan, key)).status).toBe(403);
    expect((await importRows("job-8", "exam-1", [row("app-40", 30)], "", key)).status).toBe(401);
    // Somebody else's upload can't be imported either.
    expect((await importRows("job-8", "exam-1", [row("app-40", 30)], amit, key)).status).toBe(404);
  }, T);

  test("edge: who reads — the owner and the admin; a colleague, another company and a candidate never; no candidate answer carries a result", async () => {
    await importRows("job-8", "exam-1", [row("app-40", 41)]);
    for (const path of ["/api/jobs/job-8/exam-results", "/api/jobs/job-8/exam-imports"]) {
      expect((await get(path, amit)).status).toBe(200);
      expect((await get(path, neha)).status).toBe(200);
      expect((await get(path, sara)).status).toBe(404);
      expect((await get(path, ritu)).status).toBe(404);
      expect((await get(path, rohan)).status).toBe(403);
      expect((await get(path)).status).toBe(401);
    }
    const mine = await get("/api/applications/mine", rohan);
    expect(mine.status).toBe(200);
    expect(JSON.stringify(mine.body)).not.toMatch(/obtained|percentage|examResult|"attempt"/);
    expect(JSON.stringify((await get("/api/applications/app-40", rohan)).body)).not.toMatch(/obtained|percentage|"attempt"/);
  }, T);
});

describe("removing an import and the kept file", () => {
  test("normal: the owner removes a wrong import — its results and its file go, other imports stay", async () => {
    const keep = (await importRows("job-8", "exam-1", [row("app-41", 25)])).body as { batch: ExamImport };
    const wrong = (await importRows("job-8", "exam-1", [row("app-41", 49), row("app-42", 12, 50, 3)])).body as { batch: ExamImport };
    expect(fake.keys("exams/job-8/")).toContain(wrong.batch.fileKey!);

    expect((await call("delete", `/api/jobs/job-8/exam-imports/${wrong.batch.id}`, sara)).status).toBe(403);
    expect((await call("delete", `/api/jobs/job-8/exam-imports/${wrong.batch.id}`, neha)).status).toBe(403);
    expect((await call("delete", `/api/jobs/job-8/exam-imports/${wrong.batch.id}`, ritu)).status).toBe(404);
    // The import of another job is not this job's.
    expect((await call("delete", `/api/jobs/job-5/exam-imports/${wrong.batch.id}`, amit)).status).toBe(404);

    expect((await call("delete", `/api/jobs/job-8/exam-imports/${wrong.batch.id}`, amit)).status).toBe(204);
    expect(await prisma.examResult.count({ where: { importId: wrong.batch.id } })).toBe(0);
    expect(await prisma.examResult.count({ where: { importId: keep.batch.id } })).toBe(1);
    expect(fake.keys("exams/job-8/")).not.toContain(wrong.batch.fileKey!);
    expect(fake.keys("exams/job-8/")).toContain(keep.batch.fileKey!);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: "exam.import-removed", targetId: "job-8" } });
    expect(log.summary).toMatch(/Removed an import of 2 exam results \(results\.xlsx\)/);
    // Twice: the second finds nothing.
    expect((await call("delete", `/api/jobs/job-8/exam-imports/${wrong.batch.id}`, amit)).status).toBe(404);
  }, T);

  test("normal: the owner and the admin download the file; nobody else learns it exists", async () => {
    const { batch } = (await importRows("job-8", "exam-2", [row("app-46", 70, 100)])).body as { batch: ExamImport };
    const link = await get(`/api/files/${batch.fileKey}?as=json`, amit);
    expect(link.status).toBe(200);
    const url = new URL((link.body as { url: string }).url);
    expect(url.searchParams.get("disposition")).toMatch(/^attachment/);
    expect(url.searchParams.get("type")).toBe(EXAM_TYPE_BY_EXT[".xlsx"]!);
    expect((await get(`/api/files/${batch.fileKey}?as=json`, neha)).status).toBe(200);
    for (const cookie of [sara, ritu, rohan]) expect((await get(`/api/files/${batch.fileKey}?as=json`, cookie)).status).toBe(404);
    expect((await get(`/api/files/${batch.fileKey}?as=json`)).status).toBe(401);
  }, T);

  test("edge: closing the job deletes its exam files and freezes its results", async () => {
    const { batch } = (await importRows("job-5", "exam", [row("app-28", 30)])).body as { batch: ExamImport };
    expect(fake.keys("exams/job-5/")).toHaveLength(1);
    const closed = await call("patch", "/api/admin/jobs/job-5/close", neha, { choice: { mode: "keep-all" } });
    expect(closed.status).toBe(200);
    await backgroundSettled();
    expect(fake.keys("exams/job-5/")).toEqual([]);
    const [kept] = await importsOf("job-5");
    expect(kept).toMatchObject({ id: batch.id, fileKey: null, fileName: "results.xlsx" });
    expect(await resultsOf("job-5")).toHaveLength(1);
    expect((await get(`/api/files/${batch.fileKey}?as=json`, amit)).status).toBe(404);

    expect(message(await importRows("job-5", "exam", [row("app-28", 31)]))).toMatch(/closed/);
    const remove = await call("delete", `/api/jobs/job-5/exam-imports/${batch.id}`, amit);
    expect(remove.status).toBe(409);
    // The daily sweep removes a file the close didn't manage to delete.
    await fake.put("exams/job-5/left.xlsx", XLSX, EXAM_TYPE_BY_EXT[".xlsx"]!);
    await prisma.examImport.update({ where: { id: batch.id }, data: { fileKey: "exams/job-5/left.xlsx" } });
    expect(await sweepExamFiles()).toBe(1);
    expect(fake.keys("exams/job-5/")).toEqual([]);
  }, T);
});

describe("the exam upload", () => {
  test("edge: only a recruiter uploads one, and the content decides — not the name", async () => {
    expect((await sendFile(XLSX, "results.xlsx", rohan)).status).toBe(403);
    expect((await sendFile(XLSX, "results.xlsx", "")).status).toBe(403);
    expect((await sendFile(XLSX, "results.xlsx", neha)).status).toBe(403);
    // A photo is refused before anything is sent.
    const photo = await sendFile(XLSX, "sheet.png");
    expect(photo.status).toBe(400);
    expect(message(photo)).toMatch(/isn't supported/);

    const text = new TextEncoder().encode("Name,Marks\nRohan Mehta,45\n");
    expect((await sendFile(text, "results.csv")).status).toBe(200);
    const fakePdf = await sendFile(text, "results.pdf");
    expect(fakePdf.status).toBe(422);
    expect(message(fakePdf)).toMatch(/isn't a real PDF/);
    expect(message(await sendFile(text, "results.xlsx"))).toMatch(/isn't a real Excel/);
    expect(message(await sendFile(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2]), "results.xlsx"))).toMatch(/password-protected or is really an old \.xls/);
    expect(message(await sendFile(XLSX, "results.csv"))).toMatch(/isn't a real CSV/);
    // A refused file is never kept.
    expect(fake.keys("tmp/")).toHaveLength(1);
  }, T);
});

describe("reading an exam PDF", () => {
  test("normal: a PDF with its own text is read from the word positions — the AI is not asked", async () => {
    const res = await readPdf(await tablePdf(TABLE));
    expect(res.status).toBe(200);
    const body = res.body as ExamTextResult;
    expect(body.source).toBe("pdf-text");
    expect(body.sheets[0]!.rows).toEqual(TABLE);
    expect(aiCalls).toHaveLength(0);
  }, T);

  test("normal: a scan is read by the AI as one call, and the text comes back as rows", async () => {
    useFakeAi((c) => answer(c, READ));
    const res = await readPdf(await scanPdf(MAX_AI_PDF_PAGES));
    expect(res.status).toBe(200);
    const body = res.body as ExamTextResult;
    expect(body.source).toBe("ocr");
    expect(body.notice).toMatch(/scanned/);
    // What the model couldn't read stays a "?" — it is caught by the preview, never guessed here.
    expect(body.sheets[0]!.rows).toEqual([
      ["Candidate Name", "Email", "Marks", "Total"],
      ["Rohan Mehta", "rohan@example.com", "4?", "50"],
    ]);
    expect(aiCalls).toHaveLength(1);
    expect(aiCalls[0]!.feature).toBe("vision");
    expect(aiCalls[0]!.provider).toBe("gemini");
  }, T);

  test("edge: text that forms no table goes to the AI; with the AI busy the recruiter still gets the text to map by hand", async () => {
    const loose = [
      ["Who", "Contact", "Got"],
      ["Rohan Mehta", "rohan@example.com", "45"],
    ];
    useFakeAi((c) => answer(c, READ));
    const read = (await readPdf(await tablePdf(loose))).body as ExamTextResult;
    expect(read.source).toBe("ocr");
    expect(read.notice).toMatch(/didn't form a clean table/);

    useFakeAi(() => ({ status: 503, body: null }));
    const busy = await readPdf(await tablePdf(loose));
    expect(busy.status).toBe(200);
    expect((busy.body as ExamTextResult).source).toBe("pdf-text");
    expect((busy.body as ExamTextResult).sheets[0]!.rows).toEqual(loose);
  }, T);

  test("edge: a scan over the page limit, a blank PDF and a file that isn't a PDF are refused without an AI call", async () => {
    const long = await readPdf(await scanPdf(MAX_AI_PDF_PAGES + 1));
    expect(long.status).toBe(422);
    expect(message(long)).toBe(`This scanned PDF has ${MAX_AI_PDF_PAGES + 1} pages — at most ${MAX_AI_PDF_PAGES} can be read by OCR.`);
    const blank = await PDFDocument.create();
    blank.addPage();
    expect(message(await readPdf(await blank.save()))).toMatch(/no text or images/);
    const sheet = await post("/api/exam-text", amit, { key: await upload() });
    expect(sheet.status).toBe(400);
    // Somebody else's upload is not found.
    expect((await post("/api/exam-text", sara, { key: await upload(await scanPdf(), "results.pdf") })).status).toBe(404);
    expect(aiCalls).toHaveLength(0);
  }, T);

  test("edge: a busy AI answers 503 and isn't counted; a model that finds no table says so; the hourly limit trips", async () => {
    const scan = await scanPdf();
    useFakeAi(() => ({ status: 503, body: null }));
    const busy = await readPdf(scan);
    expect(busy.status).toBe(503);
    expect(message(busy)).toMatch(/OCR reader is busy/);
    expect(await prisma.rateLimit.findUnique({ where: { key: "exam-read:user:u-rec-1" } })).toMatchObject({ count: 0 });

    await clearRateLimits();
    useFakeAi((c) => answer(c, { found: false, lines: [] }));
    expect(message(await readPdf(scan))).toMatch(/couldn't find a results table/);

    await clearRateLimits();
    useFakeAi((c) => answer(c, READ));
    for (let i = 0; i < AI_PDF_READS_PER_HOUR; i++) expect((await readPdf(scan)).status).toBe(200);
    const over = await readPdf(scan);
    expect(over.status).toBe(429);
    expect(message(over)).toMatch(/read by OCR in the last hour/);
  }, T);
});
