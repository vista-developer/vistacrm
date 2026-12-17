/**
 * The kind of a stored file, the only thing about it that may enter an audit
 * row (plan 16, 5.7): never the name. Pure.
 */
export const FILE_KINDS = ['PDF', 'IMAGE', 'WORD', 'EXCEL', 'CSV'] as const;
export type FileKind = (typeof FILE_KINDS)[number];

/** From the content type this server chose when the file was saved. */
export function fileKindOf(contentType: string): FileKind | null {
  switch (contentType) {
    case 'application/pdf':
      return 'PDF';
    case 'image/jpeg':
    case 'image/png':
    case 'image/webp':
      return 'IMAGE';
    case 'application/msword':
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return 'WORD';
    case 'application/vnd.ms-excel':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return 'EXCEL';
    case 'text/csv':
      return 'CSV';
    default:
      return null;
  }
}

/**
 * From the extension of a name. For history rows written before file names
 * were kept out of them: the name is read here and never sent on.
 */
export function fileKindOfName(name: string): FileKind | null {
  const base = name.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  const ext = dot < 0 ? '' : base.slice(dot + 1).toLowerCase();
  switch (ext) {
    case 'pdf':
      return 'PDF';
    case 'jpg':
    case 'jpeg':
    case 'png':
    case 'webp':
      return 'IMAGE';
    case 'doc':
    case 'docx':
      return 'WORD';
    case 'xls':
    case 'xlsx':
      return 'EXCEL';
    case 'csv':
      return 'CSV';
    default:
      return null;
  }
}

/** Narrows a stored value to a kind; anything else is null. */
export function asFileKind(value: unknown): FileKind | null {
  return FILE_KINDS.find((kind) => kind === value) ?? null;
}
