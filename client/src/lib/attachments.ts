import {
  Csv01Icon,
  Doc01Icon,
  File02Icon,
  Image01Icon,
  Pdf01Icon,
  Xls01Icon,
} from "@hugeicons/core-free-icons";
import {
  ATTACHMENTS_PER_RECORD_MAX,
  ATTACHMENT_MAX_BYTES,
} from "@/lib/constants";

type HugeIcon = typeof File02Icon;

export const ALLOWED_EXTENSIONS = [
  "pdf",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "csv",
] as const;

/** Value for the file input's `accept`. The server still checks the content. */
export const ACCEPT_ATTRIBUTE = ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(",");

export const FILE_TYPE_MESSAGE =
  "Use a PDF, JPG, PNG, WebP, Word, Excel or CSV file";
export const FILE_SIZE_MESSAGE = "Files can be up to 10 MB";
export const FILE_EMPTY_MESSAGE = "This file is empty";
export const FILE_LIMIT_MESSAGE = `A lead can have up to ${ATTACHMENTS_PER_RECORD_MAX} files`;

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

/** The first problem with a file before it is sent, or null. Size, emptiness and type only. */
export function checkFile(file: File): string | null {
  if (file.size === 0) return FILE_EMPTY_MESSAGE;
  if (file.size > ATTACHMENT_MAX_BYTES) return FILE_SIZE_MESSAGE;
  const ext = fileExtension(file.name);
  if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(ext))
    return FILE_TYPE_MESSAGE;
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Icon and colour class per file kind. The colour is decoration; the name carries the meaning. */
export function fileKind(fileName: string, contentType: string): {
  icon: HugeIcon;
  className: string;
  label: string;
} {
  const ext = fileExtension(fileName);
  if (contentType === "application/pdf" || ext === "pdf")
    return { icon: Pdf01Icon, className: "text-nav-rose", label: "PDF" };
  if (contentType.startsWith("image/"))
    return { icon: Image01Icon, className: "text-nav-violet", label: "Image" };
  if (ext === "doc" || ext === "docx")
    return { icon: Doc01Icon, className: "text-nav-blue", label: "Word" };
  if (ext === "xls" || ext === "xlsx")
    return { icon: Xls01Icon, className: "text-nav-green", label: "Excel" };
  if (ext === "csv")
    return { icon: Csv01Icon, className: "text-nav-green", label: "CSV" };
  return { icon: File02Icon, className: "text-muted-foreground", label: "File" };
}
