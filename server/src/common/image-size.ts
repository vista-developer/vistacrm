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

/** RIFF header (12), chunk type and length (8), then the chunk data at 20. */
function webpSize(buffer: Buffer): ImageSize | null {
  if (buffer.length < 20) return null;
  if (
    buffer.toString('latin1', 0, 4) !== 'RIFF' ||
    buffer.toString('latin1', 8, 12) !== 'WEBP'
  ) {
    return null;
  }
  const chunk = buffer.toString('latin1', 12, 16);
  if (chunk === 'VP8 ') {
    // Frame tag (3), start code 9d 01 2a (3), then 14-bit width and height.
    if (buffer.length < 30) return null;
    if (buffer[23] !== 0x9d || buffer[24] !== 0x01 || buffer[25] !== 0x2a) {
      return null;
    }
    return {
      width: buffer.readUInt16LE(26) & 0x3fff,
      height: buffer.readUInt16LE(28) & 0x3fff,
    };
  }
  if (chunk === 'VP8L') {
    // Signature 0x2f, then 14 bits of width - 1 and 14 bits of height - 1.
    if (buffer.length < 25 || buffer[20] !== 0x2f) return null;
    const bits = buffer.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >>> 14) & 0x3fff) + 1,
    };
  }
  if (chunk === 'VP8X') {
    // Flags (4), then canvas width - 1 and height - 1 as 24-bit values.
    if (buffer.length < 30) return null;
    return {
      width: buffer.readUIntLE(24, 3) + 1,
      height: buffer.readUIntLE(27, 3) + 1,
    };
  }
  return null;
}

export function imageSize(buffer: Buffer): ImageSize | null {
  const size = pngSize(buffer) ?? jpegSize(buffer) ?? webpSize(buffer);
  if (size === null || size.width === 0 || size.height === 0) return null;
  return size;
}
