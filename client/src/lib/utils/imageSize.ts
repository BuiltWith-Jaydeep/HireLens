// BUG-007 / BUG-008: read an image's size from its first bytes WITHOUT decoding
// it, so a 12000 × 12000 picture or a PDF renamed .png is refused before the
// crop window ever opens. Only PNG, JPEG and WebP are understood (the only
// types the product accepts).

/** The longest side the browser will open, same as the server's logo rule. */
export const MAX_IMAGE_SIDE = 4000;

export interface ImageSize {
  width: number;
  height: number;
}

export function readImageSize(bytes: Uint8Array): ImageSize | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u8 = bytes;
  // PNG: signature, then the IHDR chunk holds width and height.
  if (u8.length >= 24 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) {
    return { width: v.getUint32(16), height: v.getUint32(20) };
  }
  // WebP: RIFF....WEBP then VP8 (lossy), VP8L (lossless) or VP8X (extended).
  if (u8.length >= 30 && u8[0] === 0x52 && u8[1] === 0x49 && u8[8] === 0x57 && u8[9] === 0x45) {
    const kind = String.fromCharCode(u8[12]!, u8[13]!, u8[14]!, u8[15]!);
    if (kind === "VP8X") return { width: 1 + (u8[24]! | (u8[25]! << 8) | (u8[26]! << 16)), height: 1 + (u8[27]! | (u8[28]! << 8) | (u8[29]! << 16)) };
    if (kind === "VP8L") {
      const b = v.getUint32(21, true);
      return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
    }
    if (kind === "VP8 ") return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff };
    return null;
  }
  // JPEG: walk the segments until a "start of frame" marker.
  if (u8.length > 4 && u8[0] === 0xff && u8[1] === 0xd8) {
    let i = 2;
    while (i + 9 < u8.length) {
      if (u8[i] !== 0xff) return null;
      const marker = u8[i + 1]!;
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01 || marker === 0xff) {
        i += marker === 0xff ? 1 : 2;
        continue;
      }
      const length = v.getUint16(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: v.getUint16(i + 5), width: v.getUint16(i + 7) };
      }
      i += 2 + length;
    }
  }
  return null;
}

/** null when the picture can be opened; otherwise the message to show. */
export async function imageProblem(file: File): Promise<string | null> {
  let size: ImageSize | null = null;
  try {
    size = readImageSize(new Uint8Array(await file.slice(0, 2_000_000).arrayBuffer()));
  } catch {
    size = null;
  }
  if (!size || size.width < 1 || size.height < 1) {
    return "That file isn't a readable image. Use a PNG, JPG or WebP.";
  }
  if (size.width > MAX_IMAGE_SIDE || size.height > MAX_IMAGE_SIDE) {
    return `This image is too large (${size.width} × ${size.height}). Choose one up to ${MAX_IMAGE_SIDE} px on its longest side.`;
  }
  return null;
}
