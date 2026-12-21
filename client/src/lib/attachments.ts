import {
  Csv01Icon,
  Doc01Icon,
  File02Icon,
  Image01Icon,
  Pdf01Icon,
  Xls01Icon,
} from "@hugeicons/core-free-icons";
import { ATTACHMENT_MAX_BYTES, SIGNED_COPY_MAX_BYTES } from "@/lib/constants";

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

/**
 * Value for the file input's `accept`. Types and extensions together, because phones offer the
 * photo library only for types. The server still checks the content.
 */
export const ACCEPT_ATTRIBUTE = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  ...ALLOWED_EXTENSIONS.map((e) => `.${e}`),
].join(",");

export const FILE_TYPE_MESSAGE =
  "Use a PDF, JPG, PNG, WebP, Word, Excel or CSV file";
export const FILE_SIZE_MESSAGE = "Files can be up to 10 MB";
export const FILE_EMPTY_MESSAGE = "This file is empty";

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

/** "Photo 2026-12-17 14.05.jpg", so a photo taken in the app can be told apart. */
export function photoFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `Photo ${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}.${p(now.getMinutes())}.jpg`;
}

/** The part of a stored name before its extension, and the extension (without the dot). */
export function splitFileName(name: string): { base: string; ext: string } {
  const dot = name.lastIndexOf(".");
  return dot <= 0
    ? { base: name, ext: "" }
    : { base: name.slice(0, dot), ext: name.slice(dot + 1) };
}

export const SIGNED_COPY_ACCEPT =
  "application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png";
export const SIGNED_COPY_TYPE_MESSAGE = "Use a PDF, JPG or PNG file";

/** The first problem with a signed copy before it is sent, or null. PDF, JPG and PNG up to 10 MB. */
export function checkSignedCopy(file: File): string | null {
  if (file.size === 0) return FILE_EMPTY_MESSAGE;
  if (file.size > SIGNED_COPY_MAX_BYTES) return FILE_SIZE_MESSAGE;
  if (!["pdf", "jpg", "jpeg", "png"].includes(fileExtension(file.name)))
    return SIGNED_COPY_TYPE_MESSAGE;
  return null;
}
