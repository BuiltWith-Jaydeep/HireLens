// A resume PDF: is it safe and usable, and how small can it be stored?
// (phases.md B6 — the content check that runs once the bytes are in storage.)
//
// Order matters: cheapest and most certain first, and nothing after a refusal.
//   first bytes → opens → not encrypted → no active content → page count →
//   has anything on it → has text / reads like a resume (warnings only).
import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream } from "pdf-lib";
import sharp from "sharp";
import { extractText, getDocumentProxy } from "unpdf";
import { MAX_RESUME_PAGES, type ResumeWarning } from "@shared/validation/upload.js";
import { MIN_TEXT_CHARS, addressesAi, resumeWarningFor } from "./resumeText.js";
import { refuse, sniffType, type Refusal } from "./sniff.js";

export interface ResumeAccepted {
  ok: true;
  /** The bytes to store: the smaller of the original and the compressed copy. */
  bytes: Uint8Array;
  pages: number;
  /** A doubt the candidate must accept before the file is kept. */
  warning: ResumeWarning | null;
  /** The text holds a sentence written for an AI (resumeText.ts → addressesAi). */
  addressesAi: boolean;
}

/** Reading the text of a hostile file must never hang a request. */
const TEXT_TIMEOUT_MS = 8000;
/** Pictures inside a resume are re-encoded to at most this many pixels a side. */
const MAX_IMAGE_SIDE = 1600;
const IMAGE_QUALITY = 72;

const DAMAGED = refuse("This PDF is damaged and can't be opened.", "Export your resume again and upload the new file.");

const name = (dict: PDFDict, key: string) => dict.get(PDFName.of(key))?.toString();

export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** The text layer of a PDF (empty for a scan). Throws when it can't be read in time. */
export async function pdfText(bytes: Uint8Array): Promise<string> {
  const read = async () => {
    // unpdf takes ownership of the buffer it is given — hand it a copy.
    const proxy = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(proxy, { mergePages: true });
    return text.replace(/\s+/g, " ").trim();
  };
  return withTimeout(read(), TEXT_TIMEOUT_MS);
}

/** Scripts, launch actions and files attached inside the PDF. */
export function hasActiveContent(doc: PDFDocument): boolean {
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    const dict = object instanceof PDFDict ? object : object instanceof PDFRawStream ? object.dict : undefined;
    if (!dict) continue;
    const action = name(dict, "S");
    if (action === "/JavaScript" || action === "/Launch" || dict.has(PDFName.of("JS"))) return true;
    const type = name(dict, "Type");
    if (type === "/Filespec" || type === "/EmbeddedFile" || dict.has(PDFName.of("EmbeddedFiles"))) return true;
  }
  const open = doc.catalog.get(PDFName.of("OpenAction"));
  if (open instanceof PDFDict) {
    const action = name(open, "S");
    if (action === "/JavaScript" || action === "/Launch") return true;
  }
  return false;
}

const isImage = (object: unknown): object is PDFRawStream =>
  object instanceof PDFRawStream && name(object.dict, "Subtype") === "/Image";

export function hasPictures(doc: PDFDocument): boolean {
  for (const [, object] of doc.context.enumerateIndirectObjects()) if (isImage(object)) return true;
  return false;
}

/** Copying the pages into a fresh document leaves every unreachable object behind. */
async function rebuild(doc: PDFDocument): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  // Fixed dates: the same input always gives the same bytes.
  out.setCreationDate(new Date(0));
  out.setModificationDate(new Date(0));
  for (const page of await out.copyPages(doc, doc.getPageIndices())) out.addPage(page);
  return out.save({ useObjectStreams: true });
}

/** Re-encode large JPEG pictures in place. Text and vector content are untouched. */
async function shrinkPictures(doc: PDFDocument): Promise<void> {
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (!isImage(object)) continue;
    const dict = object.dict;
    // Only plain JPEGs: masks and other filters need more care than they save.
    if (name(dict, "Filter") !== "/DCTDecode" || dict.has(PDFName.of("SMask")) || dict.has(PDFName.of("Mask"))) continue;
    try {
      const picture = sharp(Buffer.from(object.contents));
      const { channels } = await picture.metadata();
      if (channels !== 1 && channels !== 3) continue; // CMYK: leave as it is
      const { data, info } = await picture
        .resize({ width: MAX_IMAGE_SIDE, height: MAX_IMAGE_SIDE, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: IMAGE_QUALITY, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
      if (data.length >= object.contents.length * 0.9) continue;
      dict.set(PDFName.of("Width"), PDFNumber.of(info.width));
      dict.set(PDFName.of("Height"), PDFNumber.of(info.height));
      dict.set(PDFName.of("Length"), PDFNumber.of(data.length));
      dict.set(PDFName.of("ColorSpace"), PDFName.of(channels === 1 ? "DeviceGray" : "DeviceRGB"));
      dict.delete(PDFName.of("DecodeParms"));
      doc.context.assign(ref, PDFRawStream.of(dict, new Uint8Array(data)));
    } catch {
      // A picture sharp can't read stays as it is.
    }
  }
}

/**
 * The smallest faithful copy: rebuilt, with large pictures re-encoded. Falls
 * back to the original whenever the result isn't smaller, loses a page or
 * loses text — compression must never damage a resume.
 */
export async function compressPdf(original: Uint8Array, text: string): Promise<Uint8Array> {
  try {
    const doc = await PDFDocument.load(original, { updateMetadata: false });
    const pages = doc.getPageCount();
    await shrinkPictures(doc);
    const smaller = await rebuild(doc);
    if (smaller.length >= original.length) return original;
    const check = await PDFDocument.load(smaller, { updateMetadata: false });
    if (check.getPageCount() !== pages) return original;
    if ((await pdfText(smaller)).length < text.length * 0.95) return original;
    return smaller;
  } catch {
    return original;
  }
}

export async function inspectResume(bytes: Uint8Array): Promise<ResumeAccepted | Refusal> {
  if (sniffType(bytes) !== "application/pdf") {
    return refuse("That file isn't a PDF.", "Export your resume as a PDF and upload it again.");
  }

  // A lenient parse first: an encrypted file must be named as such, not as "damaged".
  let lenient: PDFDocument;
  try {
    lenient = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    return DAMAGED;
  }
  if (lenient.isEncrypted) {
    return refuse("This PDF is password-protected.", "Remove the password and upload it again.");
  }

  let doc: PDFDocument;
  let pages: number;
  try {
    doc = await PDFDocument.load(bytes, { throwOnInvalidObject: true, updateMetadata: false });
    pages = doc.getPageCount();
  } catch {
    return DAMAGED;
  }
  if (pages < 1) return DAMAGED;
  if (pages > MAX_RESUME_PAGES) {
    return refuse(
      `A resume can be at most ${MAX_RESUME_PAGES} pages — this file has ${pages}.`,
      "Shorten it and upload it again."
    );
  }
  if (hasActiveContent(doc)) {
    return refuse("This PDF contains scripts or attached files.", "Export a plain PDF and upload it again.");
  }

  let text: string;
  try {
    text = await pdfText(bytes);
  } catch {
    return DAMAGED;
  }

  let warning: ResumeWarning | null;
  if (text.length < MIN_TEXT_CHARS && hasPictures(doc)) warning = "scanned";
  else if (text.length === 0) {
    return refuse("This PDF is empty — there's nothing on the page.", "Choose the file that holds your resume.");
  } else warning = resumeWarningFor(text);

  return { ok: true, bytes: await compressPdf(bytes, text), pages, warning, addressesAi: addressesAi(text) };
}
