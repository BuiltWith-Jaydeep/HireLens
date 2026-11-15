import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// The real cropper needs a canvas; this stand-in only reports the picture's size, as it does when loaded.
vi.mock("react-easy-crop", () => ({
  default: ({ onMediaLoaded }: { onMediaLoaded?: (m: { naturalWidth: number; naturalHeight: number }) => void }) => {
    queueMicrotask(() => onMediaLoaded?.({ naturalWidth: 2000, naturalHeight: 1500 }));
    return <div data-testid="cropper" />;
  },
}));

import { CropModal } from "./CropModal";

describe("the crop window shows what was picked (S-023)", () => {
  it("names the file, its size in pixels and its weight", async () => {
    const file = new File([new Uint8Array(340 * 1024)], "me.png", { type: "image/png" });
    render(<CropModal file={file} round onCancel={() => {}} onChooseDifferent={() => {}} onCropped={() => {}} />);
    expect(await screen.findByText("me.png · 2000 × 1500 · 340 KB")).toBeInTheDocument();
  });
});
