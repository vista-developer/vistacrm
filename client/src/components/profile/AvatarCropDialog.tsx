"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { AVATAR_CROP_OUTPUT_PX } from "@/lib/avatar";

const STAGE = 280;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const STEP = 12;

function readableSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

type Natural = { width: number; height: number };

/**
 * Move and zoom a chosen picture inside a round frame, then hand back a square JPEG made in the
 * browser. Drag (or arrow keys) moves, the slider (or + and -) zooms. No library: the crop is
 * drawn on a canvas. The server centre-crops and re-encodes again.
 */
export function AvatarCropDialog({
  file,
  saving,
  error,
  onCancel,
  onSave,
}: {
  file: File;
  saving: boolean;
  error: string;
  onCancel: () => void;
  onSave: (cropped: File) => void;
}) {
  const labelId = useId();
  const imgRef = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(
    null,
  );
  const [url, setUrl] = useState<string | null>(null);
  const [natural, setNatural] = useState<Natural | null>(null);
  const [loadError, setLoadError] = useState("");
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [working, setWorking] = useState(false);
  const [cropError, setCropError] = useState("");

  useEffect(() => {
    // A data URL needs no clean-up, so a strict-mode remount cannot leave a revoked address.
    let current = true;
    const reader = new FileReader();
    reader.onload = () => {
      if (current && typeof reader.result === "string") setUrl(reader.result);
    };
    reader.onerror = () => {
      if (current)
        setLoadError("This picture can't be opened. Choose another one.");
    };
    reader.readAsDataURL(file);
    return () => {
      current = false;
    };
  }, [file]);

  const base = natural
    ? Math.max(STAGE / natural.width, STAGE / natural.height)
    : 1;

  const clamp = useCallback(
    (x: number, y: number, z: number) => {
      if (!natural) return { x: 0, y: 0 };
      const scale = base * z;
      return {
        x: Math.min(0, Math.max(STAGE - natural.width * scale, x)),
        y: Math.min(0, Math.max(STAGE - natural.height * scale, y)),
      };
    },
    [natural, base],
  );

  function onLoad() {
    const img = imgRef.current;
    if (!img || img.naturalWidth === 0) return;
    const size = { width: img.naturalWidth, height: img.naturalHeight };
    const scale = Math.max(STAGE / size.width, STAGE / size.height);
    setNatural(size);
    setZoom(MIN_ZOOM);
    setPos({
      x: (STAGE - size.width * scale) / 2,
      y: (STAGE - size.height * scale) / 2,
    });
  }

  function changeZoom(next: number) {
    if (!natural) return;
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    const oldScale = base * zoom;
    const newScale = base * z;
    // Keep the point in the middle of the frame where it is.
    const cx = (STAGE / 2 - pos.x) / oldScale;
    const cy = (STAGE / 2 - pos.y) / oldScale;
    setZoom(z);
    setPos(clamp(STAGE / 2 - cx * newScale, STAGE / 2 - cy * newScale, z));
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!natural || working || saving) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      px: pos.x,
      py: pos.y,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start) return;
    setPos(
      clamp(
        start.px + event.clientX - start.x,
        start.py + event.clientY - start.y,
        zoom,
      ),
    );
  }

  function onPointerUp() {
    drag.current = null;
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!natural) return;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [STEP, 0],
      ArrowRight: [-STEP, 0],
      ArrowUp: [0, STEP],
      ArrowDown: [0, -STEP],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      setPos(clamp(pos.x + move[0], pos.y + move[1], zoom));
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      changeZoom(zoom + 0.25);
    } else if (event.key === "-") {
      event.preventDefault();
      changeZoom(zoom - 0.25);
    }
  }

  async function save() {
    const img = imgRef.current;
    if (!img || !natural || working || saving) return;
    setCropError("");
    setWorking(true);
    try {
      const scale = base * zoom;
      const canvas = document.createElement("canvas");
      canvas.width = AVATAR_CROP_OUTPUT_PX;
      canvas.height = AVATAR_CROP_OUTPUT_PX;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("no canvas");
      context.imageSmoothingQuality = "high";
      // A transparent picture would turn black as a JPEG.
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(
        img,
        -pos.x / scale,
        -pos.y / scale,
        STAGE / scale,
        STAGE / scale,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.92),
      );
      if (!blob) throw new Error("no blob");
      onSave(new File([blob], "avatar.jpg", { type: "image/jpeg" }));
    } catch {
      setCropError("The picture could not be prepared. Try another one.");
    } finally {
      setWorking(false);
    }
  }

  const busy = working || saving;
  const message = error || cropError || loadError;
  const scale = base * zoom;

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !busy) onCancel();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Position your picture</DialogTitle>
          <DialogDescription>
            {file.name} · {readableSize(file.size)}. Drag to move and use the
            slider to zoom.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-4">
          <div
            role="group"
            tabIndex={0}
            aria-label="Picture position. Use the arrow keys to move, plus and minus to zoom."
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={onKeyDown}
            style={{ width: STAGE, height: STAGE, touchAction: "none" }}
            className="relative max-w-full cursor-grab overflow-hidden rounded-2xl bg-muted outline-none active:cursor-grabbing focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                ref={imgRef}
                src={url}
                alt=""
                draggable={false}
                onLoad={onLoad}
                onError={() =>
                  setLoadError(
                    "This picture can't be opened. Choose a PNG, JPEG or WebP picture.",
                  )
                }
                style={
                  natural
                    ? {
                        width: natural.width * scale,
                        height: natural.height * scale,
                        transform: `translate(${pos.x}px, ${pos.y}px)`,
                      }
                    : undefined
                }
                className="pointer-events-none absolute top-0 left-0 max-w-none select-none"
              />
            ) : null}
            {/* The round mask: the square outside the circle is dimmed. */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_color-mix(in_oklab,var(--background)_60%,transparent)] ring-2 ring-primary"
            />
          </div>
          <div className="grid w-full max-w-xs gap-2">
            <Label id={labelId}>Zoom</Label>
            <Slider
              aria-labelledby={labelId}
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.05}
              value={[zoom]}
              disabled={!natural || busy}
              onValueChange={(next) =>
                changeZoom(Array.isArray(next) ? (next[0] ?? zoom) : next)
              }
            />
          </div>
          {message ? (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!natural || busy}
            onClick={() => void save()}
          >
            {busy ? "Saving…" : "Save picture"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
