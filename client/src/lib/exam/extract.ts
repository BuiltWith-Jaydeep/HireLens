// File inspection + extraction — turns an uploaded exam export into raw rows
// of text cells. Nothing here matches candidates, calculates scores or
// touches the Kanban; the output feeds columns.ts → normalize.ts.
//
// Flow (OCR only where necessary):
//   .xlsx / .xls / .csv → SheetJS reads the cells (no OCR)
//       └ a workbook with NO cell data but embedded images → simulated OCR
//   .pdf → inspect: text layer → simulated text extraction
//                   image-only → simulated OCR
// The PDF/OCR paths are frontend-phase SIMULATIONS (see mockOcr.ts).

import type { ExamSource } from "../../types";
import { cellText } from "./normalize";
import { parseTextTable, simulateExtraction, type SimulationRosterEntry } from "./mockOcr";

export const MAX_EXAM_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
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
export function validateExamFile(file: { name: string; size: number }): string | null {
  if (!fileKind(file.name)) {
    return "That file type isn't supported. Upload an Excel (.xlsx, .xls), CSV or PDF export.";
  }
  if (file.size === 0) return "That file is empty. Export the results again and upload the new file.";
  if (file.size > MAX_EXAM_FILE_BYTES) {
    return `That file is ${(file.size / 1024 / 1024).toFixed(1)} MB — the limit is 10 MB.`;
  }
  return null;
}

export interface ExtractedSheet {
  name: string;
  rows: string[][];
  /** The row number each row has in the file (1-based), so the preview can
   *  say "row 14" and mean the row the recruiter sees in Excel. */
  rowNumbers: number[];
}

export interface Extracted {
  source: ExamSource;
  sheets: ExtractedSheet[];
  /** True for the PDF/OCR stand-ins: the preview says so prominently. */
  simulated: boolean;
  /** Why this path was taken, shown to the recruiter. */
  notice: string | null;
}

export interface ExtractOptions {
  /** Used ONLY by the simulated extractors (see mockOcr.ts). */
  roster: SimulationRosterEntry[];
  maxMarks: number | null;
  onProgress?: (percent: number) => void;
}

/** Read the file locally, reporting progress (the "upload" step of the
 *  frontend phase — in the backend phase this is the real upload). */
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

const startsWith = (bytes: Uint8Array, sig: number[]) => sig.every((b, i) => bytes[i] === b);
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const OLE = [0xd0, 0xcf, 0x11, 0xe0];

/** Trim every cell and drop blank rows, remembering each row's number. */
export function cleanRows(rows: unknown[][], firstRowNumber = 1): Pick<ExtractedSheet, "rows" | "rowNumbers"> {
  const out: Pick<ExtractedSheet, "rows" | "rowNumbers"> = { rows: [], rowNumbers: [] };
  rows.forEach((r, i) => {
    const cells = (r ?? []).map((c) => cellText(c));
    if (!cells.some((c) => c)) return;
    out.rows.push(cells);
    out.rowNumbers.push(firstRowNumber + i);
  });
  return out;
}

export async function extractExamFile(file: File, opts: ExtractOptions): Promise<Extracted> {
  const problem = validateExamFile(file);
  if (problem) throw new ExamFileError(problem);
  const kind = fileKind(file.name)!;
  const buf = await readFile(file, opts.onProgress);
  const bytes = new Uint8Array(buf);

  if (kind === "pdf") return extractPdf(file, bytes, opts);
  return extractSpreadsheet(file, kind, buf, bytes, opts);
}

async function extractSpreadsheet(
  file: File,
  kind: Exclude<FileKind, "pdf">,
  buf: ArrayBuffer,
  bytes: Uint8Array,
  opts: ExtractOptions
): Promise<Extracted> {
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

  if (sheets.length) {
    return { source: kind === "csv" ? "csv" : "excel", sheets, simulated: false, notice: null };
  }

  // No usable cells. If the workbook holds pictures (a pasted screenshot of
  // the results), fall back to OCR; otherwise there's nothing to import.
  const files = (wb as unknown as { keys?: string[] }).keys ?? [];
  if (files.some((k) => /(^|\/)media\//i.test(k))) {
    return simulated("ocr", file, opts, "This spreadsheet has no cell data, only images, so it was read with OCR.");
  }
  throw new ExamFileError("This file has no data in it. Check you exported the results sheet, not a blank template.");
}

function extractPdf(file: File, bytes: Uint8Array, opts: ExtractOptions): Extracted {
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 1024));
  if (!head.startsWith("%PDF-")) {
    throw new ExamFileError("This isn't a real PDF — it may have been renamed. Export it again.");
  }
  const text = new TextDecoder("latin1").decode(bytes);
  if (/\/Encrypt\b/.test(text)) {
    throw new ExamFileError("This PDF is password-protected. Remove the password and upload it again.");
  }
  if (/\/Font\b/.test(text)) {
    return simulated("pdf-text", file, opts, "This PDF has a text layer, so its text was extracted directly (no OCR needed).");
  }
  if (/\/Image\b|\/XObject\b/.test(text)) {
    return simulated("ocr", file, opts, "This PDF is scanned (images only), so it was read with OCR.");
  }
  throw new ExamFileError("This PDF has no text or images to read.");
}

function simulated(kind: "pdf-text" | "ocr", file: File, opts: ExtractOptions, why: string): Extracted {
  const text = simulateExtraction(kind, file, opts.roster, opts.maxMarks);
  return {
    source: kind,
    sheets: [{ name: kind === "ocr" ? "OCR text" : "PDF text", ...cleanRows(parseTextTable(text)) }],
    simulated: true,
    notice: `${why} In this frontend build the ${kind === "ocr" ? "OCR" : "PDF text extraction"} is SIMULATED — the file's real contents are not read.`,
  };
}
