/**
 * Width and height of a PNG or JPEG from its header alone (plan 19, 5.12).
 * Pure: nothing is decoded. Null when the header is missing, cut short or not
 * one of the two formats, so a caller refuses the file.
 */
export type ImageSize = { width: number; height: number };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Signature (8) + IHDR length and type (8) + width and height (8). */
const PNG_MIN_LENGTH = 24;

function pngSize(buffer: Buffer): ImageSize | null {
  if (buffer.length < PNG_MIN_LENGTH) return null;
  if (!PNG_SIGNATURE.every((byte, i) => buffer[i] === byte)) return null;
  if (buffer.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

/** Start-of-frame markers carry the size; C4, C8 and CC share the range but do not. */
function isStartOfFrame(marker: number): boolean {
  return (
    marker >= 0xc0 &&
    marker <= 0xcf &&
    marker !== 0xc4 &&
    marker !== 0xc8 &&
    marker !== 0xcc
  );
}

function jpegSize(buffer: Buffer): ImageSize | null {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xff) return null;
    let marker = buffer[offset + 1] ?? 0;
    // Fill bytes: any number of 0xFF may precede a marker.
    while (marker === 0xff && offset + 2 < buffer.length) {
      offset += 1;
      marker = buffer[offset + 1] ?? 0;
    }
    // Markers without a length: standalone and restart markers.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      offset += 2;
      continue;
    }
    // Start of scan or end of image before any frame header.
    if (marker === 0xda || marker === 0xd9) return null;
    const length = buffer.readUInt16BE(offset + 2);
    if (length < 2) return null;
    if (isStartOfFrame(marker)) {
      if (offset + 9 > buffer.length) return null;
      return {
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
      };
    }
    offset += 2 + length;
  }
  return null;
}

export function imageSize(buffer: Buffer): ImageSize | null {
  const size = pngSize(buffer) ?? jpegSize(buffer);
  if (size === null || size.width === 0 || size.height === 0) return null;
  return size;
}
