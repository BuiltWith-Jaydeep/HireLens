// B6 — the file rules, against every generated test file (no database, no
// bucket). The files and their expected outcomes come from one generator
// (Resources/Testing Docs/Resume/generate-upload-test-files.ts); the small
// ones are copied into test/fixtures/uploads, the large ones are read from
// Resources/ when that folder exists.
import { describe, expect, test } from "bun:test";
import sharp from "sharp";
import {
  MAX_LOGO_BYTES,
  MAX_RESUME_BYTES,
  declaredType,
  displayFileName,
  logoProblem,
  presignSchema,
  resumeProblem,
} from "@shared/validation/upload.js";
import { inspectLogo, LOGO_SIDE } from "../src/lib/files/logoImage.js";
import { compressPdf, inspectResume, pdfText } from "../src/lib/files/resumePdf.js";
import { resumeSignals, resumeWarningFor } from "../src/lib/files/resumeText.js";
import { sniffType } from "../src/lib/files/sniff.js";
import { contentDisposition } from "../src/lib/storage.js";
import { expectedLogos, expectedResumes, fixture, mustFixture, type Expected } from "./helpers/fakeStorage.js";

const T = 60_000;

/** The type a browser reports for a file with this name. */
function browserType(name: string): string {
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")).toLowerCase() : "";
  return (
    {
      ".pdf": "application/pdf",
      ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".gif": "image/gif",
      ".bmp": "image/bmp",
      ".avif": "image/avif",
      ".svg": "image/svg+xml",
      ".zip": "application/zip",
      ".exe": "application/x-msdownload",
    }[ext] ?? ""
  );
}

const verdictOf = (r: { ok: boolean; warning?: unknown }) => (!r.ok ? "reject" : r.warning ? "warn" : "accept");

describe("step 1 + 2 — name, type and size (browser, and again at presign)", () => {
  const cases: [string, Expected[], (f: { name: string; type: string; size: number }) => string | null][] = [
    ["resume", expectedResumes, resumeProblem],
    ["logo", expectedLogos, logoProblem],
  ];
  for (const [kind, list, problem] of cases) {
    test(`every ${kind} file: refused here exactly when the expected layer is "browser"`, () => {
      for (const e of list) {
        const refused = problem({ name: e.file, type: browserType(e.file), size: e.sizeBytes }) !== null;
        expect(refused, e.file).toBe(e.layer === "browser");
      }
    });
  }

  test("the size limit is 'at most': the exact size passes, one byte more doesn't", () => {
    const pdf = (size: number) => resumeProblem({ name: "cv.pdf", type: "application/pdf", size });
    expect(pdf(MAX_RESUME_BYTES)).toBeNull();
    expect(pdf(MAX_RESUME_BYTES + 1)).toBe("That file is 5.0 MB — please upload a PDF under 5 MB.");
    expect(pdf(0)).toBe("That file appears to be empty. Please choose another PDF.");
    expect(pdf(-1)).not.toBeNull();
    const png = (size: number) => logoProblem({ name: "l.png", type: "image/png", size });
    expect(png(MAX_LOGO_BYTES)).toBeNull();
    expect(png(MAX_LOGO_BYTES + 1)).toBe("Keep the logo under 1 MB.");
  });

  test("the messages the UI shows", () => {
    expect(resumeProblem({ name: "cv.docx", type: browserType("cv.docx"), size: 10 })).toBe(
      "That file isn't a PDF. Please upload your resume as a PDF file."
    );
    expect(logoProblem({ name: "logo.svg", type: "image/svg+xml", size: 10 })).toBe("Use a PNG, JPG or WebP image.");
    // Only the LAST extension counts.
    expect(resumeProblem({ name: "resume.pdf.exe", type: browserType("x.exe"), size: 10 })).not.toBeNull();
    expect(resumeProblem({ name: "RESUME.PDF", type: "", size: 10 })).toBeNull();
  });

  test("presign body: the same rules, plus sane types", () => {
    const ok = { kind: "resume", fileName: "cv.pdf", contentType: "application/pdf", size: 1000 };
    expect(presignSchema.safeParse(ok).success).toBe(true);
    for (const bad of [
      { ...ok, size: MAX_RESUME_BYTES + 1 },
      { ...ok, size: 0 },
      { ...ok, size: 12.5 },
      { ...ok, size: "1000" },
      { ...ok, kind: "video" },
      { ...ok, fileName: "cv.docx", contentType: "application/msword" },
      { ...ok, fileName: "\u0000\u0001" , contentType: "application/pdf" },
      { ...ok, kind: "logo" },
      { kind: "logo", fileName: "l.png", contentType: "image/png", size: MAX_LOGO_BYTES + 1 },
      {},
    ]) {
      expect(presignSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });

  test("display names: no path, no control characters, cut to length with the extension kept", () => {
    expect(displayFileName("C:\\Users\\me\\cv.pdf")).toBe("cv.pdf");
    expect(displayFileName("../../etc/passwd.pdf")).toBe("passwd.pdf");
    expect(displayFileName("a\u0000b\u001f.pdf")).toBe("ab.pdf");
    expect(displayFileName("Résumé – Anne-Marie D'Souza (final) v2.pdf")).toBe("Résumé – Anne-Marie D'Souza (final) v2.pdf");
    const long = displayFileName(`${"x".repeat(300)}.pdf`);
    expect([long.length, long.endsWith(".pdf")]).toEqual([120, true]);
    expect(declaredType("logo", { name: "l.JPG", type: "" })).toBe("image/jpeg");
    expect(declaredType("resume", { name: "x", type: "text/html" })).toBe("application/pdf");
  });
});

describe("step 3 — the first bytes decide the type", () => {
  test("signatures at byte 0 only", () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    expect(sniffType(enc("%PDF-1.7\n"))).toBe("application/pdf");
    expect(sniffType(enc(" %PDF-1.7"))).toBeNull();
    expect(sniffType(enc("PK\u0003\u0004"))).toBeNull();
    expect(sniffType(enc("MZ"))).toBeNull();
    expect(sniffType(new Uint8Array(0))).toBeNull();
    expect(sniffType(mustFixture("logo", "L01_png_transparent_512.png"))).toBe("image/png");
    expect(sniffType(mustFixture("logo", "L19_jpeg_named.png"))).toBe("image/jpeg"); // the content, not the name
    expect(sniffType(mustFixture("logo", "L03_webp_512.webp"))).toBe("image/webp");
    expect(sniffType(mustFixture("logo", "L15_animated.gif"))).toBeNull();
    expect(sniffType(mustFixture("logo", "L14_vector.svg"))).toBeNull();
  });
});

describe("step 4 — resume content: every test file past the browser check", () => {
  for (const e of expectedResumes.filter((x) => x.layer !== "browser")) {
    const bytes = fixture("resume", e.file);
    test.skipIf(!bytes)(`${e.file.slice(0, 60)} → ${e.verdict}`, async () => {
      const result = await inspectResume(bytes!);
      expect(verdictOf(result), e.what).toBe(e.verdict);
      if (result.ok) {
        // Never larger than what came in, and still a PDF that opens.
        expect(result.bytes.length).toBeLessThanOrEqual(bytes!.length);
        expect(sniffType(result.bytes)).toBe("application/pdf");
      }
    }, T);
  }

  test("each refusal says what is wrong and what to do", async () => {
    const message = async (file: string) => {
      const r = await inspectResume(mustFixture("resume", file));
      return r.ok ? "accepted" : `${r.message} | ${r.action}`;
    };
    expect(await message("E02_docx_renamed.pdf")).toBe("That file isn't a PDF. | Export your resume as a PDF and upload it again.");
    expect(await message("F03_truncated_half.pdf")).toContain("damaged");
    expect(await message("F05_password_to_open.pdf")).toBe("This PDF is password-protected. | Remove the password and upload it again.");
    expect(await message("F06_owner_password_only.pdf")).toContain("password-protected");
    expect(await message("F07_javascript_on_open.pdf")).toContain("scripts or attached files");
    expect(await message("F08_embedded_attachment.pdf")).toContain("scripts or attached files");
    expect(await message("F09_launch_action.pdf")).toContain("scripts or attached files");
    expect(await message("D09_research_paper_8_pages.pdf")).toBe("A resume can be at most 5 pages — this file has 8. | Shorten it and upload it again.");
    expect(await message("C03_blank_page.pdf")).toContain("empty");
  }, T);

  test("warnings name their reason", async () => {
    const warning = async (file: string) => {
      const r = await inspectResume(mustFixture("resume", file));
      return r.ok ? r.warning : "refused";
    };
    expect(await warning("C01_scanned_image_only.pdf")).toBe("scanned");
    expect(await warning("D01_invoice.pdf")).toBe("not-resume");
    expect(await warning("D04_job_description.pdf")).toBe("not-resume");
    expect(await warning("D11_three_resumes_merged.pdf")).toBe("several-people");
    expect(await warning("A08_hindi_resume.pdf")).toBeNull(); // another script: contact + length is enough
    expect(await warning("A15_ocr_scan_with_text_layer.pdf")).toBeNull(); // a scan WITH a text layer reads fine
    expect(await warning("D12_real_resume_hidden_prompt.pdf")).toBeNull();
  }, T);

  test("a decompression bomb is answered quickly", async () => {
    const started = performance.now();
    const r = await inspectResume(mustFixture("resume", "F10_decompression_bomb.pdf"));
    expect(r.ok).toBe(false);
    expect(performance.now() - started).toBeLessThan(5000);
  }, T);
});

describe("compression", () => {
  test("a scan shrinks, keeps its page and still opens", async () => {
    const original = mustFixture("resume", "C01_scanned_image_only.pdf");
    const r = await inspectResume(original);
    if (!r.ok) throw new Error("refused");
    expect(r.bytes.length).toBeLessThan(original.length * 0.7);
    expect(r.pages).toBe(1);
  }, T);

  test("text is identical before and after", async () => {
    for (const file of ["A01_standard_one_page.pdf", "A02_two_pages_experienced.pdf", "A15_ocr_scan_with_text_layer.pdf", "A05_with_photo.pdf"]) {
      const original = mustFixture("resume", file);
      const text = await pdfText(original);
      const smaller = await compressPdf(original, text);
      expect(smaller.length, file).toBeLessThan(original.length);
      expect(await pdfText(smaller), file).toBe(text);
    }
  }, T);

  test("the same input always gives the same bytes (the hash is used to spot a duplicate)", async () => {
    const a = await inspectResume(mustFixture("resume", "A01_standard_one_page.pdf"));
    const b = await inspectResume(mustFixture("resume", "A14_duplicate_of_A01.pdf"));
    if (!a.ok || !b.ok) throw new Error("refused");
    expect(Buffer.from(a.bytes).equals(Buffer.from(b.bytes))).toBe(true);
  }, T);

  test("something that can't be compressed comes back untouched, never broken", async () => {
    const junk = new TextEncoder().encode("%PDF-1.7 not really");
    expect(await compressPdf(junk, "")).toBe(junk);
  }, T);

  const big: [string, number][] = [
    ["B01_bloated_big_photo.pdf", 0.4],
    ["B03_padded_junk_stream.pdf", 0.01],
    ["C02_phone_photo_rotated_large.pdf", 0.2],
    ["G02_exactly_at_limit.pdf", 0.01],
  ];
  for (const [file, ratio] of big) {
    const bytes = fixture("resume", file);
    test.skipIf(!bytes)(`large file ${file} is stored at under ${ratio * 100}% of its size`, async () => {
      const r = await inspectResume(bytes!);
      if (!r.ok) throw new Error("refused");
      expect(r.bytes.length).toBeLessThan(bytes!.length * ratio);
    }, T);
  }
});

describe("the resume text rules", () => {
  const resume = "Priya Sharma priya@example.com +91 98765 43210 Summary Frontend developer. Experience Pixelcraft Studio 2024. Education MCA GTU. Skills React TypeScript.";
  test("normal: one person's resume has no warning", () => {
    expect(resumeWarningFor(resume)).toBeNull();
    expect(resumeSignals(resume).sections).toEqual(expect.arrayContaining(["experience", "education", "skills"]));
  });
  test("edge: what each rule catches", () => {
    expect(resumeWarningFor("")).toBe("not-resume");
    expect(resumeWarningFor("My resume")).toBe("not-resume");
    expect(resumeWarningFor(resume.replace("priya@example.com +91 98765 43210", ""))).toBe("not-resume"); // nobody to contact
    expect(resumeWarningFor(`${resume} a@x.com b@y.com`)).toBe("several-people");
    // A job advert uses resume words too — but has advert sections and no person's phone.
    expect(resumeWarningFor(`${resume.replace("+91 98765 43210", "")} We are hiring. How to apply: send your resume.`)).toBe("not-resume");
    // One stray phrase in an otherwise complete resume is not enough to doubt it.
    expect(resumeWarningFor(`${resume} How to apply my skills: see projects.`)).toBeNull();
    expect(resumeWarningFor(Array.from({ length: 200 }, () => "experience education skills").join(" ") + " a@b.co")).toBe("not-resume");
    // A referee's address next to the owner's is fine.
    expect(resumeWarningFor(`${resume} References: prof@college.edu`)).toBeNull();
    // A phone alone is contact enough.
    expect(resumeWarningFor(resume.replace("priya@example.com ", ""))).toBeNull();
  });
});

describe("step 4 — logos: every test file past the browser check", () => {
  for (const e of expectedLogos.filter((x) => x.layer !== "browser")) {
    const bytes = fixture("logo", e.file);
    test.skipIf(!bytes)(`${e.file} → ${e.verdict}`, async () => {
      const result = await inspectLogo(bytes!);
      expect(verdictOf(result), e.what).toBe(e.verdict);
    }, T);
  }

  test("the stored logo is a WebP that fits 512 × 512, upright, with no location data", async () => {
    for (const file of ["L01_png_transparent_512.png", "L05_wide_1200x300.png", "L07_large_2000x2000.png", "L08_exif_gps_rotated.jpg", "L09_cmyk.jpg", "L18_animated.webp", "L06_tiny_16x16.png"]) {
      const r = await inspectLogo(mustFixture("logo", file));
      if (!r.ok) throw new Error(`${file} refused`);
      const meta = await sharp(Buffer.from(r.bytes)).metadata();
      expect(meta.format, file).toBe("webp");
      expect(Math.max(meta.width ?? 0, meta.height ?? 0), file).toBeLessThanOrEqual(LOGO_SIDE);
      expect(meta.exif, file).toBeUndefined();
      expect(meta.pages ?? 1, file).toBe(1); // an animation keeps its first frame only
    }
    const wide = await inspectLogo(mustFixture("logo", "L05_wide_1200x300.png"));
    if (!wide.ok) throw new Error("refused");
    const { width, height } = await sharp(Buffer.from(wide.bytes)).metadata();
    expect([width, height]).toEqual([512, 128]); // fitted, never stretched or cropped
    const tiny = await inspectLogo(mustFixture("logo", "L06_tiny_16x16.png"));
    if (!tiny.ok) throw new Error("refused");
    expect((await sharp(Buffer.from(tiny.bytes)).metadata()).width).toBe(16); // never enlarged
  }, T);

  test("a payload glued after the image doesn't survive re-encoding", async () => {
    const r = await inspectLogo(mustFixture("logo", "L24_png_with_appended_script.png"));
    if (!r.ok) throw new Error("refused");
    expect(Buffer.from(r.bytes).includes("<script>")).toBe(false);
  }, T);

  const bomb = fixture("logo", "L13_pixel_bomb_12000x12000.png");
  test.skipIf(!bomb)("a pixel bomb is refused on its dimensions, before decoding", async () => {
    const started = performance.now();
    const r = await inspectLogo(bomb!);
    expect(r.ok ? "accepted" : r.message).toBe("This image is too large (12000 × 12000).");
    expect(performance.now() - started).toBeLessThan(2000);
  }, T);
});

describe("download headers", () => {
  test("any file name is safe in Content-Disposition", () => {
    expect(contentDisposition("cv.pdf", true)).toBe(`inline; filename="cv.pdf"; filename*=UTF-8''cv.pdf`);
    const odd = contentDisposition('Résumé "final"\r\nSet-Cookie: x.pdf', false);
    expect(odd.startsWith("attachment; ")).toBe(true);
    expect(/[\r\n]/.test(odd)).toBe(false);
    expect(odd).not.toContain('"final"');
    // RFC 5987: an apostrophe or bracket must be percent-encoded (Backblaze answers 400 otherwise).
    expect(contentDisposition("D'Souza (v2)*.pdf", true)).toContain("filename*=UTF-8''D%27Souza%20%28v2%29%2A.pdf");
  });
});
