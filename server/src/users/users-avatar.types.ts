import type { Readable } from 'node:stream';

/** The part of a multer file a picture upload reads. */
export type UploadedAvatarFile = {
  buffer: Buffer;
  originalname: string;
  size: number;
};

/**
 * A re-encoded picture whose content is stored and whose clean-up row exists,
 * before its row is inserted (plan 28d, 5.3).
 */
export type PreparedAvatar = {
  userId: string;
  storageKey: string;
  contentType: 'image/webp' | 'image/png';
  byteSize: number;
  width: number;
  height: number;
  sha256: string;
};

/** What the image route streams. */
export type AvatarDownload = {
  stream: Readable;
  contentType: string;
  size: number;
};
