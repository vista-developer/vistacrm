"use client";

import { useRef, useState } from "react";
import { isApiError } from "@/lib/api-error";
import { checkBrandImageFile } from "@/lib/brand-images";
import { registerUploadProgress } from "@/lib/upload-fetch";
import { useAppDispatch } from "@/store";
import { brandImagesApi } from "@/store/api/brandImagesApi";
import type { BrandImageItem, BrandImageUploadKind } from "@/types";

/**
 * Uploads one image of a kind to the library with progress. The client checks type and size
 * first for a quick message; the server decides. `upload` resolves to the new image, or null
 * after setting `error`.
 */
export function useBrandImageUpload(kind: BrandImageUploadKind) {
  const dispatch = useAppDispatch();
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState("");
  const busy = useRef(false);

  async function upload(file: File): Promise<BrandImageItem | null> {
    if (busy.current) return null;
    const problem = checkBrandImageFile(kind, file);
    if (problem) {
      setError(problem);
      return null;
    }
    busy.current = true;
    setError("");
    setPercent(0);
    const progress = registerUploadProgress((loaded, size) =>
      setPercent(size > 0 ? Math.min(100, Math.floor((loaded / size) * 100)) : 0),
    );
    try {
      return await dispatch(
        brandImagesApi.endpoints.uploadBrandImage.initiate(
          { kind, file, progressKey: progress.key },
          { track: false },
        ),
      ).unwrap();
    } catch (failure) {
      setError(
        isApiError(failure)
          ? (failure.fieldErrors?.file?.[0] ?? failure.message)
          : "The image could not be saved. Try again.",
      );
      return null;
    } finally {
      progress.release();
      setPercent(null);
      busy.current = false;
    }
  }

  return {
    upload,
    percent,
    uploading: percent !== null,
    error,
    clearError: () => setError(""),
  };
}
