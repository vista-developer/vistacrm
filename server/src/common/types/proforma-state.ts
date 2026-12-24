export const PROFORMA_STATES = [
  'DRAFT',
  'DUE',
  'OVERDUE',
  'PROCESSING',
  'PAID',
  'CANCELLED',
] as const;
export type ProformaState = (typeof PROFORMA_STATES)[number];
