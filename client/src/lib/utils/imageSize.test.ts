import { describe, expect, it } from "vitest";
import { imageProblem, readImageSize } from "./imageSize";

const png = (w: number, h: number) => {
  const b = new Uint8Array(64);
  const v = new DataView(b.buffer);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  v.setUint32(16, w);
  v.setUint32(20, h);
  return b;
};
const file = (bytes: Uint8Array, name = "p.png") => new File([bytes as BlobPart], name);

describe("image size from the header (BUG-007, BUG-008)", () => {
  it("reads a PNG without decoding it", () => expect(readImageSize(png(2000, 1500))).toEqual({ width: 2000, height: 1500 }));
  it("reads a JPEG start-of-frame", () => {
    const j = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x03, 0xe8, 0x07, 0xd0, 3, 0, 0, 0]);
    expect(readImageSize(j)).toEqual({ width: 2000, height: 1000 });
  });
  it("lets a normal photo through", async () => expect(await imageProblem(file(png(2000, 2000)))).toBeNull());
  it("refuses 12000 × 12000 with its size in the message", async () =>
    expect(await imageProblem(file(png(12000, 12000)))).toMatch(/too large \(12000 × 12000\)/));
  it("refuses a PDF or HTML named .png", async () => {
    expect(await imageProblem(file(new TextEncoder().encode("%PDF-1.7 hello world this is not an image at all")))).toMatch(/isn't a readable image/);
    expect(await imageProblem(file(new TextEncoder().encode("<html><body>nope</body></html> padding padding")))).toMatch(/isn't a readable image/);
  });
});
