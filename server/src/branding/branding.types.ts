import type { BrandImageKind } from '../generated/prisma/client';

/** Mirrored in client/src/types/index.ts (plan 19a, 4.3). */
export type BrandImageRef = {
  id: string;
  kind: BrandImageKind;
  name: string;
  contentType: 'image/png' | 'image/jpeg';
  byteSize: number;
  width: number;
  height: number;
  createdAt: string;
};

export type BrandImageItem = BrandImageRef & {
  usage: { templates: number; quotations: number; proformas: number };
  /** Usage is zero. */
  canDelete: boolean;
};

/** The part of a multer file an image upload reads. */
export type UploadedImageFile = {
  buffer: Buffer;
  originalname: string;
  size: number;
};

/** What the content route streams. */
export type BrandImageDownload = {
  stream: import('node:stream').Readable;
  contentType: string;
  size: number;
};

/** An image whose content is stored and whose clean-up row exists, before its row is inserted. */
export type PreparedImage = {
  kind: BrandImageKind;
  storageKey: string;
  contentType: 'image/png' | 'image/jpeg';
  byteSize: number;
  width: number;
  height: number;
  sha256: string;
  name: string;
};
