"use client";

import { useEffect, useId, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { EraserIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  SIGNATURE_HEIGHT,
  SIGNATURE_NUMBERS_MAX,
  SIGNATURE_STROKE_NUMBERS_MAX,
  SIGNATURE_STROKES_MAX,
  SIGNATURE_WIDTH,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

/** Points closer than this (in the 600 x 200 box) are dropped, so a normal signature stays small. */
const MIN_STEP = 3;
const LINE_WIDTH = 3;

type Strokes = number[][];

const clamp = (value: number, max: number) =>
  Math.min(max, Math.max(0, Math.round(value)));

/**
 * Sizes the bitmap to the screen's pixels (sharp on high-density screens) and maps the 600 x 200
 * drawing box onto it. Resizing a canvas clears it and resets its state, so this is called before
 * every full redraw.
 */
function prepare(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(rect.width * ratio));
  const height = Math.max(1, Math.round(rect.height * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(width / SIGNATURE_WIDTH, 0, 0, height / SIGNATURE_HEIGHT, 0, 0);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = LINE_WIDTH;
  // The ink takes the theme's text colour from the canvas's own `text-foreground` class.
  ctx.strokeStyle = getComputedStyle(canvas).color;
  return ctx;
}

function drawStroke(ctx: CanvasRenderingContext2D, stroke: number[]) {
  ctx.beginPath();
  ctx.moveTo(stroke[0], stroke[1]);
  // A single point is a dot.
  if (stroke.length === 2) ctx.lineTo(stroke[0] + 0.01, stroke[1]);
  for (let i = 2; i < stroke.length; i += 2) ctx.lineTo(stroke[i], stroke[i + 1]);
  ctx.stroke();
}

function redraw(
  canvas: HTMLCanvasElement,
  strokes: Strokes,
): CanvasRenderingContext2D | null {
  const ctx = prepare(canvas);
  if (!ctx) return null;
  ctx.clearRect(0, 0, SIGNATURE_WIDTH, SIGNATURE_HEIGHT);
  for (const stroke of strokes) drawStroke(ctx, stroke);
  return ctx;
}

const totalNumbers = (strokes: Strokes) =>
  strokes.reduce((sum, stroke) => sum + stroke.length, 0);

/**
 * A drawing area for a signature. It works with a finger, a mouse and a pen (pointer events, with
 * `touch-none` so the page does not scroll while drawing). What is drawn is kept as integer
 * strokes in a 600 x 200 box, which is exactly what the server stores and prints, so the picture
 * is the same at any screen size; a resize redraws it. `onChange` gets a copy of the strokes when
 * a stroke ends and when the pad is cleared. A drawing cannot be made with a keyboard, so the form
 * offers the PDF route beside it.
 */
export function SignaturePad({
  label,
  disabled = false,
  error,
  describedBy,
  onChange,
}: {
  label: string;
  disabled?: boolean;
  error?: string;
  /** Id of a hint element shown under the pad. */
  describedBy?: string;
  onChange: (strokes: number[][]) => void;
}) {
  const uid = useId();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const strokesRef = useRef<Strokes>([]);
  const activePointer = useRef<number | null>(null);
  const [inked, setInked] = useState(false);
  const [full, setFull] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    ctxRef.current = redraw(canvas, strokesRef.current);
    const observer = new ResizeObserver(() => {
      ctxRef.current = redraw(canvas, strokesRef.current);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  function toBox(event: { clientX: number; clientY: number }) {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: clamp(((event.clientX - rect.left) / rect.width) * SIGNATURE_WIDTH, SIGNATURE_WIDTH),
      y: clamp(((event.clientY - rect.top) / rect.height) * SIGNATURE_HEIGHT, SIGNATURE_HEIGHT),
    };
  }

  function begin(x: number, y: number): boolean {
    const strokes = strokesRef.current;
    if (
      strokes.length >= SIGNATURE_STROKES_MAX ||
      totalNumbers(strokes) + 2 > SIGNATURE_NUMBERS_MAX
    ) {
      setFull(true);
      return false;
    }
    strokes.push([x, y]);
    const ctx = ctxRef.current;
    if (ctx) drawStroke(ctx, [x, y]);
    return true;
  }

  function extend(x: number, y: number) {
    const strokes = strokesRef.current;
    let stroke = strokes[strokes.length - 1];
    if (!stroke) return;
    const lastX = stroke[stroke.length - 2];
    const lastY = stroke[stroke.length - 1];
    if (Math.hypot(x - lastX, y - lastY) < MIN_STEP) return;
    if (totalNumbers(strokes) + 2 > SIGNATURE_NUMBERS_MAX) {
      setFull(true);
      return;
    }
    if (stroke.length + 2 > SIGNATURE_STROKE_NUMBERS_MAX) {
      // A very long line continues as a new stroke from where it stopped.
      if (strokes.length >= SIGNATURE_STROKES_MAX) {
        setFull(true);
        return;
      }
      stroke = [lastX, lastY];
      strokes.push(stroke);
    }
    stroke.push(x, y);
    const ctx = ctxRef.current;
    if (ctx) drawStroke(ctx, [lastX, lastY, x, y]);
  }

  function onPointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (disabled || activePointer.current !== null) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const { x, y } = toBox(event);
    if (!begin(x, y)) return;
    activePointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    setInked(true);
  }

  function onPointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (activePointer.current !== event.pointerId) return;
    // Fast strokes arrive as several points per event; use them all for a smooth line.
    const native = event.nativeEvent;
    const points =
      typeof native.getCoalescedEvents === "function"
        ? native.getCoalescedEvents()
        : [];
    for (const point of points.length > 0 ? points : [native]) {
      const { x, y } = toBox(point);
      extend(x, y);
    }
  }

  function finish(event: React.PointerEvent<HTMLCanvasElement>) {
    if (activePointer.current !== event.pointerId) return;
    activePointer.current = null;
    onChange(strokesRef.current.map((stroke) => stroke.slice()));
  }

  function clear() {
    strokesRef.current = [];
    activePointer.current = null;
    const canvas = canvasRef.current;
    if (canvas) ctxRef.current = redraw(canvas, strokesRef.current);
    setInked(false);
    setFull(false);
    onChange([]);
  }

  const labelId = `${uid}-label`;
  const errorId = `${uid}-error`;
  const fullId = `${uid}-full`;
  const described =
    [describedBy, full ? fullId : null, error ? errorId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-3">
        <Label id={labelId}>{label}</Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || !inked}
          onClick={clear}
        >
          <HugeiconsIcon icon={EraserIcon} strokeWidth={2} data-icon="inline-start" />
          Clear
        </Button>
      </div>
      <div
        className={cn(
          "relative aspect-[3/1] w-full overflow-hidden rounded-2xl bg-muted/60 ring-1 ring-border",
          error && "ring-destructive",
          disabled && "opacity-60",
        )}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-5 bottom-[24%] border-b border-border"
        />
        {inked ? null : (
          <p
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted-foreground"
          >
            Sign here
          </p>
        )}
        <canvas
          ref={canvasRef}
          role="img"
          aria-labelledby={labelId}
          aria-describedby={described}
          className="absolute inset-0 size-full touch-none text-foreground select-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finish}
          onPointerCancel={finish}
          onLostPointerCapture={finish}
        />
      </div>
      {full ? (
        <p id={fullId} role="status" className="text-sm text-muted-foreground">
          That is the most the signature can hold. Press Clear to start again.
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
