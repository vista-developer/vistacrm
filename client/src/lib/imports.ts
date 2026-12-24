import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Loading03Icon,
  StopCircleIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import type {
  ImportEntity,
  ImportFailure,
  ImportFileFormat,
  ImportStatus,
  ImportTarget,
  PermissionModule,
} from "@/types";

/** Mirrors server/src/common/constants.ts (feature 27, part C). */
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 5_000;
export const IMPORT_ERRORS_MAX = 200;
/** How often a running import is asked for, and how long it is followed on one open page. */
export const IMPORT_POLL_MS = 2_000;
export const IMPORT_POLL_LIMIT_MS = 30 * 60_000;

export const IMPORT_ACCEPT =
  ".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type EntityInfo = {
  entity: ImportEntity;
  target: ImportTarget;
  module: PermissionModule;
  /** "Leads". */
  label: string;
  /** "lead", for "Add them anyway" and counts. */
  tag: "Lead" | "Account" | "Contact";
  /** "Leads are added as New." */
  note: string;
};

export const IMPORT_ENTITIES: Record<ImportTarget, EntityInfo> = {
  leads: {
    entity: "LEADS",
    target: "leads",
    module: "LEADS",
    label: "Leads",
    tag: "Lead",
    note: "Leads are added as New.",
  },
  accounts: {
    entity: "ACCOUNTS",
    target: "accounts",
    module: "ACCOUNTS",
    label: "Companies",
    tag: "Account",
    note: "Companies are added as Prospects.",
  },
  contacts: {
    entity: "CONTACTS",
    target: "contacts",
    module: "CONTACTS",
    label: "Contacts",
    tag: "Contact",
    note: "Contacts are added to the company named in the file.",
  },
};

export const IMPORT_ENTITY_CHOICES = (
  Object.values(IMPORT_ENTITIES) as EntityInfo[]
).map((e) => ({ value: e.entity, label: e.label }));

export function entityInfo(entity: ImportEntity): EntityInfo {
  return IMPORT_ENTITIES[
    entity === "LEADS" ? "leads" : entity === "ACCOUNTS" ? "accounts" : "contacts"
  ];
}

export const IMPORT_STATUS_CHOICES: { value: ImportStatus; label: string }[] = [
  { value: "PREVIEWED", label: "Checked" },
  { value: "QUEUED", label: "Waiting" },
  { value: "RUNNING", label: "Running" },
  { value: "COMPLETED", label: "Done" },
  { value: "CANCELLED", label: "Stopped" },
  { value: "EXPIRED", label: "Expired" },
  { value: "FAILED", label: "Failed" },
];

type StatusInfo = {
  label: string;
  variant: "default" | "secondary" | "outline" | "destructive";
  icon: typeof Tick02Icon;
  spin?: boolean;
  /** Muted outline for "Stopped" and "Expired". */
  muted?: boolean;
};

export const IMPORT_STATUS: Record<ImportStatus, StatusInfo> = {
  PREVIEWED: { label: "Checked", variant: "outline", icon: Tick02Icon },
  QUEUED: { label: "Waiting", variant: "secondary", icon: Clock01Icon },
  RUNNING: {
    label: "Running",
    variant: "secondary",
    icon: Loading03Icon,
    spin: true,
  },
  COMPLETED: { label: "Done", variant: "default", icon: CheckmarkCircle02Icon },
  CANCELLED: {
    label: "Stopped",
    variant: "outline",
    icon: StopCircleIcon,
    muted: true,
  },
  EXPIRED: { label: "Expired", variant: "outline", icon: Clock01Icon, muted: true },
  FAILED: { label: "Failed", variant: "destructive", icon: Alert02Icon },
};

export function isActiveImport(status: ImportStatus): boolean {
  return status === "QUEUED" || status === "RUNNING";
}

export function isFinishedImport(status: ImportStatus): boolean {
  return (
    status === "COMPLETED" ||
    status === "FAILED" ||
    status === "CANCELLED" ||
    status === "EXPIRED"
  );
}

export const IMPORT_FAILURE_TEXT: Record<ImportFailure, string> = {
  IMPORTER_INACTIVE: "Your account was switched off, so the import stopped.",
  PERMISSION_LOST:
    "You no longer have the right to import, so the import stopped.",
  FILE_MISSING: "The file was lost, so the import stopped.",
  UNEXPECTED: "Something went wrong, so the import stopped.",
};

export const FORMAT_LABEL: Record<ImportFileFormat, string> = {
  CSV: "CSV",
  XLSX: "Excel",
};

/** The file's type from its name, or null when it is not one we read. */
export function importFileType(name: string): "csv" | "xlsx" | null {
  const lower = name.toLowerCase();
  if (lower.endsWith(".csv")) return "csv";
  if (lower.endsWith(".xlsx")) return "xlsx";
  return null;
}

/** A plain message when the file cannot be sent, or null when it can. */
export function importFileProblem(file: File): string | null {
  if (importFileType(file.name) === null) {
    return "Choose a CSV or Excel (.xlsx) file.";
  }
  if (file.size === 0) return "This file is empty.";
  if (file.size > IMPORT_MAX_BYTES) {
    return "This file is larger than 5 MB. Split it and import the parts one at a time.";
  }
  return null;
}

export function fileSizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** What the "Import" button's file name field falls back to. */
export function templateFallbackName(
  target: ImportTarget,
  format: "csv" | "xlsx",
): string {
  return `${target}-import-template.${format}`;
}
