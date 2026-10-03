// A company logo: is it really an image, and the stored copy (phases.md B6).
//
// Whatever was uploaded, what is stored is OUR re-encoding of its pixels: a
// WebP that fits in 512 × 512. That drops location data (EXIF), anything glued
// after the image, and every megapixel a logo doesn't need.
import sharp from "sharp";
import { refuse, sniffType, type Refusal } from "./sniff.js";

export interface LogoAccepted {
  ok: true;
  bytes: Uint8Array;
  contentType: "image/webp";
}

/** Read from the header BEFORE decoding: a 12000 × 12000 PNG is 430 MB of pixels. */
export const MAX_LOGO_SIDE = 4000;
export const LOGO_SIDE = 512;

const DAMAGED = refuse("This image is damaged and can't be opened.", "Choose another PNG, JPG or WebP image.");

export async function inspectLogo(bytes: Uint8Array): Promise<LogoAccepted | Refusal> {
  if (!sniffType(bytes)?.startsWith("image/")) {
    return refuse("That file isn't a PNG, JPG or WebP image.", "Choose a PNG, JPG or WebP image.");
  }
  try {
    // metadata() reads only the header, so it is safe on any size; decoding below is not.
    const { width, height } = await sharp(Buffer.from(bytes), { limitInputPixels: false }).metadata();
    if (!width || !height) return DAMAGED;
    if (width > MAX_LOGO_SIDE || height > MAX_LOGO_SIDE) {
      return refuse(
        `This image is too large (${width} × ${height}).`,
        `Use an image up to ${MAX_LOGO_SIDE} × ${MAX_LOGO_SIDE} pixels.`
      );
    }
    const data = await sharp(Buffer.from(bytes), { limitInputPixels: MAX_LOGO_SIDE * MAX_LOGO_SIDE })
      .rotate() // apply the camera's "rotated" flag, then drop it with the rest of the metadata
      .resize({ width: LOGO_SIDE, height: LOGO_SIDE, fit: "inside", withoutEnlargement: true })
      .toColourspace("srgb")
      .webp({ quality: 85 })
      .toBuffer();
    return { ok: true, bytes: new Uint8Array(data), contentType: "image/webp" };
  } catch {
    return DAMAGED;
  }
}
