// Writes the exam test kit's REAL PDFs (phases.md B14) into
// Resources/Testing Docs/OCR test/files — the folder next to PROJECT/, outside
// the repo. Until B14 the kit's PDFs only tested routing (the frontend build
// simulated their content); these hold a results table that is really read:
//
//   30_exam1_text_layer.pdf      a digital PDF: words placed by position
//   31_exam1_scanned.pdf         a one-page scan: a picture of a result sheet
//   41_exam1_scanned_4_pages.pdf a scan over the OCR page limit
//
//   cd server && bun scripts/examTestPdfs.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument, StandardFonts } from "pdf-lib";
import sharp from "sharp";

const out = join(dirname(fileURLToPath(import.meta.url)), "../../../Resources/Testing Docs/OCR test/files");

const HEADER = ["Candidate Name", "Email", "Marks", "Total"];
// Applicants of "Data Analyst" (job-007) who may take Exam 1 (in it or past it).
const DIGITAL = [
  ["Hetal Siddiqui", "hetal.siddiqui21@talentmail.example", "45", "50"],
  ["Jhanvi Saha", "jhanvi.saha71@talentmail.example", "32", "50"],
  ["Naveen Pillai", "naveen.pillai88@talentmail.example", "18", "50"],
  ["Zubin Bhosale", "zubin.bhosale86@talentmail.example", "38", "50"],
  ["Neha Bose", "neha.bose21@talentmail.example", "41", "50"],
];
// The scan: three applicants and one person who never applied.
const SCANNED = [
  ["Hetal Siddiqui", "hetal.siddiqui21@talentmail.example", "44", "50"],
  ["Jhanvi Saha", "jhanvi.saha71@talentmail.example", "29", "50"],
  ["Naveen Pillai", "naveen.pillai88@talentmail.example", "21", "50"],
  ["Ghost Person", "ghost@example.com", "40", "50"],
];
const COLUMNS = [50, 160, 400, 470];

async function digitalPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  page.drawText("Technical Aptitude Test - Result Sheet", { x: 50, y: 790, size: 14, font: bold });
  [HEADER, ...DIGITAL].forEach((cells, i) =>
    cells.forEach((cell, c) => page.drawText(cell, { x: COLUMNS[c]!, y: 750 - i * 22, size: 10, font: i === 0 ? bold : font }))
  );
  return doc.save();
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** A picture of a result sheet, a little crooked and grey like a real scan. */
async function sheetPicture(rows: string[][]): Promise<Buffer> {
  const x = [70, 330, 860, 1020];
  const text = [HEADER, ...rows]
    .map((cells, i) =>
      cells
        .map((cell, c) => `<text x="${x[c]}" y="${210 + i * 62}" font-size="26" font-weight="${i === 0 ? 700 : 400}">${esc(cell)}</text>`)
        .join("")
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="900" font-family="Arial, Helvetica, sans-serif" fill="#222">
    <rect width="1240" height="900" fill="#f1efe9"/>
    <text x="70" y="110" font-size="40" font-weight="700">Technical Aptitude Test - Result Sheet</text>
    <line x1="60" y1="232" x2="1100" y2="232" stroke="#555" stroke-width="2"/>
    ${text}
  </svg>`;
  return sharp(Buffer.from(svg)).rotate(1.2, { background: "#e9e6de" }).blur(0.4).jpeg({ quality: 70 }).toBuffer();
}

async function scannedPdf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const image = await doc.embedJpg(await sheetPicture(SCANNED));
  for (let p = 0; p < pages; p++) {
    const size = image.scaleToFit(515, 760);
    doc.addPage([595, 842]).drawImage(image, { x: 40, y: 800 - size.height, width: size.width, height: size.height });
  }
  return doc.save();
}

mkdirSync(out, { recursive: true });
const files: [string, Uint8Array][] = [
  ["30_exam1_text_layer.pdf", await digitalPdf()],
  ["31_exam1_scanned.pdf", await scannedPdf(1)],
  ["41_exam1_scanned_4_pages.pdf", await scannedPdf(4)],
];
for (const [name, bytes] of files) {
  writeFileSync(join(out, name), bytes);
  console.log(`${name}  ${(bytes.length / 1024).toFixed(1)} KB`);
}
