// File inspection + extraction — turns an uploaded exam export into raw rows
// of text cells. Nothing here matches candidates, calculates scores or
// touches the Kanban; the output feeds columns.ts → normalize.ts.
//
// Flow (OCR only where necessary):
//   .xlsx / .xls / .csv → SheetJS reads the cells here, in the browser, so the
//       preview is instant. The file itself is uploaded when the recruiter
//       confirms the import (it is kept with the import).
//   .pdf → uploaded first, then read on the server (phases.md B14): its own
//       text from the word positions, or OCR when it is a scan.
// Photos aren't accepted: a picture (or a workbook holding only a picture)
// must be saved as a PDF.

import type { ExamSource } from "@shared/types";
import type { ExtractedSheet } from "@shared/exam/preview";
import { cleanRows } from "@shared/exam/textTable";
import { MAX_EXAM_BYTES, examFileProblem } from "@shared/validation/upload";
import { ApiError } from "../api/client";
import { readExamPdf } from "../api/exams";
import { uploadExamFile } from "../api/upload";

export const MAX_EXAM_FILE_BYTES = MAX_EXAM_BYTES;
export const ACCEPTED_EXAM_EXT = [".xlsx", ".xls", ".csv", ".pdf"];
export const ACCEPTED_EXAM_ACCEPT = ".xlsx,.xls,.csv,.pdf,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export class ExamFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExamFileError";
  }
}

export type FileKind = "xlsx" | "xls" | "csv" | "pdf";

export function fileKind(name: string): FileKind | null {
  const n = name.toLowerCase();
  if (n.endsWith(".xlsx")) return "xlsx";
  if (n.endsWith(".xls")) return "xls";
  if (n.endsWith(".csv")) return "csv";
  if (n.endsWith(".pdf")) return "pdf";
  return null;
}

/** Checked before anything is read, so the recruiter learns immediately. */
export const validateExamFile = (file: { name: string; size: number }): string | null => examFileProblem(file);

export type { ExtractedSheet };
export { cleanRows };

export interface Extracted {
  source: ExamSource;
  sheets: ExtractedSheet[];
  /** Why this path was taken (a PDF), shown to the recruiter. */
  notice: string | null;
  /** The checked upload of a PDF — it had to reach the server to be read. A
   *  spreadsheet is uploaded when the import is confirmed. */
  fileKey: string | null;
  /** The file's fingerprint: the same file imported again is recognised. */
  sha256: string | null;
}

export interface ExtractOptions {
  /** Reading a spreadsheet, or uploading a PDF: 0 → 100. */
  onProgress?: (percent: number) => void;
  /** The PDF is uploaded; the server is reading it now. */
  onReading?: () => void;
}

/** Read the file locally, reporting progress. */
export function readFile(file: File, onProgress?: (percent: number) => void): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    reader.onload = () => {
      onProgress?.(100);
      resolve(reader.result as ArrayBuffer);
    };
    reader.onerror = () => reject(new ExamFileError("We couldn't read that file. Try exporting it again."));
    reader.readAsArrayBuffer(file);
  });
}

/** SHA-256 of the file, as the server stores it. Null where the browser can't (the warning is then skipped). */
export async function fileSha256(buf: ArrayBuffer): Promise<string | null> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", buf);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

const startsWith = (bytes: Uint8Array, sig: number[]) => sig.every((b, i) => bytes[i] === b);
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const OLE = [0xd0, 0xcf, 0x11, 0xe0];

export async function extractExamFile(file: File, opts: ExtractOptions = {}): Promise<Extracted> {
  const problem = validateExamFile(file);
  if (problem) throw new ExamFileError(problem);
  const kind = fileKind(file.name)!;
  if (kind === "pdf") return extractPdf(file, opts);

  const buf = await readFile(file, opts.onProgress);
  const sheets = await extractSpreadsheet(kind, buf, new Uint8Array(buf));
  return { source: kind === "csv" ? "csv" : "excel", sheets, notice: null, fileKey: null, sha256: await fileSha256(buf) };
}

async function extractSpreadsheet(kind: Exclude<FileKind, "pdf">, buf: ArrayBuffer, bytes: Uint8Array): Promise<ExtractedSheet[]> {
  if (kind === "xlsx" && !startsWith(bytes, ZIP)) {
    if (startsWith(bytes, OLE)) {
      throw new ExamFileError("This .xlsx file is password-protected or is really an old .xls. Remove the password (or save it as .xlsx) and upload again.");
    }
    throw new ExamFileError("This isn't a real Excel (.xlsx) file — it may have been renamed. Export it from the exam software again.");
  }

  // Loaded only when a spreadsheet is actually imported.
  const XLSX = await import("xlsx");
  let wb: import("xlsx").WorkBook;
  try {
    if (kind === "csv") {
      const text = new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
      wb = XLSX.read(text, { type: "string", raw: true });
    } else {
      wb = XLSX.read(buf, { type: "array", bookFiles: true });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (msg.includes("password") || msg.includes("encrypt")) {
      throw new ExamFileError("This file is password-protected. Remove the password and upload it again.");
    }
    throw new ExamFileError("This file looks damaged, so it couldn't be read. Export it from the exam software again.");
  }

  const sheets: ExtractedSheet[] = wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const start = ws["!ref"] ? XLSX.utils.decode_range(ws["!ref"]).s.r + 1 : 1;
    return {
      name,
      ...cleanRows(XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: "", blankrows: true }), start),
    };
  }).filter((s) => s.rows.length);
  if (sheets.length) return sheets;

  // No usable cells. A workbook holding only pictures (a pasted screenshot of
  // the results) is a photo: it goes through a PDF like any other photo.
  const files = (wb as unknown as { keys?: string[] }).keys ?? [];
  if (files.some((k) => /(^|\/)media\//i.test(k))) {
    throw new ExamFileError("This spreadsheet has no cell data, only a picture. Save the result sheet as a PDF and upload that instead.");
  }
  throw new ExamFileError("This file has no data in it. Check you exported the results sheet, not a blank template.");
}

/** A PDF is read on the server: uploaded (checked there by its content), then
 *  its text — or, for a scan, what OCR reads — comes back as rows. */
async function extractPdf(file: File, opts: ExtractOptions): Promise<Extracted> {
  const buf = await readFile(file);
  const head = new TextDecoder("latin1").decode(new Uint8Array(buf).slice(0, 8));
  if (!head.startsWith("%PDF-")) {
    throw new ExamFileError("This isn't a real PDF — it may have been renamed. Export it again.");
  }
  try {
    const fileKey = await uploadExamFile(file, opts.onProgress ?? (() => {}));
    opts.onReading?.();
    const read = await readExamPdf(fileKey);
    return { source: read.source, sheets: read.sheets, notice: read.notice, fileKey, sha256: await fileSha256(buf) };
  } catch (err) {
    // The server says what is wrong and what to do — show it as it is.
    if (err instanceof ApiError) throw new ExamFileError([err.message, err.action].filter(Boolean).join(" "));
    throw err;
  }
}
