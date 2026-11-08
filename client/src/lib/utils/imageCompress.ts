// Browser-side image compression (BUG-002): a picked logo/photo is resized
// and re-encoded on a <canvas> so it fits the server's 1 MB limit before the
// upload ever starts — the person never sees "keep it under 1 MB".

const MAX_DIMENSION = 1200;
const TARGET_BYTES = 1024 * 1024;
const QUALITY_STEPS = [0.92, 0.85, 0.75, 0.65, 0.55, 0.45];

async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    const loaded = new Promise<HTMLImageElement>((resolve, reject) => {
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("That image couldn't be read."));
    });
    img.src = url;
    return await loaded;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Resize to at most 1200px on the long side and re-encode, trying lower
 * quality steps until the result is under 1 MB. Returns the original file
 * untouched if it is already small enough. Throws only when even the lowest
 * quality step can't get under the limit.
 */
export async function compressImage(file: File): Promise<File> {
  if (file.size <= TARGET_BYTES) return file;

  const img = await loadImage(file);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("We couldn't optimise this image. Please use an image under 1 MB.");
  ctx.drawImage(img, 0, 0, width, height);

  // PNG has no quality knob worth trying repeatedly; re-encode as JPEG for
  // the size pass (the server only cares about the final bytes/type pair).
  const type = file.type === "image/png" ? "image/jpeg" : file.type || "image/jpeg";
  const ext = type === "image/jpeg" ? ".jpg" : type === "image/webp" ? ".webp" : ".png";
  const baseName = file.name.replace(/\.[^.]+$/, "");

  for (const quality of QUALITY_STEPS) {
    const blob = await canvasToBlob(canvas, type, quality);
    if (blob && blob.size <= TARGET_BYTES) {
      return new File([blob], `${baseName}${ext}`, { type });
    }
  }

  throw new Error("We couldn't optimise this image. Please use an image under 1 MB.");
}
