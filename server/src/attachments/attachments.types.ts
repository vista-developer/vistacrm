import type { Readable } from 'node:stream';
import type { UserRef } from '../users/users.types';

export type { Paginated } from '../common/types/paginated';

export type LeadAttachment = {
  id: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  uploadedBy: UserRef;
  createdAt: string;
  /** PDF, JPG, PNG, WebP. */
  previewable: boolean;
  actions: { delete: boolean };
};

/** What a download needs: the controller turns it into a streamed response. */
export type FileDownload = {
  stream: Readable;
  contentType: string;
  size: number;
  disposition: string;
};

/** The part of a multer file this module reads. Multer's own types are not installed. */
export type UploadedFileData = {
  buffer: Buffer;
  originalname: string;
  size: number;
};
