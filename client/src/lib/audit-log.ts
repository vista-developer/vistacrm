import type { AuditEntity, AuditKind, AuditLogItem, AuditValue } from "@/types";

/** Typed as a full Record so a new entity fails typecheck until it is labelled. */
export const AUDIT_ENTITY_LABEL: Record<AuditEntity, string> = {
  LEAD: "Lead",
  ACCOUNT: "Company",
  CONTACT: "Contact",
  DEAL: "Deal",
  QUOTATION: "Quotation",
  PROFORMA: "Proforma",
  ENGAGEMENT: "Client setup",
  PAYMENT: "Payment",
  TAX_INVOICE: "Tax invoice",
  CLIENT_SERVICE: "Client service",
  SERVICE_CYCLE: "Service work",
  FOLLOW_UP: "Follow-up",
  USER: "User",
  TEAM: "Team",
  ROLE: "Role",
  LEAD_SOURCE: "Lead source",
  TAG: "Tag",
  PIPELINE_STAGE: "Deal stage",
  SETTING: "Setting",
  REMINDER_RULE: "Reminder rule",
  SERVICE: "Service",
  SERVICE_PACKAGE: "Package",
  QUOTATION_TEMPLATE: "Quotation template",
  BRAND_IMAGE: "Brand image",
  DATA_EXPORT: "Export",
  IMPORT_JOB: "Import",
  META_CONNECTION: "Meta connection",
  META_PAGE: "Meta Page",
  META_FORM: "Meta form",
  META_LEAD_EVENT: "Meta lead",
};

export const AUDIT_ENTITIES = Object.keys(AUDIT_ENTITY_LABEL) as AuditEntity[];

export const AUDIT_KIND_LABEL: Record<AuditKind, string> = {
  CREATED: "Added",
  CHANGED: "Changed",
  REMOVED: "Removed",
  RESTORED: "Restored",
  REASSIGNED: "Reassigned",
  SENT: "Sent",
  OPENED: "Opened a file",
  MONEY: "Money",
  EXPORTED: "Exported",
  IMPORTED: "Imported",
  ACCESS: "Access",
};

export const AUDIT_KINDS = Object.keys(AUDIT_KIND_LABEL) as AuditKind[];

export const AUDIT_ENTITY_CHOICES = AUDIT_ENTITIES.map((value) => ({
  value,
  label: AUDIT_ENTITY_LABEL[value],
}));
export const AUDIT_KIND_CHOICES = AUDIT_KINDS.map((value) => ({
  value,
  label: AUDIT_KIND_LABEL[value],
}));

export const isAuditEntity = (v: string): v is AuditEntity => v in AUDIT_ENTITY_LABEL;
export const isAuditKind = (v: string): v is AuditKind => v in AUDIT_KIND_LABEL;

/** The literal value the server accepts for "no actor". */
export const SYSTEM_ACTOR = "system";

const VERB_LABEL: Record<string, string> = {
  created: "added",
  updated: "changed",
  deleted: "deleted",
  archived: "archived",
  unarchived: "restored",
  reassigned: "reassigned",
  assigned: "assigned",
  converted: "converted",
  sent: "sent",
  accepted: "accepted",
  rejected: "rejected",
  expired: "expired",
  superseded: "replaced",
  cancelled: "cancelled",
  completed: "completed",
  reopened: "reopened",
  recorded: "recorded",
  attached: "attached",
  voided: "voided",
  opened: "opened",
  paused: "paused",
  resumed: "resumed",
  ended: "ended",
  activated: "activated",
  merged: "merged",
  removed: "removed",
  deactivated: "switched off",
  reactivated: "switched on",
  uploaded: "uploaded",
  started: "started",
  finished: "finished",
  downloaded: "downloaded",
};

/** Exact wording where the verb alone would read badly. */
const ACTION_LABEL: Record<string, string> = {
  "lead.conversion_undone": "Lead conversion undone",
  "lead.follow_ups_started": "Follow-ups started on a lead",
  "lead.follow_ups_stopped": "Follow-ups stopped on a lead",
  "quotation.link_created": "Quotation link created",
  "quotation.link_replaced": "Quotation link replaced",
  "quotation.link_turned_off": "Quotation link turned off",
  "quotation.signed_copy_added": "Signed quotation copy added",
  "quotation.payment_switched": "Quotation payment link switched",
  "quotation.payment_received": "Payment received on a quotation",
  "proforma.link_created": "Proforma link created",
  "proforma.link_replaced": "Proforma link replaced",
  "proforma.link_turned_off": "Proforma link turned off",
  "proforma.payment_switched": "Proforma payment link switched",
  "proforma.payment_received": "Payment received on a proforma",
  "proforma.paid_by_hand": "Proforma marked as paid",
  "proforma.paid_mark_cleared": "Proforma paid mark cleared",
  "payment.proof_opened": "Payment proof opened",
  "servicecycle.status_changed": "Service work moved",
  "servicecycle.due_changed": "Service work due date changed",
  "servicecycle.documents_requested": "Documents asked for",
  "servicecycle.documents_stopped": "Document reminders stopped",
  "quotationtemplate.made_default": "Quotation template made the default",
  "dataexport.downloaded": "Export downloaded",
  "importjob.started": "Import started",
  "importjob.finished": "Import finished",
  "importjob.cancelled": "Import stopped",
  "setting.updated": "Setting changed",
  "user.avatar_changed": "Picture changed",
  "user.avatar_removed": "Picture removed",
  "user.password_set": "Password set by an admin",
  "user.password_reset_link_sent": "Password reset link sent",
};

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Plain words for one action, such as "Lead changed" or "Payment recorded". */
export function auditActionLabel(action: string, entity: AuditEntity): string {
  const exact = ACTION_LABEL[action];
  if (exact) return exact;
  const [, rest = ""] = action.split(".");
  const noun = AUDIT_ENTITY_LABEL[entity];
  const fileMatch = /^file_(added|renamed|deleted|opened)$/.exec(rest);
  if (fileMatch) return `File ${fileMatch[1]} on ${noun.toLowerCase()}`;
  const activityMatch = /^(activity|note)_(edited|deleted)$/.exec(rest);
  if (activityMatch) {
    return `${sentence(activityMatch[1])} ${activityMatch[2]} on ${noun.toLowerCase()}`;
  }
  const verb = VERB_LABEL[rest] ?? rest.replace(/_/g, " ");
  return `${noun} ${verb}`.trim();
}

export const AUDIT_FIELD_LABEL: Record<string, string> = {
  ownerId: "Assigned to",
  assigneeId: "Assigned to",
  assigneeIds: "Assigned to",
  managerId: "Manager",
  reportingManagerId: "Reporting manager",
  previousOwnerId: "Previously assigned to",
  newOwnerId: "Now assigned to",
  fromOwnerId: "Moved from",
  toOwnerId: "Moved to",
  accountId: "Company",
  contactId: "Contact",
  dealId: "Deal",
  leadId: "Lead",
  quotationId: "Quotation",
  proformaId: "Proforma",
  sourceId: "Source",
  stageId: "Deal stage",
  name: "Name",
  emailSignature: "Email signature",
  avatarId: "Picture",
  sha256: "Picture checksum",
  byteSize: "Size in bytes",
  contentType: "Picture type",
  title: "Title",
  email: "Email",
  phone: "Phone",
  status: "Status",
  amount: "Amount",
  netAmount: "Net amount",
  vatAmount: "VAT amount",
  vatRate: "VAT rate",
  vatMode: "VAT",
  currency: "Currency",
  dueDate: "Due date",
  paidOn: "Paid on",
  startDate: "Start date",
  endDate: "End date",
  billingInterval: "Billing interval",
  isActive: "Active",
  archivedAt: "Archived on",
  importJobId: "Import",
  via: "Done through",
};

/** "ownerId" becomes "Assigned to"; unknown keys become words from their camelCase. */
export function auditFieldLabel(field: string): string {
  const known = AUDIT_FIELD_LABEL[field];
  if (known) return known;
  const words = field
    .replace(/Ids?$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_.]/g, " ")
    .trim()
    .toLowerCase();
  return sentence(words || field);
}

const RECORD_PATH: Partial<Record<AuditEntity, string>> = {
  LEAD: "/leads",
  ACCOUNT: "/companies",
  CONTACT: "/contacts",
  DEAL: "/deals",
  QUOTATION: "/quotations",
  PROFORMA: "/proformas",
};

/** The detail page of a record, where one exists. The page applies the reader's scope. */
export function auditRecordHref(entity: AuditEntity, id: string): string | null {
  const base = RECORD_PATH[entity];
  return base ? `${base}/${id}` : null;
}

const ID_FIELD_ENTITY: Record<string, AuditEntity> = {
  leadId: "LEAD",
  accountId: "ACCOUNT",
  contactId: "CONTACT",
  dealId: "DEAL",
  quotationId: "QUOTATION",
  proformaId: "PROFORMA",
};

/** Ids of the six linkable kinds in a payload field, such as `accountId`. */
export function auditFieldHref(field: string, value: AuditValue): string | null {
  const entity = ID_FIELD_ENTITY[field];
  return entity && typeof value === "string" ? auditRecordHref(entity, value) : null;
}

/** Fields that hold user ids, resolved to staff names through `people`. */
export const AUDIT_USER_FIELDS = new Set([
  "memberIds",
  "authorId",
  "createdById",
  "uploadedById",
  "ownerId",
  "assigneeId",
  "assigneeIds",
  "managerId",
  "reportingManagerId",
  "previousOwnerId",
  "newOwnerId",
  "fromOwnerId",
  "toOwnerId",
]);

export function auditChangeSummary(item: AuditLogItem): string {
  const n = item.changes.length;
  return n === 0 ? "" : `${n} ${n === 1 ? "field" : "fields"}`;
}


/** True when the field holds user ids: the fixed list, plus `added` / `removed` on a team. */
export function isAuditUserField(field: string, entity: AuditEntity): boolean {
  return (
    AUDIT_USER_FIELDS.has(field) ||
    (entity === "TEAM" && (field === "added" || field === "removed"))
  );
}
