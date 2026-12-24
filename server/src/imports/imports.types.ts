import type {
  ImportEntity,
  ImportFailure,
  ImportFileFormat,
  ImportStatus,
} from '../generated/prisma/client';

export type ImportRowError = {
  /** 1-based data row; the heading is row 0. */
  row: number;
  /** The heading as in the file. */
  column: string | null;
  kind: 'ERROR' | 'DUPLICATE';
  /** Plain words; never a cell value. */
  message: string;
};

export type ImportJobListItem = {
  id: string;
  entity: ImportEntity;
  format: ImportFileFormat;
  status: ImportStatus;
  fileName: string;
  createdBy: { id: string; name: string; active: boolean };
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  totalRows: number;
  insertedCount: number;
  skippedCount: number;
  failedCount: number;
};

export type ImportJobView = ImportJobListItem & {
  readyRows: number;
  duplicateRows: number;
  errorRows: number;
  processedRows: number;
  columns: { header: string; field: string | null; label: string | null }[];
  options: {
    defaultSource: { id: string; name: string } | null;
    owner: { id: string; name: string } | null;
    duplicates: 'SKIP' | 'IMPORT';
  };
  errors: ImportRowError[];
  errorsTruncated: boolean;
  failure: ImportFailure | null;
  expiresAt: string;
  actions: { start: boolean; cancel: boolean };
};

/** What is stored in `ImportJob.columns`. */
export type StoredColumn = { header: string; field: string | null };

/** What is stored in `ImportJob.options`. */
export type StoredOptions = {
  defaultSourceId?: string;
  ownerId?: string;
  duplicates: 'SKIP' | 'IMPORT';
};
