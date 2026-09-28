// FRONTEND-PHASE STAND-IN for PDF text extraction and OCR.
//
// The planned backend reads a digital PDF's text layer directly and OCRs
// scanned (image-only) PDFs, returning plain TEXT. Until then this module
// returns deterministic, clearly-labelled SIMULATED text: the uploaded PDF's
// real contents are NOT read. To keep the demo meaningful the simulation is
// built from the names on the exam's roster (the only thing it borrows from
// the rest of the app), and OCR output carries deliberate noise so the
// preview's validation can be seen working — OCR is never treated as
// guaranteed correct.
//
// Whatever produces the text (this mock or a real OCR engine), it goes
// through the SAME parseTextTable → column mapping → matching flow as a
// spreadsheet. Nothing here knows about matching, scoring or the Kanban.

export interface SimulationRosterEntry {
  name: string;
  email: string;
}

/** Small stable string hash (FNV-1a). */
function hash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function simulateExtraction(
  kind: "pdf-text" | "ocr",
  file: { name: string; size: number },
  roster: SimulationRosterEntry[],
  maxMarks: number | null
): string {
  const total = maxMarks ?? 100;
  let seed = hash(`${kind}|${file.name}|${file.size}`);
  const next = () => {
    seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) >>> 0;
    return seed;
  };
  const marks = () => Math.round(total * (0.35 + (next() % 66) / 100));

  const lines = ["Exam Result Sheet", `Generated from ${file.name}`, "", "Candidate Name | Email | Marks Obtained | Total Marks"];
  roster.forEach((r, i) => {
    let name = r.name;
    let email = r.email;
    let m = String(marks());
    if (kind === "ocr") {
      // Typical OCR artefacts. The first two still match after normalising;
      // the third is caught by validation, not silently "fixed".
      if (i === 0) name = `  ${r.name.toUpperCase()} `;
      if (i === 1) email = "";
      // A digit misread as the letter O ("45" → "4O").
      if (i === 2) m = `${m.slice(0, -1)}O`;
    }
    lines.push(`${name} | ${email} | ${m} | ${total}`);
  });
  if (kind === "ocr") lines.push(`R@hu1 K. | | ${marks()} | ${total}`);
  return lines.join("\n");
}

/** Plain text (from OCR or a PDF text layer) → rows of cells. Columns are
 *  split on "|", tabs, or runs of 2+ spaces. */
export function parseTextTable(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .map((line) => {
      if (line.includes("|")) {
        const cells = line.split("|").map((c) => c.trim());
        if (cells[0] === "") cells.shift();
        if (cells.length && cells[cells.length - 1] === "") cells.pop();
        return cells;
      }
      if (line.includes("\t")) return line.split("\t").map((c) => c.trim());
      return line.trim().split(/\s{2,}/).map((c) => c.trim());
    })
    .filter((cells) => cells.some((c) => c));
}
