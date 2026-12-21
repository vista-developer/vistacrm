/**
 * The drawn signature (plan 19b, 4.4 and 5.5). Strokes are lists of integer
 * coordinates in a 600 x 200 box. Pure: `parseStrokes` is the only way client
 * input becomes strokes, and `strokesPath` builds an SVG path from integers
 * only, so nothing typed by the client ever reaches the markup.
 */
import {
  SIGNATURE_HEIGHT,
  SIGNATURE_MIN_WIDTH,
  SIGNATURE_NUMBERS_MAX,
  SIGNATURE_STROKES_MAX,
  SIGNATURE_STROKE_NUMBERS_MAX,
  SIGNATURE_WIDTH,
} from '../../common/constants';

export type Strokes = number[][];

/** Valid strokes, or null when anything is off. */
export function parseStrokes(value: unknown): Strokes | null {
  if (!Array.isArray(value)) return null;
  if (value.length < 1 || value.length > SIGNATURE_STROKES_MAX) return null;
  const strokes: Strokes = [];
  let total = 0;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  for (const stroke of value as unknown[]) {
    if (!Array.isArray(stroke)) return null;
    const size = stroke.length;
    if (size < 2 || size > SIGNATURE_STROKE_NUMBERS_MAX || size % 2 !== 0) {
      return null;
    }
    total += size;
    if (total > SIGNATURE_NUMBERS_MAX) return null;
    const clean: number[] = [];
    for (const [index, item] of (stroke as unknown[]).entries()) {
      if (typeof item !== 'number' || !Number.isInteger(item)) return null;
      const limit = index % 2 === 0 ? SIGNATURE_WIDTH : SIGNATURE_HEIGHT;
      if (item < 0 || item > limit) return null;
      if (index % 2 === 0) {
        minX = Math.min(minX, item);
        maxX = Math.max(maxX, item);
      }
      clean.push(item);
    }
    strokes.push(clean);
  }
  if (maxX - minX < SIGNATURE_MIN_WIDTH) return null;
  return strokes;
}

/**
 * `M x y L x y ...` for each stroke: digits, spaces, M and L only. A stroke of
 * one point is drawn as a dot (a zero-length line with round caps).
 */
export function strokesPath(strokes: Strokes): string {
  return strokes
    .map((stroke) => {
      const points: string[] = [];
      for (let i = 0; i + 1 < stroke.length; i += 2) {
        points.push(`${stroke[i]} ${stroke[i + 1]}`);
      }
      const first = points[0] ?? '0 0';
      const rest = points.length === 1 ? [first] : points.slice(1);
      return `M ${first} L ${rest.join(' L ')}`;
    })
    .join(' ');
}
