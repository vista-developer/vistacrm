import type { Readable } from 'node:stream';
import type { AttachmentEntity } from './attachment-homes';
import type { UserRef } from '../users/users.types';

export type { Paginated } from '../common/types/paginated';
export type { FileKind } from '../common/file-kind';

/** One file as the reader sees it. Never carries the storage key. */
export type RecordFile = {
  id: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  uploadedBy: UserRef;
  createdAt: string;
  /** PDF, JPG, PNG, WebP. */
  previewable: boolean;
  /** Where it was added. Always a record the reader may open. */
  home: { entity: AttachmentEntity; id: string; name: string };
  actions: { rename: boolean; delete: boolean };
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
