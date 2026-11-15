// BUG-002: the logo/photo flow — compress on a canvas if needed, show the
// crop modal, then upload the cropped result through useFileUpload (so the
// "upload anyway?" warning still works for an image kind, same as a resume).
//
//   const { pick, picked, phase, percent, cropModal, warningModal, isUploading, reset }
//     = useImageUpload("logo");
//   <input onChange={(e) => pick(e.target.files?.[0])} />
//   …render {cropModal} and {warningModal}; `picked` resolves once uploaded.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Area } from "react-easy-crop";
import { CropModal } from "./CropModal";
import { useFileUpload } from "./useFileUpload";
import type { UploadedFile } from "../../lib/api";
import type { UploadKind } from "@shared/validation/upload";
import { compressImage } from "../../lib/utils/imageCompress";
import { cropToSquareFile } from "../../lib/utils/cropImage";
import { imageProblem } from "../../lib/utils/imageSize";
import type { UploadPhase } from "./UploadProgress";

const CROP_OUTPUT_SIZE = 512;

interface UseImageUploadOptions {
  /** A round crop guide (the profile photo); the logo stays square-only. */
  round?: boolean;
}

export function useImageUpload(kind: UploadKind, { round }: UseImageUploadOptions = {}) {
  const { upload, warningModal, isUploading: uploadInFlight } = useFileUpload(kind);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<UploadPhase | null>(null);
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const resultRef = useRef<{ uploaded: UploadedFile; thumbnailUrl: string } | null>(null);
  const [result, setResult] = useState<{ uploaded: UploadedFile; thumbnailUrl: string } | null>(null);
  // The one thumbnail object URL currently alive, so a new one or a reset
  // always revokes it first instead of leaking it.
  const thumbnailUrlRef = useRef<string | null>(null);

  const revokeThumbnail = useCallback(() => {
    if (thumbnailUrlRef.current) URL.revokeObjectURL(thumbnailUrlRef.current);
    thumbnailUrlRef.current = null;
  }, []);

  useEffect(() => revokeThumbnail, [revokeThumbnail]);

  const reset = useCallback(() => {
    revokeThumbnail();
    setCropFile(null);
    setPhase(null);
    setPercent(0);
    setError(null);
    resultRef.current = null;
    setResult(null);
  }, [revokeThumbnail]);

  /** Start from a freshly picked file: validation already ran at the call site. */
  const pick = useCallback((file: File) => {
    setError(null);
    setResult(null);
    // BUG-007 / BUG-008: look at the picture's header first — an unreadable or huge
    // file never opens the crop window; the person gets a message instead.
    void imageProblem(file).then((problem) => (problem ? setError(problem) : setCropFile(file)));
  }, []);

  const chooseDifferent = useCallback(() => {
    setCropFile(null);
  }, []);

  const runUpload = useCallback(
    async (area: Area, source: File): Promise<UploadedFile | null> => {
      setCropFile(null);
      setError(null);
      setPhase("optimising");
      setPercent(0);
      try {
        const cropped = await cropToSquareFile(source, area, CROP_OUTPUT_SIZE, source.name);
        const compressed = await compressImage(cropped);
        setPhase("uploading");
        const uploaded = await upload(compressed, (p) => {
          setPercent(p);
          if (p >= 99) setPhase("checking");
        });
        if (!uploaded) {
          reset();
          return null;
        }
        revokeThumbnail();
        const thumbnailUrl = URL.createObjectURL(compressed);
        thumbnailUrlRef.current = thumbnailUrl;
        resultRef.current = { uploaded, thumbnailUrl };
        setResult(resultRef.current);
        setPhase("done");
        return uploaded;
      } catch (err) {
        setPhase(null);
        setError(err instanceof Error ? err.message : "We couldn't optimise this image. Please use an image under 1 MB.");
        return null;
      }
    },
    [reset, revokeThumbnail, upload]
  );

  const cropModal = cropFile ? (
    <CropModal
      file={cropFile}
      round={round}
      onCancel={() => setCropFile(null)}
      onChooseDifferent={chooseDifferent}
      onCropped={(area) => void runUpload(area, cropFile)}
    />
  ) : null;

  return {
    pick,
    cropModal,
    warningModal,
    phase,
    percent,
    error,
    result,
    isUploading: phase !== null && phase !== "done" ? true : uploadInFlight,
    reset,
  };
}
