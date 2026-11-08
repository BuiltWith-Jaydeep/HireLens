// Turns a react-easy-crop pixel crop into the final square image file
// (BUG-002): both the logo and the photo are stored square, 1:1.

import type { Area } from "react-easy-crop";

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That image couldn't be read."));
    img.src = url;
  });
}

/** @param size the output's side in pixels (square) */
export async function cropToSquareFile(file: File, crop: Area, size: number, fileName: string): Promise<File> {
  const url = URL.createObjectURL(file);
  let img: HTMLImageElement;
  try {
    img = await loadImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("That image couldn't be cropped.");
  ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, size, size);

  const type = file.type === "image/png" ? "image/png" : "image/jpeg";
  const ext = type === "image/png" ? ".png" : ".jpg";
  const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.92));
  if (!blob) throw new Error("That image couldn't be cropped.");
  const baseName = fileName.replace(/\.[^.]+$/, "");
  return new File([blob], `${baseName}${ext}`, { type });
}
