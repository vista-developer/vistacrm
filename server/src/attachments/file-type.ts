import { ATTACHMENT_FILE_NAME_MAX_LENGTH } from '../common/constants';

export { fileKindOf, fileKindOfName } from '../common/file-kind';

export const MSG_FILE_TYPE =
  'Use a PDF, JPG, PNG, WebP, Word, Excel or CSV file';

export type DetectedFile = {
  /** Lowercase extension without the dot. */
  ext: string;
  /** Chosen by this table, never by the browser. */
  contentType: string;
  /** Shown inline: PDF and the three image types. */
  previewable: boolean;
};

const DOCX =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const PREVIEWABLE_TYPES: readonly string[] = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
];

export function isPreviewableType(contentType: string): boolean {
  return PREVIEWABLE_TYPES.includes(contentType);
}

function startsWith(buffer: Buffer, bytes: readonly number[]): boolean {
  return (
    buffer.length >= bytes.length && bytes.every((b, i) => buffer[i] === b)
  );
}

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const EOCD_MIN_SIZE = 22;
const EOCD_MAX_SEARCH = 65_557;
const CENTRAL_HEADER_SIZE = 46;

/** File names listed in a ZIP's central directory; null when it is not readable. */
function zipEntryNames(buffer: Buffer): string[] | null {
  if (buffer.length < EOCD_MIN_SIZE) return null;
  const lowest = Math.max(0, buffer.length - EOCD_MAX_SEARCH);
  let eocd = -1;
  for (let i = buffer.length - EOCD_MIN_SIZE; i >= lowest; i--) {
    if (buffer.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const names: string[] = [];
  for (let n = 0; n < count; n++) {
    if (offset + CENTRAL_HEADER_SIZE > buffer.length) return null;
    if (buffer.readUInt32LE(offset) !== CENTRAL_SIGNATURE) return null;
    const flags = buffer.readUInt16LE(offset + 8);
    if ((flags & 0x0041) !== 0) return null;
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const nameEnd = offset + CENTRAL_HEADER_SIZE + nameLength;
    if (nameEnd + extraLength + commentLength > eocd) return null;
    names.push(buffer.toString('utf8', offset + CENTRAL_HEADER_SIZE, nameEnd));
    offset = nameEnd + extraLength + commentLength;
  }
  return names;
}

const MACRO_SHEETS = 'xl/macrosheets/';

function isOfficeZip(buffer: Buffer, mainPart: string): boolean {
  if (!startsWith(buffer, ZIP_SIGNATURE)) return false;
  const names = zipEntryNames(buffer);
  if (names === null) return false;
  if (names.some((name) => name.toLowerCase().endsWith('vbaproject.bin'))) {
    return false;
  }
  // Excel 4.0 macro sheets run without a vbaProject.bin.
  if (names.some((name) => name.toLowerCase().startsWith(MACRO_SHEETS))) {
    return false;
  }
  return names.includes(mainPart);
}

/** The stream every old Word or Excel file with macros has. */
const OLE_MACRO_STREAM = Buffer.from('_VBA_PROJECT', 'utf16le');

/** Old Office files keep stream names as UTF-16 in the OLE directory. */
function hasOleStream(buffer: Buffer, names: readonly string[]): boolean {
  if (!startsWith(buffer, OLE_SIGNATURE)) return false;
  if (buffer.includes(OLE_MACRO_STREAM)) return false;
  return names.some((name) => buffer.includes(Buffer.from(name, 'utf16le')));
}

function isPlainText(buffer: Buffer): boolean {
  for (const byte of buffer) {
    if (byte === 0x09 || byte === 0x0a || byte === 0x0d) continue;
    if (byte < 0x20 || byte === 0x7f) return false;
  }
  return true;
}

export function extensionOf(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot < 0 ? '' : base.slice(dot + 1).toLowerCase();
}

/**
 * The extension picks the rule and the content must match it. The type the
 * browser sent is never looked at. Null means refuse the file. Checks the
 * type, not for viruses.
 */
export function detectFileType(
  name: string,
  buffer: Buffer,
): DetectedFile | null {
  const ext = extensionOf(name);
  const found = (contentType: string): DetectedFile => ({
    ext,
    contentType,
    previewable: isPreviewableType(contentType),
  });
  switch (ext) {
    case 'pdf':
      return startsWith(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d])
        ? found('application/pdf')
        : null;
    case 'jpg':
    case 'jpeg':
      return startsWith(buffer, [0xff, 0xd8, 0xff])
        ? found('image/jpeg')
        : null;
    case 'png':
      return startsWith(
        buffer,
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      )
        ? found('image/png')
        : null;
    case 'webp':
      return buffer.length >= 12 &&
        buffer.toString('latin1', 0, 4) === 'RIFF' &&
        buffer.toString('latin1', 8, 12) === 'WEBP'
        ? found('image/webp')
        : null;
    case 'docx':
      return isOfficeZip(buffer, 'word/document.xml') ? found(DOCX) : null;
    case 'xlsx':
      return isOfficeZip(buffer, 'xl/workbook.xml') ? found(XLSX) : null;
    case 'doc':
      return hasOleStream(buffer, ['WordDocument'])
        ? found('application/msword')
        : null;
    case 'xls':
      return hasOleStream(buffer, ['Workbook', 'Book'])
        ? found('application/vnd.ms-excel')
        : null;
    case 'csv':
      return buffer.length > 0 && isPlainText(buffer)
        ? found('text/csv')
        : null;
    default:
      return null;
  }
}

/** Control, invisible and text-direction characters. */
const REMOVED_CHARS =
  /[\p{Cc}\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069]/gu;

/**
 * Display name of an upload: last path part only, NFC, control and direction
 * characters removed, spaces collapsed, cut to the maximum length keeping the
 * extension. Never part of a path. Empty becomes `file.<ext>`.
 */
export function cleanFileName(name: string, fallbackExt: string): string {
  const last = name.split(/[\\/]/).pop() ?? '';
  const cleaned = last
    .normalize('NFC')
    .replace(REMOVED_CHARS, '')
    .replace(/\s+/g, ' ')
    .trim();
  const dot = cleaned.lastIndexOf('.');
  const base = dot < 0 ? cleaned : cleaned.slice(0, dot);
  const ext = dot < 0 ? '' : cleaned.slice(dot);
  if (base.replace(/[.\s]/g, '') === '') return `file.${fallbackExt}`;
  const max = ATTACHMENT_FILE_NAME_MAX_LENGTH;
  const keep = Array.from(base).slice(0, Math.max(1, max - ext.length));
  const result = `${keep.join('')}${ext}`;
  return Array.from(result).length <= max
    ? result
    : Array.from(result).slice(0, max).join('');
}

/**
 * The name a rename gives, or null when nothing is left to name it by. The
 * extension is always the stored one: typing it again is ignored (any case),
 * and typing another does not change the type, so `a.xlsx` on a PDF becomes
 * `a.xlsx.pdf`. Same cleaning and length rule as `cleanFileName`.
 */
export function renamedFileName(
  input: string,
  storedExt: string,
): string | null {
  const suffix = `.${storedExt.toLowerCase()}`;
  const last = input.split(/[\\/]/).pop() ?? '';
  let base = last
    .normalize('NFC')
    .replace(REMOVED_CHARS, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (base.toLowerCase().endsWith(suffix)) {
    base = base.slice(0, base.length - suffix.length).trim();
  }
  if (base.replace(/[.\s]/g, '') === '') return null;
  const room = Math.max(1, ATTACHMENT_FILE_NAME_MAX_LENGTH - suffix.length);
  const kept = Array.from(base).slice(0, room).join('').trimEnd();
  return `${kept}${suffix}`;
}

/** Lowercase extension of a storage key, which this server built itself. */
export function extensionOfKey(storageKey: string): string {
  return extensionOf(storageKey);
}

function encodeRfc5987(value: string): string {
  try {
    return encodeURIComponent(value).replace(
      /['()*]/g,
      (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
    );
  } catch {
    return 'file';
  }
}

/** `inline` for previewable types, otherwise `attachment`; safe for any name. */
export function contentDisposition(fileName: string, inline: boolean): string {
  const fallback =
    fileName.replace(/[^\x20-\x7e]|["\\%;]/g, '_').trim() || 'file';
  return `${inline ? 'inline' : 'attachment'}; filename="${fallback}"; filename*=UTF-8''${encodeRfc5987(fileName)}`;
}

/** Headers added to every file download, besides type, length and disposition. */
export const DOWNLOAD_SAFETY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'private, no-store',
  'Content-Security-Policy': "default-src 'none'; sandbox",
};
