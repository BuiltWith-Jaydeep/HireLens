// Plain text (a PDF's own text, or what the AI read from a scan) → rows of
// cells. Whatever produced the text, it goes through the SAME column mapping →
// matching flow as a spreadsheet. Nothing here knows about matching, scoring
// or the Kanban.

import { cellText } from "./normalize.js";
import type { ExtractedSheet } from "./preview.js";

/** Columns are split on "|", tabs, or runs of 2+ spaces. */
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
