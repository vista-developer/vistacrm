/**
 * The plain words an export writes for fixed values, in the order the screens
 * show them (plan 27, B2.3). They mirror the client's label maps
 * (`client/src/lib/*`), so a file reads like the list it came from.
 */

export type LabelMap = Readonly<Record<string, string>>;

/** The word for a code; an unknown code is written as it is, never dropped. */
export function labelOf(map: LabelMap, code: string | null): string | null {
  return code === null ? null : (map[code] ?? code);
}

/** Every label, in UI order: the drop-down list of an enum column. */
export function labelsOf(map: LabelMap): string[] {
  return Object.values(map);
}

export const LEAD_STATUS_LABELS: LabelMap = {
  NEW: 'New',
  ATC: 'Attempted to contact',
  CONTACTED: 'Contacted',
  QUALIFIED: 'Qualified',
  UNQUALIFIED: 'Unqualified',
  JUNK: 'Junk',
  CONVERTED: 'Converted',
};

export const ACCOUNT_STATUS_LABELS: LabelMap = {
  PROSPECT: 'Prospect',
  ACTIVE: 'Active',
  PAUSED: 'Paused',
  CHURNED: 'Churned',
};

export const INDUSTRY_LABELS: LabelMap = {
  TRADING: 'Trading',
  REAL_ESTATE: 'Real estate',
  CONSTRUCTION: 'Construction',
  HOSPITALITY: 'Hospitality',
  RETAIL: 'Retail',
  HEALTHCARE: 'Healthcare',
  EDUCATION: 'Education',
  TECHNOLOGY: 'Technology',
  MANUFACTURING: 'Manufacturing',
  LOGISTICS: 'Logistics',
  PROFESSIONAL_SERVICES: 'Professional services',
  FINANCIAL_SERVICES: 'Financial services',
  MEDIA: 'Media',
  NON_PROFIT: 'Non-profit',
  OTHER: 'Other',
};

export const COMPANY_SIZE_LABELS: LabelMap = {
  '1-10': '1-10',
  '11-50': '11-50',
  '51-200': '51-200',
  '201-500': '201-500',
  '500+': '500+',
};

export const BILLING_INTERVAL_LABELS: LabelMap = {
  ONE_TIME: 'One-time',
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly',
  YEARLY: 'Yearly',
};

export const DEAL_LOST_REASON_LABELS: LabelMap = {
  PRICE_TOO_HIGH: 'Price too high',
  CHOSE_ANOTHER_FIRM: 'Chose another firm',
  NO_RESPONSE: 'No response',
  NOT_NEEDED_NOW: 'Not needed now',
  SERVICE_NOT_OFFERED: "We don't offer this service",
  OTHER: 'Other',
};

export const QUOTATION_STATUS_LABELS: LabelMap = {
  DRAFT: 'Draft',
  SENT: 'Sent',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
  EXPIRED: 'Expired',
  SUPERSEDED: 'Replaced',
};

export const PROFORMA_STATE_LABELS: LabelMap = {
  DRAFT: 'Draft',
  DUE: 'Due',
  OVERDUE: 'Overdue',
  PROCESSING: 'Payment processing',
  PAID: 'Paid',
  CANCELLED: 'Cancelled',
};

export const PROFORMA_PURPOSE_LABELS: LabelMap = {
  FIRST_PAYMENT: 'First payment',
  LATER_PERIOD: 'Later period',
};

export const BILLING_CYCLE_STATUS_LABELS: LabelMap = {
  UNPAID: 'Not paid',
  PARTIAL: 'Partly paid',
  PAID: 'Paid',
  WAIVED: 'Waived',
};

export const PAYMENT_METHOD_LABELS: LabelMap = {
  BANK_TRANSFER: 'Bank transfer',
  CARD: 'Card',
  CASH: 'Cash',
  CHEQUE: 'Cheque',
  OTHER: 'Other',
};

export const PAYMENT_SOURCE_LABELS: LabelMap = {
  MANUAL: 'Recorded by hand',
  PROFORMA_MARK: 'Marked paid on a proforma',
  ONLINE: 'Paid online',
};

export const CLIENT_STATUS_LABELS: LabelMap = {
  SETTING_UP: 'Waiting for first payment',
  ACTIVE: 'Active',
  PAUSED: 'Paused',
  CHURNED: 'Churned',
};

export const SERVICE_CYCLE_STATUS_LABELS: LabelMap = {
  NOT_STARTED: 'Not started',
  WAITING_DOCUMENTS: 'Waiting for documents',
  IN_PROGRESS: 'In progress',
  IN_REVIEW: 'In review',
  DONE: 'Done',
  SKIPPED: 'Skipped',
};

export const CLIENT_SERVICE_STATUS_LABELS: LabelMap = {
  WAITING: 'Starts with first payment',
  ACTIVE: 'Active',
  PAUSED: 'Paused',
  ENDED: 'Ended',
};

export const FOLLOW_UP_TYPE_LABELS: LabelMap = {
  CALL: 'Call',
  WHATSAPP: 'WhatsApp',
  EMAIL: 'Email',
  MEETING: 'Meeting',
  OTHER: 'Other',
};

export const FOLLOW_UP_STATUS_LABELS: LabelMap = {
  OPEN: 'Open',
  WAITING: 'Waiting',
  DONE: 'Done',
  CANCELLED: 'Cancelled',
};

export const FOLLOW_UP_OUTCOME_LABELS: LabelMap = {
  NO_ANSWER: 'No answer',
  REACHED: 'Reached them',
};

export const RECORD_TYPE_LABELS: LabelMap = {
  LEADS: 'Lead',
  ACCOUNTS: 'Company',
  CONTACTS: 'Contact',
  DEALS: 'Deal',
};
