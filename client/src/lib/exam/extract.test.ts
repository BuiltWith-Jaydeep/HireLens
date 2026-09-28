// File inspection + extraction on REAL spreadsheet bytes (built with SheetJS
// in the test), and PDF routing: text layer vs scanned vs invalid.

import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { ExamFileError, extractExamFile, validateExamFile } from "./extract";

const opts = { roster: [{ name: "Priya Sharma", email: "priya@example.com" }], maxMarks: 50 };

function workbook(sheets: Record<string, unknown[][]>, bookType: "xlsx" | "xls"): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(wb, { type: "array", bookType }) as ArrayBuffer;
}
const file = (bytes: BlobPart, name: string) => new File([bytes], name);

describe("structured files (scenario 6) — no OCR", () => {
  it("reads .xlsx cells, keeping real row numbers and every sheet", async () => {
    const bytes = workbook(
      {
        Results: [["Exam Result"], [], ["Name", "Marks"], ["Priya Sharma", 45], ["Rohan Mehta", 30]],
        Summary: [["Total", 2]],
      },
      "xlsx"
    );
    const out = await extractExamFile(file(bytes, "results.xlsx"), opts);
    expect(out).toMatchObject({ source: "excel", simulated: false });
    expect(out.sheets.map((s) => s.name)).toEqual(["Results", "Summary"]);
    expect(out.sheets[0].rows[2]).toEqual(["Priya Sharma", "45"]);
    expect(out.sheets[0].rowNumbers).toEqual([1, 3, 4, 5]); // the blank row 2 is skipped, numbering kept
  });

  it("reads legacy .xls", async () => {
    const out = await extractExamFile(file(workbook({ S: [["Name", "Marks"], ["A", 1]] }, "xls"), "old.xls"), opts);
    expect(out.source).toBe("excel");
    expect(out.sheets[0].rows[1]).toEqual(["A", "1"]);
  });

  it("reads UTF-8 CSV with a BOM", async () => {
    const out = await extractExamFile(file("﻿Name,Marks\nZoë Das,40\n", "r.csv"), opts);
    expect(out).toMatchObject({ source: "csv", simulated: false });
    expect(out.sheets[0].rows).toEqual([["Name", "Marks"], ["Zoë Das", "40"]]);
  });
});

describe("bad files get a clear message", () => {
  const fails = (f: File) => expect(extractExamFile(f, opts)).rejects.toBeInstanceOf(ExamFileError);

  it("unsupported type, empty file, too large", () => {
    expect(validateExamFile({ name: "photo.png", size: 10 })).toMatch(/isn't supported/);
    expect(validateExamFile({ name: "r.xlsx", size: 0 })).toMatch(/empty/);
    expect(validateExamFile({ name: "r.xlsx", size: 11 * 1024 * 1024 })).toMatch(/limit is 10 MB/);
  });
  it("a text file renamed to .xlsx", () => fails(file("Name,Marks\nA,1", "fake.xlsx")));
  it("a damaged .xlsx", () => fails(file(new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3, 4]), "broken.xlsx")));
  it("a workbook with no data", () => fails(file(workbook({ S: [] }, "xlsx"), "blank.xlsx")));
  it("a renamed non-PDF", () => fails(file("hello", "results.pdf")));
  it("an encrypted PDF", () => fails(file("%PDF-1.4\n1 0 obj << /Encrypt 2 0 R >> endobj", "locked.pdf")));
});

describe("PDF → simulated text extraction or OCR (scenario 11)", () => {
  it("a PDF with a text layer is extracted without OCR", async () => {
    const out = await extractExamFile(file("%PDF-1.4\n<< /Type /Font /Subtype /Type1 >>", "digital.pdf"), opts);
    expect(out).toMatchObject({ source: "pdf-text", simulated: true });
    expect(out.notice).toMatch(/SIMULATED/);
  });
  it("an image-only PDF goes to OCR", async () => {
    const out = await extractExamFile(file("%PDF-1.4\n<< /Type /XObject /Subtype /Image >>", "scan.pdf"), opts);
    expect(out.source).toBe("ocr");
    expect(out.sheets[0].rows.some((r) => r.includes("Candidate Name"))).toBe(true);
  });
});
