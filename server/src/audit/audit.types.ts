import type { ActivityType, Prisma } from '../generated/prisma/client';
import { AuditEntity } from '../generated/prisma/client';
import type { FileKind } from '../common/file-kind';
import type { UndoKind } from '../common/undo';
import type { PersonRef } from '../users/users.types';

/** Who caused a reassignment. */
export type Via = 'DIRECT' | 'COMPANY' | 'HANDOVER';

/** A value that may enter an audit payload: plain data only. */
export type AuditCatalogItem = {
  kind: 'SERVICE' | 'PACKAGE';
  id: string;
  name: string;
};
/** The logo as an audit row shows it: never the storage key or the file name. */
export type AuditLogoValue = {
  imageId?: string;
  contentType: string;
  byteSize: number;
  width: number;
  height: number;
};
export type FieldValue =
  string | boolean | string[] | AuditCatalogItem | AuditLogoValue | null;
export type FieldMap = Record<string, FieldValue>;

/** Role matrix entry as stored in a payload (flags and scope only). */
export type PermissionSnapshot = {
  module: string;
  scope: string;
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
  import: boolean;
  export: boolean;
  assign: boolean;
  send: boolean;
  configure: boolean;
};

export type RoleChange = {
  name?: string;
  description?: string | null;
  permissions?: PermissionSnapshot[];
};

/** Deal stage payload. Its own type: `FieldValue` has no number (plan 12). */
export type StageValues = { name: string; probability: number };

/**
 * A reminder rule as stored in a payload (plan 17, 5.8): codes and numbers
 * only. `FieldValue` has no number, so it has its own type.
 */
export type ReminderRuleValues = {
  subject: string;
  timing: string;
  offsetDays: number | null;
  sendTime: string | null;
  minutesBefore: number | null;
  /** DAYS_AT_TIME: the days, sorted (plan 23). Empty otherwise. */
  offsetDaysList: number[];
  channels: string[];
  recipientRoles: string[];
  grouped: boolean;
  isActive: boolean;
  /** Service subjects: catalog service ids (plan 25). Ids only. */
  serviceIds?: string[];
};

/** A catalog price as stored in a payload (plan 18, 5.7). */
export type CatalogPriceValues = {
  interval: string;
  currency: string;
  amount: string;
  vatMode: string;
};

/** One line of a package as stored in a payload. */
export type PackageLineValues = {
  serviceId: string;
  included: boolean;
  note: string | null;
};

/** A service as stored in a payload. Catalog text holds no personal data. */
export type ServiceValues = {
  name: string;
  code: string | null;
  description: string | null;
  defaultFrequency: string;
  /** Plan 24: the default due rule, months and days after the period ends. */
  dueMonthsAfter: number;
  dueDaysAfter: number;
  prices: CatalogPriceValues[];
};

/** A package as stored in a payload. */
export type ServicePackageValues = {
  name: string;
  tagline: string | null;
  prices: CatalogPriceValues[];
  lines: PackageLineValues[];
};

/** One quotation line in a payload (plan 19, 5.10): catalog id and figures as typed. */
export type QuotationLineValues = {
  kind: string;
  catalogId: string | null;
  name: string;
  quantity: string;
  unitPrice: string;
  vatMode: string;
  discount: string;
};

/** A quotation version in a payload. No contact names, emails or deal titles. */
export type QuotationValues = {
  number: string;
  version: number;
  currency: string;
  billingInterval: string;
  validUntil: string;
  attentionName: string | null;
  terms: string | null;
  lines: QuotationLineValues[];
  total: string;
  revisedFromId: string | null;
  /** Plan 19a: the template, the per-quotation fields and which texts were edited. */
  templateId: string | null;
  serviceTitle: string | null;
  contractPeriod: string | null;
  changedSections: string[];
};

/** A proforma invoice in a payload (plan 20, 5.12). No contact names, emails or deal titles. */
export type ProformaValues = {
  number: string;
  purpose: string;
  periodStart: string | null;
  periodEnd: string | null;
  dueOn: string;
  currency: string;
  total: string;
  lines: QuotationLineValues[];
};

/** An engagement in a payload (plan 21, 5.12): ids, codes and figures only. */
export type EngagementValues = {
  dealId: string;
  quotationId: string;
  billingInterval: string;
  startDate: string;
  endDate: string | null;
  currency: string;
  amount: string;
  serviceIds: string[];
  billingContactIds: string[];
  /** The first-payment proforma joined to the first period, or null. */
  proformaId: string | null;
};

/** A payment in a payload (plan 22, 5.17). */
export type PaymentValues = {
  billingCycleId: string | null;
  dealId: string;
  source: string;
  amount: string;
  currency: string;
  paidOn: string;
  method: string;
  reference: string | null;
  proformaId: string | null;
  onlinePaymentId: string | null;
  testMode: boolean;
};

/** A tax invoice in a payload: the number and figures, never the file. */
export type TaxInvoiceValues = {
  billingCycleId: string;
  invoiceNumber: string;
  issueDate: string;
  currency: string;
  subtotal: string;
  vatAmount: string;
  total: string;
};

/** What a change of a setup can touch. */
export type EngagementChangeValues = {
  startDate: string;
  endDate: string | null;
  serviceIds: string[];
  /** "serviceId:FREQUENCY" per service. */
  serviceFrequencies: string[];
  billingContactIds: string[];
  /** "serviceId:userId" per assigned service. */
  assigneeIds: string[];
};

/** A client service as it is added (plan 24, 5.14): ids, codes and numbers only. */
export type ClientServiceValues = {
  accountId: string;
  engagementId: string;
  serviceId: string;
  frequency: string;
  startDate: string;
  assigneeId: string;
  dueMonthsAfter: number | null;
  dueDaysAfter: number | null;
};

/** What a change of a client service can touch. */
export type ClientServiceChangeValues = {
  frequency: string;
  applyFrom: string;
  dueMonthsAfter: number | null;
  dueDaysAfter: number | null;
};

/** A quotation template in a payload: settings and structure, never the text itself (plan 19a, 5.14). */
export type QuotationTemplateValues = {
  name: string;
  description: string | null;
  numberPrefix: string | null;
  primaryColor: string;
  accentColor: string;
  pricingStyle: string;
  /** "KIND:on|off:title" per section. */
  sections: string[];
  /** "slot:imageId" per set image. */
  images: string[];
  duplicatedFromId: string | null;
  /** Section kinds whose text changed, instead of the text. */
  changedSections: string[];
};

/** An uploaded image: never the key or the file name. */
export type BrandImageValues = {
  kind: string;
  contentType: string;
  byteSize: number;
  width: number;
  height: number;
};

/** A profile picture as an audit row shows it (plan 28d, 5.7). */
export type UserAvatarValues = {
  avatarId: string;
  sha256: string;
  byteSize?: number;
  contentType?: string;
};

/** Ids and the type only: an activity's text and subject never enter an audit row. */
export type ActivityAuditPayload = {
  activityId: string;
  authorId: string;
  type: ActivityType;
};

/** Who caused a follow-up to change person: the route, a record move or a handover. */
export type FollowUpVia = 'DIRECT' | 'HANDOVER' | 'RECORD';

/** Why a lead's follow-up plan started or stopped. */
export type PlanStartReason = 'STATUS' | 'MANUAL';
export type PlanStopReason =
  'STATUS' | 'BACK_TO_NEW' | 'ARCHIVED' | 'CONVERTED' | 'MANUAL';

/** Records that have files, as the prefix of their audit actions. */
export type FileRecordPrefix =
  'lead' | 'account' | 'contact' | 'deal' | 'servicecycle';

/** The kind of a file, never its name or its storage key (plan 16, 5.7). */
export type FileAuditPayload = {
  attachmentId: string;
  kind: FileKind | null;
};

/** Files on every record, 5 x 4 actions. A deleted row also names who uploaded it. */
export type FileAuditPayloads = {
  [P in FileRecordPrefix as `${P}.file_added`]: { after: FileAuditPayload };
} & {
  [P in FileRecordPrefix as `${P}.file_renamed`]: { after: FileAuditPayload };
} & {
  [P in FileRecordPrefix as `${P}.file_opened`]: { after: FileAuditPayload };
} & {
  [P in FileRecordPrefix as `${P}.file_deleted`]: {
    before: FileAuditPayload & { uploadedById: string };
  };
};

/** Every action the log accepts, with the payload each one may carry. */
export type AuditPayloads = FileAuditPayloads & {
  'account.created': { after: { ownerId: string; importJobId?: string } };
  'account.updated': { before: FieldMap; after: FieldMap };
  'account.archived': { before?: FieldMap; after?: FieldMap };
  'account.unarchived': { before?: FieldMap; after?: FieldMap };
  'account.reassigned': {
    before: { ownerId: string };
    after: { ownerId: string; via: Via };
  };
  'contact.created': { after: { ownerId: string; importJobId?: string } };
  'contact.updated': { before: FieldMap; after: FieldMap };
  'contact.archived': { before?: FieldMap; after?: FieldMap };
  'contact.unarchived': { before?: FieldMap; after?: FieldMap };
  'contact.reassigned': {
    before: { ownerId: string };
    after: { ownerId: string; via: Via };
  };
  'lead.created': {
    after: {
      ownerId: string;
      importJobId?: string;
      /** Plan 28: an automatic lead from Meta; our row ids, never Meta's. */
      via?: 'META';
      metaFormId?: string;
      metaEventId?: string;
      assignPending?: boolean;
    };
  };
  'lead.assignment_kept': { after: { ownerId: string } };
  'lead.updated': { before: FieldMap; after: FieldMap };
  'lead.archived': Record<never, never>;
  'lead.converted': {
    after: { accountId: string; contactId: string; dealId?: string };
  };
  'lead.unarchived': Record<never, never>;
  'lead.reassigned': {
    before: { ownerId: string };
    after: { ownerId: string; via: Via };
  };
  'deal.created': { after: { ownerId: string } };
  'deal.updated': { before: FieldMap; after: FieldMap };
  'deal.archived': Record<never, never>;
  'deal.unarchived': Record<never, never>;
  'deal.reassigned': {
    before: { ownerId: string };
    after: { ownerId: string; via: Via };
  };
  'account.deleted': {
    before: { name: string; ownerId: string; leadId: string };
  };
  'contact.deleted': {
    before: { name: string; ownerId: string; leadId: string };
  };
  'deal.deleted': {
    before: {
      title: string;
      amount: string | null;
      currency: string;
      stage: string;
      ownerId: string;
      leadId: string;
    };
  };
  'lead.conversion_undone': {
    before: { accountId: string; contactId: string; dealId?: string };
    after: { deleted: UndoKind[] };
  };
  'setting.updated': { before: FieldMap; after: FieldMap };
  /** Follow-ups (plan 15, 5.8): ids and codes only, never a title. */
  'followup.updated': { before: FieldMap; after: FieldMap };
  'followup.reassigned': {
    before: { assigneeId: string };
    after: { assigneeId: string; via: FollowUpVia };
  };
  'followup.completed': { after: { outcome: string | null } };
  'followup.cancelled': Record<never, never>;
  'followup.reopened': Record<never, never>;
  'followup.deleted': {
    before: {
      type: string;
      assigneeId: string;
      createdById: string | null;
      status: string;
    };
  };
  'lead.follow_ups_started': {
    after: { planId: string; steps: number; reason: PlanStartReason };
  };
  'lead.follow_ups_stopped': {
    before: { planId: string; left: number };
    after: { reason: PlanStopReason };
  };
  /** Reminder rules (plan 17, 5.8). */
  'reminderrule.created': { after: ReminderRuleValues };
  'reminderrule.updated': {
    before: Partial<ReminderRuleValues>;
    after: Partial<ReminderRuleValues>;
  };
  'reminderrule.deleted': { before: ReminderRuleValues };
  /** Service catalog (plan 18, 5.7). */
  'service.created': { after: ServiceValues };
  'service.updated': {
    before: Partial<ServiceValues>;
    after: Partial<ServiceValues>;
  };
  'service.archived': Record<never, never>;
  'service.unarchived': Record<never, never>;
  'service.deleted': { before: ServiceValues };
  'servicepackage.created': { after: ServicePackageValues };
  'servicepackage.updated': {
    before: Partial<ServicePackageValues>;
    after: Partial<ServicePackageValues>;
  };
  'servicepackage.archived': Record<never, never>;
  'servicepackage.unarchived': Record<never, never>;
  'servicepackage.deleted': { before: ServicePackageValues };
  /** Quotations (plan 19, 5.10): ids, codes and figures only. */
  'quotation.created': {
    after: Pick<
      QuotationValues,
      | 'number'
      | 'version'
      | 'currency'
      | 'billingInterval'
      | 'validUntil'
      | 'total'
      | 'lines'
      | 'revisedFromId'
      | 'templateId'
    >;
  };
  'quotation.updated': {
    before: Partial<QuotationValues>;
    after: Partial<QuotationValues>;
  };
  'quotation.deleted': {
    before: Pick<QuotationValues, 'number' | 'version' | 'total'>;
  };
  'quotation.sent': {
    after: {
      byEmail: boolean;
      contactIds: string[];
      resend: boolean;
      total: string;
      vatRate: string;
    };
  };
  'quotation.accepted': {
    after: { note: string | null; via: 'STAFF' | 'ONLINE' };
  };
  'quotation.rejected': { after: { note: string | null } };
  'quotation.expired': Record<never, never>;
  'quotation.superseded': Record<never, never>;
  /** Plan 19b: the online link and the signed copy. No payload key may contain link, url or token. */
  'quotation.link_created': Record<never, never>;
  'quotation.link_replaced': Record<never, never>;
  'quotation.link_turned_off': Record<never, never>;
  'quotation.signed_copy_added': {
    after: { kind: 'PDF' | 'IMAGE'; replaced: boolean };
  };
  /** Plan 19b part B: the staff switch and the money received. No key may contain link, url or token. */
  'quotation.payment_switched': { after: { allowPayment: boolean } };
  'quotation.payment_received': {
    after: {
      amount: string;
      currency: string;
      receivedAmount: string;
      receivedCurrency: string;
      testMode: boolean;
      issue: 'AMOUNT_MISMATCH' | 'DUPLICATE' | 'DEAL_CLOSED' | null;
    };
  };
  /** Proforma invoices (plan 20, 5.12): ids, codes and figures only. */
  'proforma.created': { after: ProformaValues };
  'proforma.updated': {
    before: Partial<ProformaValues>;
    after: Partial<ProformaValues>;
  };
  'proforma.deleted': {
    before: Pick<ProformaValues, 'number' | 'purpose' | 'total'>;
  };
  'proforma.sent': {
    after: {
      byEmail: boolean;
      contactIds: string[];
      resend: boolean;
      total: string;
      vatRate: string;
      /** True when the system sent it after an online acceptance (null actor). */
      automatic?: boolean;
    };
  };
  /** Plan 20 part B: the online link and the money received. No payload key may contain link, url or token. */
  'proforma.link_created': Record<never, never>;
  'proforma.link_replaced': Record<never, never>;
  'proforma.link_turned_off': Record<never, never>;
  'proforma.payment_switched': { after: { allowPayment: boolean } };
  'proforma.payment_received': {
    after: {
      amount: string;
      currency: string;
      receivedAmount: string;
      receivedCurrency: string;
      testMode: boolean;
      issue: 'AMOUNT_MISMATCH' | 'DUPLICATE' | 'DEAL_CLOSED' | null;
    };
  };
  'proforma.cancelled': Record<never, never>;
  'proforma.paid_by_hand': {
    after: { paidOn: string; method: string; reference: string | null };
  };
  'proforma.paid_mark_cleared': {
    before: { paidOn: string; method: string; reference: string | null };
  };
  /** Engagements (plan 21, 5.12): ids, codes and figures only. */
  'engagement.created': { after: EngagementValues };
  'engagement.updated': {
    before: Partial<EngagementChangeValues>;
    after: Partial<EngagementChangeValues>;
  };
  'engagement.deleted': { before: EngagementValues };
  /** Payments, activation and tax invoices (plan 22, 5.17): ids, codes and figures only. */
  'payment.recorded': { after: PaymentValues };
  'payment.attached': { after: { billingCycleId: string } };
  'payment.voided': { after: { reason: string } };
  'payment.proof_opened': Record<never, never>;
  'engagement.activated': { after: { activatedAt: string; paymentId: string } };
  'taxinvoice.created': { after: TaxInvoiceValues };
  'taxinvoice.sent': { after: { contactIds: string[] } };
  'taxinvoice.opened': Record<never, never>;
  'taxinvoice.voided': { after: { reason: string } };
  /** Client services and their work (plan 24, 5.14): ids, codes, dates and counts. Never a note. */
  'clientservice.created': { after: ClientServiceValues };
  'clientservice.updated': {
    before: Partial<ClientServiceChangeValues>;
    after: Partial<ClientServiceChangeValues>;
  };
  'clientservice.assigned': {
    before: { assigneeId: string | null };
    after: { assigneeId: string; movedWork: number };
  };
  'clientservice.paused': Record<never, never>;
  'clientservice.resumed': { after: { continueFrom: string } };
  'clientservice.ended': { after: { endDate: string; removedWork: number } };
  'servicecycle.status_changed': {
    before: { status: string };
    after: {
      status: string;
      completedOn?: string | null;
      referenceNumber?: string | null;
      skipReason?: string | null;
      documentsRequestClosed?: boolean;
    };
  };
  'servicecycle.updated': {
    before: { referenceNumber?: string | null };
    after: { referenceNumber?: string | null; noteChanged?: boolean };
  };
  'servicecycle.assigned': {
    before: { assigneeId: string };
    after: { assigneeId: string };
  };
  'servicecycle.due_changed': {
    before: { dueDate: string };
    after: { dueDate: string; reason: string };
  };
  /** Document requests (plan 25, 5.17): ids, a date and counts. Never the message or a contact. */
  'servicecycle.documents_requested': {
    after: {
      requestId: string;
      sendBy: string | null;
      contacts: number;
      replaced: boolean;
    };
  };
  'servicecycle.documents_stopped': { after: { requestId: string } };
  /** Quotation templates and brand images (plan 19a, 5.14). */
  'quotationtemplate.created': {
    after: Omit<QuotationTemplateValues, 'changedSections'>;
  };
  'quotationtemplate.updated': {
    before: Partial<QuotationTemplateValues>;
    after: Partial<QuotationTemplateValues>;
  };
  'quotationtemplate.archived': Record<never, never>;
  'quotationtemplate.unarchived': Record<never, never>;
  'quotationtemplate.made_default': {
    before: { previousDefaultId: string | null };
  };
  'brandimage.uploaded': { after: BrandImageValues };
  'brandimage.deleted': { before: BrandImageValues };
  /** No longer written (plan 14); stored rows still show, as a note. */
  'lead.note_edited': { after: { noteId: string; authorId: string } };
  'lead.note_deleted': { before: { noteId: string; authorId: string } };
  'lead.activity_edited': { after: ActivityAuditPayload };
  'lead.activity_deleted': { before: ActivityAuditPayload };
  'account.activity_edited': { after: ActivityAuditPayload };
  'account.activity_deleted': { before: ActivityAuditPayload };
  'contact.activity_edited': { after: ActivityAuditPayload };
  'contact.activity_deleted': { before: ActivityAuditPayload };
  'deal.activity_edited': { after: ActivityAuditPayload };
  'deal.activity_deleted': { before: ActivityAuditPayload };
  'role.created': {
    after: { name: string; permissions: PermissionSnapshot[] };
  };
  'role.updated': { before: RoleChange; after: RoleChange };
  'role.deleted': {
    before: { name: string; code: string; permissions: PermissionSnapshot[] };
  };
  'role.made_default': {
    before: { roleId: string | null };
    after: { roleId: string };
  };
  'user.created': {
    after: {
      companyRoleId: string;
      teamId: string | null;
      reportingManagerId: string | null;
    };
  };
  'user.updated': { before: FieldMap; after: FieldMap };
  'user.assignment_changed': { before: FieldMap; after: FieldMap };
  /** Plan 28d: ids, hash, size and type only. Never image bytes, keys or file names. */
  'user.avatar_changed': {
    before?: UserAvatarValues;
    after: UserAvatarValues;
  };
  'user.avatar_removed': { before: UserAvatarValues };
  'user.deactivated': Record<never, never>;
  'user.reactivated': Record<never, never>;
  'user.password_reset_requested': Record<never, never>;
  'user.password_reset_completed': Record<never, never>;
  /** Plan 28e: no payload. Never the password, its hash, a token or a link. */
  'user.password_set': Record<never, never>;
  'user.password_reset_link_sent': Record<never, never>;
  'team.created': { after: { name: string; managerId: string } };
  'team.updated': { before: FieldMap; after: FieldMap };
  'team.members_changed': { after: { added: string[]; removed: string[] } };
  'team.deleted': {
    before: { name: string; managerId: string; memberIds: string[] };
  };
  'leadsource.created': { after: { name: string } };
  'leadsource.updated': { before: FieldMap; after: FieldMap };
  'leadsource.deleted': { before: { name: string } };
  'pipelinestage.created': { after: StageValues };
  'pipelinestage.updated': {
    before: Partial<StageValues>;
    after: Partial<StageValues>;
  };
  'pipelinestage.removed': { before: StageValues };
  'tag.created': { after: { name: string; color: string | null } };
  'tag.updated': { before: FieldMap; after: FieldMap };
  'tag.merged': {
    before: { name: string; color: string | null };
    after: {
      intoId: string;
      intoName: string;
      companies: number;
      contacts: number;
      leads: number;
      deals: number;
    };
  };
  'tag.deleted': {
    before: {
      name: string;
      color: string | null;
      companies: number;
      contacts: number;
      leads: number;
      deals: number;
    };
  };
  'dataexport.downloaded': { after: ExportAuditValues };
  'importjob.started': {
    after: {
      entity: string;
      totalRows: number;
      readyRows: number;
      duplicates: string;
    };
  };
  'importjob.finished': {
    after: {
      status: string;
      insertedCount: number;
      skippedCount: number;
      failedCount: number;
      failure: string | null;
    };
  };
  'importjob.cancelled': {
    after: { processedRows: number; insertedCount: number };
  };
  /** Meta lead ads (plan 28, 5.13): ids, codes and counts only. No token, secret or answer. */
  'metaconnection.connected': { after: MetaConnectionValues };
  'metaconnection.reconnected': { after: MetaConnectionValues };
  'metaconnection.disconnected': {
    before: { pageIds: string[] };
    after: { reason: 'staff' | 'removed_at_facebook' | 'data_deletion' };
  };
  'metaconnection.needs_reconnect': { after: { problem: string } };
  'metaconnection.fallback_changed': {
    before: { fallbackOwnerId: string | null };
    after: { fallbackOwnerId: string | null };
  };
  'metapage.selected': {
    after: { metaPageId: string; name: string; reason?: string };
  };
  'metapage.unselected': {
    after: { metaPageId: string; name: string; reason?: string };
  };
  'metaform.updated': { before: FieldMap; after: FieldMap };
  'metaform.backfill_started': { after: { since: string } };
  'metaform.backfill_cancelled': Record<never, never>;
  'metaleadevent.retried': { before: { fromStatus: string } };
};

/** A Facebook connection as an audit row shows it: names and counts, never access keys. */
export type MetaConnectionValues = {
  facebookUserName: string | null;
  pageCount: number;
  grantedPermissions: string[];
};

/** What one export leaves in the log: names and counts, never values (plan 27, B2.6). */
export type ExportAuditValues = {
  list: ExportListName;
  format: 'CSV' | 'XLSX';
  rows: number;
  columns: string[];
  filters: string[];
  selection: number | null;
  table?: string;
};

export type ExportListName =
  | 'LEADS'
  | 'ACCOUNTS'
  | 'CONTACTS'
  | 'DEALS'
  | 'QUOTATIONS'
  | 'PROFORMAS'
  | 'BILLING_CYCLES'
  | 'PAYMENTS'
  | 'TAX_INVOICES'
  | 'CLIENTS'
  | 'SERVICE_WORK'
  | 'FOLLOW_UPS'
  | 'REPORT_SALES'
  | 'REPORT_MONEY'
  | 'REPORT_SERVICE_WORK';

export type AuditAction = keyof AuditPayloads;

/** Discriminated on `action`; `entity` is derived, never passed in. */
export type AuditEntry = {
  [A in AuditAction]: { action: A; entityId: string } & AuditPayloads[A];
}[AuditAction];

/** Entity of every action: a missing key fails typecheck. */
export const ACTION_ENTITY: Record<AuditAction, AuditEntity> = {
  'account.created': AuditEntity.ACCOUNT,
  'account.updated': AuditEntity.ACCOUNT,
  'account.archived': AuditEntity.ACCOUNT,
  'account.unarchived': AuditEntity.ACCOUNT,
  'account.reassigned': AuditEntity.ACCOUNT,
  'contact.created': AuditEntity.CONTACT,
  'contact.updated': AuditEntity.CONTACT,
  'contact.archived': AuditEntity.CONTACT,
  'contact.unarchived': AuditEntity.CONTACT,
  'contact.reassigned': AuditEntity.CONTACT,
  'lead.created': AuditEntity.LEAD,
  'lead.updated': AuditEntity.LEAD,
  'lead.archived': AuditEntity.LEAD,
  'lead.converted': AuditEntity.LEAD,
  'lead.unarchived': AuditEntity.LEAD,
  'lead.reassigned': AuditEntity.LEAD,
  'lead.assignment_kept': AuditEntity.LEAD,
  'deal.created': AuditEntity.DEAL,
  'deal.updated': AuditEntity.DEAL,
  'deal.archived': AuditEntity.DEAL,
  'deal.unarchived': AuditEntity.DEAL,
  'deal.reassigned': AuditEntity.DEAL,
  'account.deleted': AuditEntity.ACCOUNT,
  'contact.deleted': AuditEntity.CONTACT,
  'deal.deleted': AuditEntity.DEAL,
  'lead.conversion_undone': AuditEntity.LEAD,
  'setting.updated': AuditEntity.SETTING,
  'followup.updated': AuditEntity.FOLLOW_UP,
  'followup.reassigned': AuditEntity.FOLLOW_UP,
  'followup.completed': AuditEntity.FOLLOW_UP,
  'followup.cancelled': AuditEntity.FOLLOW_UP,
  'followup.reopened': AuditEntity.FOLLOW_UP,
  'followup.deleted': AuditEntity.FOLLOW_UP,
  'lead.follow_ups_started': AuditEntity.LEAD,
  'lead.follow_ups_stopped': AuditEntity.LEAD,
  'reminderrule.created': AuditEntity.REMINDER_RULE,
  'reminderrule.updated': AuditEntity.REMINDER_RULE,
  'reminderrule.deleted': AuditEntity.REMINDER_RULE,
  'service.created': AuditEntity.SERVICE,
  'service.updated': AuditEntity.SERVICE,
  'service.archived': AuditEntity.SERVICE,
  'service.unarchived': AuditEntity.SERVICE,
  'service.deleted': AuditEntity.SERVICE,
  'servicepackage.created': AuditEntity.SERVICE_PACKAGE,
  'servicepackage.updated': AuditEntity.SERVICE_PACKAGE,
  'servicepackage.archived': AuditEntity.SERVICE_PACKAGE,
  'servicepackage.unarchived': AuditEntity.SERVICE_PACKAGE,
  'servicepackage.deleted': AuditEntity.SERVICE_PACKAGE,
  'quotation.created': AuditEntity.QUOTATION,
  'quotation.updated': AuditEntity.QUOTATION,
  'quotation.deleted': AuditEntity.QUOTATION,
  'quotation.sent': AuditEntity.QUOTATION,
  'quotation.accepted': AuditEntity.QUOTATION,
  'quotation.rejected': AuditEntity.QUOTATION,
  'quotation.expired': AuditEntity.QUOTATION,
  'quotation.superseded': AuditEntity.QUOTATION,
  'quotation.link_created': AuditEntity.QUOTATION,
  'quotation.link_replaced': AuditEntity.QUOTATION,
  'quotation.link_turned_off': AuditEntity.QUOTATION,
  'quotation.signed_copy_added': AuditEntity.QUOTATION,
  'quotation.payment_switched': AuditEntity.QUOTATION,
  'quotation.payment_received': AuditEntity.QUOTATION,
  'proforma.created': AuditEntity.PROFORMA,
  'proforma.updated': AuditEntity.PROFORMA,
  'proforma.deleted': AuditEntity.PROFORMA,
  'proforma.sent': AuditEntity.PROFORMA,
  'proforma.link_created': AuditEntity.PROFORMA,
  'proforma.link_replaced': AuditEntity.PROFORMA,
  'proforma.link_turned_off': AuditEntity.PROFORMA,
  'proforma.payment_switched': AuditEntity.PROFORMA,
  'proforma.payment_received': AuditEntity.PROFORMA,
  'proforma.cancelled': AuditEntity.PROFORMA,
  'proforma.paid_by_hand': AuditEntity.PROFORMA,
  'proforma.paid_mark_cleared': AuditEntity.PROFORMA,
  'engagement.created': AuditEntity.ENGAGEMENT,
  'engagement.updated': AuditEntity.ENGAGEMENT,
  'engagement.deleted': AuditEntity.ENGAGEMENT,
  'payment.recorded': AuditEntity.PAYMENT,
  'payment.attached': AuditEntity.PAYMENT,
  'payment.voided': AuditEntity.PAYMENT,
  'payment.proof_opened': AuditEntity.PAYMENT,
  'engagement.activated': AuditEntity.ENGAGEMENT,
  'clientservice.created': AuditEntity.CLIENT_SERVICE,
  'clientservice.updated': AuditEntity.CLIENT_SERVICE,
  'clientservice.assigned': AuditEntity.CLIENT_SERVICE,
  'clientservice.paused': AuditEntity.CLIENT_SERVICE,
  'clientservice.resumed': AuditEntity.CLIENT_SERVICE,
  'clientservice.ended': AuditEntity.CLIENT_SERVICE,
  'servicecycle.status_changed': AuditEntity.SERVICE_CYCLE,
  'servicecycle.updated': AuditEntity.SERVICE_CYCLE,
  'servicecycle.assigned': AuditEntity.SERVICE_CYCLE,
  'servicecycle.due_changed': AuditEntity.SERVICE_CYCLE,
  'servicecycle.documents_requested': AuditEntity.SERVICE_CYCLE,
  'servicecycle.documents_stopped': AuditEntity.SERVICE_CYCLE,
  'taxinvoice.created': AuditEntity.TAX_INVOICE,
  'taxinvoice.sent': AuditEntity.TAX_INVOICE,
  'taxinvoice.opened': AuditEntity.TAX_INVOICE,
  'taxinvoice.voided': AuditEntity.TAX_INVOICE,
  'quotationtemplate.created': AuditEntity.QUOTATION_TEMPLATE,
  'quotationtemplate.updated': AuditEntity.QUOTATION_TEMPLATE,
  'quotationtemplate.archived': AuditEntity.QUOTATION_TEMPLATE,
  'quotationtemplate.unarchived': AuditEntity.QUOTATION_TEMPLATE,
  'quotationtemplate.made_default': AuditEntity.QUOTATION_TEMPLATE,
  'brandimage.uploaded': AuditEntity.BRAND_IMAGE,
  'brandimage.deleted': AuditEntity.BRAND_IMAGE,
  'lead.note_edited': AuditEntity.LEAD,
  'lead.note_deleted': AuditEntity.LEAD,
  'lead.activity_edited': AuditEntity.LEAD,
  'lead.activity_deleted': AuditEntity.LEAD,
  'account.activity_edited': AuditEntity.ACCOUNT,
  'account.activity_deleted': AuditEntity.ACCOUNT,
  'contact.activity_edited': AuditEntity.CONTACT,
  'contact.activity_deleted': AuditEntity.CONTACT,
  'deal.activity_edited': AuditEntity.DEAL,
  'deal.activity_deleted': AuditEntity.DEAL,
  'lead.file_added': AuditEntity.LEAD,
  'lead.file_renamed': AuditEntity.LEAD,
  'lead.file_deleted': AuditEntity.LEAD,
  'lead.file_opened': AuditEntity.LEAD,
  'account.file_added': AuditEntity.ACCOUNT,
  'account.file_renamed': AuditEntity.ACCOUNT,
  'account.file_deleted': AuditEntity.ACCOUNT,
  'account.file_opened': AuditEntity.ACCOUNT,
  'contact.file_added': AuditEntity.CONTACT,
  'contact.file_renamed': AuditEntity.CONTACT,
  'contact.file_deleted': AuditEntity.CONTACT,
  'contact.file_opened': AuditEntity.CONTACT,
  'deal.file_added': AuditEntity.DEAL,
  'deal.file_renamed': AuditEntity.DEAL,
  'deal.file_deleted': AuditEntity.DEAL,
  'deal.file_opened': AuditEntity.DEAL,
  'servicecycle.file_added': AuditEntity.SERVICE_CYCLE,
  'servicecycle.file_renamed': AuditEntity.SERVICE_CYCLE,
  'servicecycle.file_deleted': AuditEntity.SERVICE_CYCLE,
  'servicecycle.file_opened': AuditEntity.SERVICE_CYCLE,
  'role.created': AuditEntity.ROLE,
  'role.updated': AuditEntity.ROLE,
  'role.deleted': AuditEntity.ROLE,
  'role.made_default': AuditEntity.ROLE,
  'user.created': AuditEntity.USER,
  'user.updated': AuditEntity.USER,
  'user.assignment_changed': AuditEntity.USER,
  'user.avatar_changed': AuditEntity.USER,
  'user.avatar_removed': AuditEntity.USER,
  'user.deactivated': AuditEntity.USER,
  'user.reactivated': AuditEntity.USER,
  'user.password_reset_requested': AuditEntity.USER,
  'user.password_reset_completed': AuditEntity.USER,
  'user.password_set': AuditEntity.USER,
  'user.password_reset_link_sent': AuditEntity.USER,
  'team.created': AuditEntity.TEAM,
  'team.updated': AuditEntity.TEAM,
  'team.members_changed': AuditEntity.TEAM,
  'team.deleted': AuditEntity.TEAM,
  'leadsource.created': AuditEntity.LEAD_SOURCE,
  'leadsource.updated': AuditEntity.LEAD_SOURCE,
  'leadsource.deleted': AuditEntity.LEAD_SOURCE,
  'pipelinestage.created': AuditEntity.PIPELINE_STAGE,
  'pipelinestage.updated': AuditEntity.PIPELINE_STAGE,
  'pipelinestage.removed': AuditEntity.PIPELINE_STAGE,
  'tag.created': AuditEntity.TAG,
  'tag.updated': AuditEntity.TAG,
  'tag.merged': AuditEntity.TAG,
  'tag.deleted': AuditEntity.TAG,
  'dataexport.downloaded': AuditEntity.DATA_EXPORT,
  'importjob.started': AuditEntity.IMPORT_JOB,
  'importjob.finished': AuditEntity.IMPORT_JOB,
  'importjob.cancelled': AuditEntity.IMPORT_JOB,
  'metaconnection.connected': AuditEntity.META_CONNECTION,
  'metaconnection.reconnected': AuditEntity.META_CONNECTION,
  'metaconnection.disconnected': AuditEntity.META_CONNECTION,
  'metaconnection.needs_reconnect': AuditEntity.META_CONNECTION,
  'metaconnection.fallback_changed': AuditEntity.META_CONNECTION,
  'metapage.selected': AuditEntity.META_PAGE,
  'metapage.unselected': AuditEntity.META_PAGE,
  'metaform.updated': AuditEntity.META_FORM,
  'metaform.backfill_started': AuditEntity.META_FORM,
  'metaform.backfill_cancelled': AuditEntity.META_FORM,
  'metaleadevent.retried': AuditEntity.META_LEAD_EVENT,
};

const REMINDER_RULE_FIELDS: readonly string[] = [
  'subject',
  'timing',
  'offsetDays',
  'sendTime',
  'minutesBefore',
  'offsetDaysList',
  'channels',
  'recipientRoles',
  'grouped',
  'isActive',
  'serviceIds',
];

const QUOTATION_FIELDS: readonly string[] = [
  'number',
  'version',
  'currency',
  'billingInterval',
  'validUntil',
  'attentionName',
  'terms',
  'lines',
  'total',
  'revisedFromId',
  'templateId',
  'serviceTitle',
  'contractPeriod',
  'changedSections',
];

const PROFORMA_FIELDS: readonly string[] = [
  'number',
  'purpose',
  'periodStart',
  'periodEnd',
  'dueOn',
  'currency',
  'total',
  'lines',
];

const ENGAGEMENT_FIELDS: readonly string[] = [
  'dealId',
  'quotationId',
  'billingInterval',
  'startDate',
  'endDate',
  'currency',
  'amount',
  'serviceIds',
  'billingContactIds',
  'proformaId',
  'serviceFrequencies',
  'assigneeIds',
];

const QUOTATION_TEMPLATE_FIELDS: readonly string[] = [
  'name',
  'description',
  'numberPrefix',
  'primaryColor',
  'accentColor',
  'pricingStyle',
  'sections',
  'images',
  'duplicatedFromId',
  'changedSections',
];

const BRAND_IMAGE_FIELDS: readonly string[] = [
  'kind',
  'contentType',
  'byteSize',
  'width',
  'height',
];

const SERVICE_FIELDS: readonly string[] = [
  'name',
  'code',
  'description',
  'defaultFrequency',
  'dueMonthsAfter',
  'dueDaysAfter',
  'prices',
];

const SERVICE_PACKAGE_FIELDS: readonly string[] = [
  'name',
  'tagline',
  'prices',
  'lines',
];

/**
 * Fields allowed in a `*.updated` / `*.assignment_changed` payload. Anything
 * else is dropped by the writer, so a new column never leaks in by default.
 */
export const AUDIT_FIELD_ALLOW_LIST: Partial<
  Record<AuditAction, readonly string[]>
> = {
  'account.updated': [
    'name',
    'status',
    'website',
    'phone',
    'trn',
    'tradeLicenseNumber',
    'industry',
    'size',
    'addressLine1',
    'addressLine2',
    'city',
    'region',
    'postalCode',
    'country',
    'parentAccountId',
    'tags',
  ],
  'contact.updated': [
    'firstName',
    'lastName',
    'jobTitle',
    'email',
    'phone',
    'accountId',
    'isPrimary',
    'isBillingContact',
    'isDocumentsContact',
    'tags',
  ],
  'lead.updated': [
    'name',
    'companyName',
    'jobTitle',
    'email',
    'phone',
    'sourceId',
    'requirement',
    'status',
    'unqualifiedReason',
    'unqualifiedNote',
    'tags',
  ],
  'deal.updated': [
    'title',
    'amount',
    'currency',
    'billingInterval',
    'vatMode',
    'catalogItem',
    'expectedCloseDate',
    'accountId',
    'primaryContactId',
    'stage',
    'lostReason',
    'lostNote',
    'tags',
  ],
  'setting.updated': [
    'defaultCurrency',
    'activeCurrencies',
    'followUpPlanEnabled',
    'followUpStartStatuses',
    'followUpDaysOff',
    'followUpSteps',
    // Quotations and company settings (plan 19, 5.10).
    'prefix',
    'validityDays',
    'terms',
    'emailSubject',
    'emailMessage',
    'legalName',
    'addressLines',
    'trn',
    'phone',
    'email',
    'privacyEmail',
    'website',
    'vatRate',
    'logo',
    // Quotation numbering and the extra phones (plan 19a, 5.14).
    'numberPattern',
    'sequenceDigits',
    'resetEvery',
    'nextSequence',
    'additionalPhones',
    // Proforma numbering and bank details (plan 20, 5.12): only that the bank changed and its last four characters.
    'dueDays',
    'bank',
    'ibanEnd',
    // Later-period proformas (plan 23, 5.14).
    'periodProformaAuto',
    'periodProformaDaysBefore',
    'periodProformaSendTime',
  ],
  'followup.updated': ['type', 'dueAt', 'allDay'],
  'service.created': SERVICE_FIELDS,
  'service.updated': SERVICE_FIELDS,
  'service.deleted': SERVICE_FIELDS,
  'servicepackage.created': SERVICE_PACKAGE_FIELDS,
  'servicepackage.updated': SERVICE_PACKAGE_FIELDS,
  'servicepackage.deleted': SERVICE_PACKAGE_FIELDS,
  'quotation.created': QUOTATION_FIELDS,
  'quotation.updated': QUOTATION_FIELDS,
  'quotation.deleted': QUOTATION_FIELDS,
  'quotation.sent': ['byEmail', 'contactIds', 'resend', 'total', 'vatRate'],
  'quotation.accepted': ['note', 'via'],
  'quotation.rejected': ['note'],
  'dataexport.downloaded': [
    'list',
    'format',
    'rows',
    'columns',
    'filters',
    'selection',
    'table',
  ],
  'importjob.started': ['entity', 'totalRows', 'readyRows', 'duplicates'],
  'importjob.finished': [
    'status',
    'insertedCount',
    'skippedCount',
    'failedCount',
    'failure',
  ],
  'importjob.cancelled': ['processedRows', 'insertedCount'],
  'metaform.updated': ['enabled', 'sourceId', 'holdingOwnerId', 'fieldMap'],
  'quotation.signed_copy_added': ['kind', 'replaced'],
  'quotation.payment_switched': ['allowPayment'],
  'quotation.payment_received': [
    'amount',
    'currency',
    'receivedAmount',
    'receivedCurrency',
    'testMode',
    'issue',
  ],
  'proforma.created': PROFORMA_FIELDS,
  'proforma.updated': PROFORMA_FIELDS,
  'proforma.deleted': PROFORMA_FIELDS,
  'proforma.sent': [
    'byEmail',
    'contactIds',
    'resend',
    'total',
    'vatRate',
    'automatic',
  ],
  'proforma.payment_switched': ['allowPayment'],
  'proforma.payment_received': [
    'amount',
    'currency',
    'receivedAmount',
    'receivedCurrency',
    'testMode',
    'issue',
  ],
  'proforma.paid_by_hand': ['paidOn', 'method', 'reference'],
  'proforma.paid_mark_cleared': ['paidOn', 'method', 'reference'],
  'engagement.created': ENGAGEMENT_FIELDS,
  'engagement.updated': ENGAGEMENT_FIELDS,
  'engagement.deleted': ENGAGEMENT_FIELDS,
  'payment.recorded': [
    'billingCycleId',
    'dealId',
    'source',
    'amount',
    'currency',
    'paidOn',
    'method',
    'reference',
    'proformaId',
    'onlinePaymentId',
    'testMode',
  ],
  'payment.attached': ['billingCycleId'],
  'payment.voided': ['reason'],
  'engagement.activated': ['activatedAt', 'paymentId'],
  'clientservice.created': [
    'accountId',
    'engagementId',
    'serviceId',
    'frequency',
    'startDate',
    'assigneeId',
    'dueMonthsAfter',
    'dueDaysAfter',
  ],
  'clientservice.updated': [
    'frequency',
    'applyFrom',
    'dueMonthsAfter',
    'dueDaysAfter',
  ],
  'clientservice.assigned': ['assigneeId', 'movedWork'],
  'clientservice.resumed': ['continueFrom'],
  'clientservice.ended': ['endDate', 'removedWork'],
  'servicecycle.status_changed': [
    'status',
    'completedOn',
    'referenceNumber',
    'skipReason',
    'documentsRequestClosed',
  ],
  'servicecycle.updated': ['referenceNumber', 'noteChanged'],
  'servicecycle.assigned': ['assigneeId'],
  'servicecycle.due_changed': ['dueDate', 'reason'],
  'servicecycle.documents_requested': [
    'requestId',
    'sendBy',
    'contacts',
    'replaced',
  ],
  'servicecycle.documents_stopped': ['requestId'],
  'taxinvoice.created': [
    'billingCycleId',
    'invoiceNumber',
    'issueDate',
    'currency',
    'subtotal',
    'vatAmount',
    'total',
  ],
  'taxinvoice.sent': ['contactIds'],
  'taxinvoice.voided': ['reason'],
  'quotationtemplate.created': QUOTATION_TEMPLATE_FIELDS,
  'quotationtemplate.updated': QUOTATION_TEMPLATE_FIELDS,
  'quotationtemplate.made_default': ['previousDefaultId'],
  'brandimage.uploaded': BRAND_IMAGE_FIELDS,
  'brandimage.deleted': BRAND_IMAGE_FIELDS,
  'reminderrule.created': REMINDER_RULE_FIELDS,
  'reminderrule.updated': REMINDER_RULE_FIELDS,
  'reminderrule.deleted': REMINDER_RULE_FIELDS,
  'contact.archived': ['isPrimary', 'isBillingContact', 'isDocumentsContact'],
  'contact.unarchived': ['isPrimary', 'isBillingContact', 'isDocumentsContact'],
  'account.archived': [],
  'account.unarchived': [],
  'user.updated': ['name', 'email', 'emailSignature'],
  'user.avatar_changed': ['avatarId', 'sha256', 'byteSize', 'contentType'],
  'user.avatar_removed': ['avatarId', 'sha256'],
  'user.assignment_changed': ['companyRoleId', 'teamId', 'reportingManagerId'],
  'team.updated': ['name', 'managerId'],
  'leadsource.updated': ['name', 'isActive'],
  'pipelinestage.updated': ['name', 'probability'],
  'tag.updated': ['name', 'color'],
};

/** Records that have a History. */
export type HistoryEntity = 'ACCOUNT' | 'CONTACT' | 'LEAD' | 'DEAL';

/** Actions that show in a record's History. */
export const RECORD_HISTORY_ACTIONS: Record<
  HistoryEntity,
  readonly AuditAction[]
> = {
  LEAD: [
    'lead.created',
    'lead.updated',
    'lead.archived',
    'lead.converted',
    'lead.conversion_undone',
    'lead.unarchived',
    'lead.reassigned',
    'lead.assignment_kept',
    'lead.note_edited',
    'lead.note_deleted',
    'lead.activity_edited',
    'lead.activity_deleted',
    'lead.file_added',
    'lead.file_renamed',
    'lead.file_deleted',
  ],
  DEAL: [
    'deal.created',
    'deal.updated',
    'deal.archived',
    'deal.unarchived',
    'deal.reassigned',
    'deal.activity_edited',
    'deal.activity_deleted',
    'deal.file_added',
    'deal.file_renamed',
    'deal.file_deleted',
  ],
  ACCOUNT: [
    'account.created',
    'account.updated',
    'account.archived',
    'account.unarchived',
    'account.reassigned',
    'account.activity_edited',
    'account.activity_deleted',
    'account.file_added',
    'account.file_renamed',
    'account.file_deleted',
  ],
  CONTACT: [
    'contact.created',
    'contact.updated',
    'contact.archived',
    'contact.unarchived',
    'contact.reassigned',
    'contact.activity_edited',
    'contact.activity_deleted',
    'contact.file_added',
    'contact.file_renamed',
    'contact.file_deleted',
  ],
};

export type AuditActor = { companyId: string; id: string | null };

export type AuditRowInput = Prisma.AuditLogCreateManyInput;

// --- history (mirrored in client/src/types/index.ts) -------------------------

export type HistoryAction =
  | 'CREATED'
  | 'UPDATED'
  | 'ARCHIVED'
  | 'UNARCHIVED'
  | 'REASSIGNED'
  | 'ASSIGNMENT_KEPT'
  | 'ACTIVITY_EDITED'
  | 'CONVERTED'
  | 'CONVERSION_UNDONE'
  | 'ACTIVITY_DELETED'
  | 'FILE_ADDED'
  | 'FILE_RENAMED'
  | 'FILE_DELETED';

export type HistoryValue = string | boolean | string[] | null;

export type HistoryChange = {
  field: string;
  from: HistoryValue;
  to: HistoryValue;
  fromHidden?: true;
  toHidden?: true;
};

export type HistoryItem = {
  id: string;
  action: HistoryAction;
  at: string;
  actor: PersonRef | null;
  changes: HistoryChange[];
  fromOwner: PersonRef | null;
  toOwner: PersonRef | null;
  via: Via | null;
  /** File actions only; never a name. Old lead rows get it from the stored name. */
  fileKind: FileKind | null;
  /** Conversion undone only: kinds, never names. Empty for other actions. */
  deletedKinds: UndoKind[];
  /** The two activity actions only; null for every other action. */
  activityType: ActivityType | null;
};

/** Fields whose values are company ids, shown as names the reader may see. */
export const ACCOUNT_REFERENCE_FIELDS: readonly string[] = [
  'parentAccountId',
  'accountId',
];

/** Fields whose values are contact ids, shown as names the reader may see. */
export const CONTACT_REFERENCE_FIELDS: readonly string[] = ['primaryContactId'];

/** Shown for a lead source id that no longer exists. */
export const DELETED_SOURCE_LABEL = 'Deleted source';

/** Resolves company ids to names within the reader's own ACCOUNTS scope. */
export type AccountNameResolver = (
  ids: string[],
) => Promise<Map<string, string>>;
