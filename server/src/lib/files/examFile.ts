// An exam results file (phases.md B14): is it what its name says, and — for a
// PDF — what is written on it?
//
//   inspectExamFile  the content check at confirm: the first bytes decide, never
//                    the name. A spreadsheet is READ in the browser (the preview
//                    is instant); the server only keeps the file, so it checks
//                    that the file is the kind it claims to be.
//   pdfLines         a PDF's own text as rows of cells, rebuilt from where each
//                    word sits on the page (free — no AI). Exam software places
//                    every word by position; read as plain text a table comes
//                    out as one jumbled column.
import { PDFDocument } from "pdf-lib";
import { getDocumentProxy } from "unpdf";
import { EXAM_TYPE_BY_EXT } from "@shared/validation/upload.js";
import { hasActiveContent, hasPictures, withTimeout } from "./resumePdf.js";
import { refuse, sniffType, type Refusal } from "./sniff.js";

const PDF = EXAM_TYPE_BY_EXT[".pdf"]!;
const XLSX = EXAM_TYPE_BY_EXT[".xlsx"]!;
const XLS = EXAM_TYPE_BY_EXT[".xls"]!;

const startsWith = (bytes: Uint8Array, signature: number[]) => signature.every((byte, i) => bytes[i] === byte);
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const OLE = [0xd0, 0xcf, 0x11, 0xe0];

const AGAIN = "Export it from the exam software again.";
const NOT_PDF = refuse("This isn't a real PDF — it may have been renamed.", "Export it again.");
const DAMAGED_PDF = refuse("This PDF is damaged and can't be opened.", AGAIN);
const LOCKED_PDF = refuse("This PDF is password-protected.", "Remove the password and upload it again.");

export interface ExamPdf {
  pages: number;
  /** Pictures on its pages: a PDF with pictures and no text is a scan. */
  pictures: boolean;
}

/** Open a PDF far enough to know it is safe to read: real, not encrypted, no scripts. */
export async function openExamPdf(bytes: Uint8Array): Promise<({ ok: true } & ExamPdf) | Refusal> {
  if (sniffType(bytes) !== "application/pdf") return NOT_PDF;
  // Some encrypted files don't parse at all; they still say they are encrypted.
  // Such a file is named as locked, not as "damaged".
  const unreadable = Buffer.from(bytes).toString("latin1").includes("/Encrypt") ? LOCKED_PDF : DAMAGED_PDF;
  let lenient: PDFDocument;
  try {
    // A lenient parse first: an encrypted file must be named as such, not as "damaged".
    lenient = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    return unreadable;
  }
  if (lenient.isEncrypted) return LOCKED_PDF;
  try {
    const doc = await PDFDocument.load(bytes, { throwOnInvalidObject: true, updateMetadata: false });
    const pages = doc.getPageCount();
    if (pages < 1) return unreadable;
    if (hasActiveContent(doc)) {
      return refuse("This PDF contains scripts or attached files.", "Export a plain PDF and upload it again.");
    }
    return { ok: true, pages, pictures: hasPictures(doc) };
  } catch {
    return unreadable;
  }
}

export interface ExamFileAccepted {
  ok: true;
  /** The file exactly as it came — an exam file is never rewritten. */
  bytes: Uint8Array;
  contentType: string;
  warning: null;
}

/** The content check of an exam upload. */
export async function inspectExamFile(bytes: Uint8Array, contentType: string): Promise<ExamFileAccepted | Refusal> {
  const accepted: ExamFileAccepted = { ok: true, bytes, contentType, warning: null };
  if (contentType === PDF) {
    const pdf = await openExamPdf(bytes);
    return pdf.ok ? accepted : pdf;
  }
  if (contentType === XLSX) {
    if (startsWith(bytes, ZIP)) return accepted;
    if (startsWith(bytes, OLE)) {
      return refuse(
        "This .xlsx file is password-protected or is really an old .xls.",
        "Remove the password (or save it as .xlsx) and upload again."
      );
    }
    return refuse("This isn't a real Excel (.xlsx) file — it may have been renamed.", AGAIN);
  }
  if (contentType === XLS) {
    if (startsWith(bytes, OLE)) return accepted;
    return refuse("This isn't a real Excel (.xls) file — it may have been renamed.", AGAIN);
  }
  // CSV: plain text. Another file type renamed to .csv gives itself away at once.
  if (sniffType(bytes) || startsWith(bytes, ZIP) || startsWith(bytes, OLE) || bytes.subarray(0, 4096).includes(0)) {
    return refuse("This isn't a real CSV file — it may have been renamed.", AGAIN);
  }
  return accepted;
}

// ------------------------------------------------------ a PDF's own text ---

/** Reading the text of a hostile file must never hang a request. */
const TEXT_TIMEOUT_MS = 15_000;

interface Word {
  text: string;
  x: number;
  end: number;
  y: number;
  height: number;
}

interface TextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

/** Words of one page → its lines, top to bottom, each line left to right. */
function toLines(words: Word[]): Word[][] {
  const sorted = [...words].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Word[][] = [];
  for (const word of sorted) {
    const line = lines[lines.length - 1];
    // The same line while the baseline moved less than half a letter's height.
    if (line && Math.abs(line[0]!.y - word.y) <= Math.max(2, word.height * 0.5)) line.push(word);
    else lines.push([word]);
  }
  return lines.map((line) => line.sort((a, b) => a.x - b.x));
}

/** One line → its cells: a wide gap starts a new cell, a narrow one is a space. */
function toCells(line: Word[]): string[] {
  const cells: string[] = [];
  let current = "";
  let previous: Word | null = null;
  for (const word of line) {
    const gap = previous ? word.x - previous.end : 0;
    const height = Math.max(word.height, previous?.height ?? 0, 6);
    if (previous && gap > Math.max(height * 0.9, 7)) {
      cells.push(current);
      current = word.text;
    } else {
      const space = previous && gap > height * 0.15 && !/\s$/.test(current) && !/^\s/.test(word.text);
      current += (space ? " " : "") + word.text;
    }
    previous = word;
  }
  cells.push(current);
  // A cell typed with runs of spaces between its values is several cells.
  return cells.flatMap((cell) => cell.trim().split(/\s{2,}|\t/)).map((cell) => cell.trim());
}

export interface PdfLines {
  pages: number;
  /** Every line of every page as cells, in reading order. */
  rows: string[][];
  /** Letters and digits found — 0 for a scan. */
  characters: number;
}

/** A PDF's own text as rows of cells. Throws when it can't be read in time. */
export async function pdfLines(bytes: Uint8Array, maxPages: number): Promise<PdfLines> {
  const read = async (): Promise<PdfLines> => {
    // unpdf takes ownership of the buffer it is given — hand it a copy.
    const proxy = await getDocumentProxy(new Uint8Array(bytes));
    const rows: string[][] = [];
    let characters = 0;
    for (let n = 1; n <= Math.min(proxy.numPages, maxPages); n++) {
      const page = await proxy.getPage(n);
      const content = await page.getTextContent();
      const words: Word[] = [];
      for (const item of content.items as TextItem[]) {
        const text = item.str ?? "";
        if (!text.trim() || !item.transform) continue;
        const x = item.transform[4] ?? 0;
        const height = item.height || Math.abs(item.transform[3] ?? 0) || 10;
        words.push({ text, x, end: x + (item.width ?? 0), y: item.transform[5] ?? 0, height });
        characters += text.replace(/\s/g, "").length;
      }
      for (const line of toLines(words)) {
        const cells = toCells(line);
        if (cells.some((c) => c)) rows.push(cells);
      }
    }
    return { pages: proxy.numPages, rows, characters };
  };
  return withTimeout(read(), TEXT_TIMEOUT_MS);
}
