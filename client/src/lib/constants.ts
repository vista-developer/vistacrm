export const AUTH_PATHS = {
  login: "/auth/login",
  refresh: "/auth/refresh",
  logout: "/auth/logout",
  forgotPassword: "/auth/forgot-password",
  resetPassword: "/auth/reset-password",
} as const;

export const INVALID_INVITE_LINK =
  "This invite link is not valid or has expired. Ask your administrator to resend it.";

export const DEFAULT_AFTER_LOGIN_PATH = "/dashboard";

/** Must match INVALID_RESET_LINK in server/src/auth/auth.types.ts:34. */
export const INVALID_RESET_LINK = "This reset link is invalid or has expired.";

/** Read lazily so a missing variable fails on first request, not at build time. */
export function getApiBaseUrl(): string {
  const value = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!value) {
    throw new Error(
      "NEXT_PUBLIC_API_BASE_URL is not set. Add it to client/.env.local (e.g. http://localhost:4000).",
    );
  }
  return value.replace(/\/+$/, "");
}

/** Single list of RTK Query tag types (code-standards.md). */
export const TAG_TYPES = [
  "Quotation",
  "PublicQuotation",
  "PublicProforma",
  "QuotationTemplate",
  "BrandImage",
  "Proforma",
  "Engagement",
  "BillingCycle",
  "Payment",
  "TaxInvoice",
  "ClientService",
  "ServiceCycle",
  "Service",
  "ServicePackage",
  "CatalogOptions",
  "ReminderRule",
  "Client",
  "Lead",
  "Contact",
  "Account",
  "Deal",
  "DealStageHistory",
  "Pipeline",
  "Activity",
  "FollowUp",
  "Attachment",
  "Notification",
  "ImportJob",
  "MetaIntegration",
  "AuditLog",
  "Dashboard",
  "User",
  "Role",
  "Team",
  "Tag",
  "LeadSource",
  "Setting",
] as const;

// Mirrors server/src/common/constants.ts (feature 06).
export const ACCOUNT_NAME_MAX_LENGTH = 200;
export const ACCOUNT_TAGS_MAX = 10;
export const TAG_NAME_MAX_LENGTH = 40;
// Mirrors server constants (feature 09).
export const LEAD_SOURCE_NAME_MAX_LENGTH = 60;
export const LEAD_SOURCES_MAX = 50;
// Mirrors server constants (feature 13).
export const DEAL_TITLE_MAX_LENGTH = 160;
export const DEAL_LOST_NOTE_MAX_LENGTH = 500;
export const DEAL_TAGS_MAX = 10;
export const DEAL_BOARD_LIMITS = [25, 50, 100] as const;
// Mirrors server constants (feature 12).
export const STAGE_NAME_MAX_LENGTH = 40;
export const PIPELINE_STAGES_MAX = 20;

// Mirrors server constants (feature 18).
export const SERVICE_NAME_MAX_LENGTH = 120;
export const SERVICE_CODE_MAX_LENGTH = 20;
export const SERVICE_DESCRIPTION_MAX_LENGTH = 1000;
export const PACKAGE_NAME_MAX_LENGTH = 60;
export const PACKAGE_TAGLINE_MAX_LENGTH = 120;
export const PACKAGE_LINE_NOTE_MAX_LENGTH = 120;
export const CATALOG_SERVICES_MAX = 200;
export const CATALOG_PACKAGES_MAX = 30;
export const PACKAGE_SERVICES_MAX = 40;

export const ACCOUNT_INDUSTRIES = [
  { value: "TRADING", label: "Trading" },
  { value: "REAL_ESTATE", label: "Real estate" },
  { value: "CONSTRUCTION", label: "Construction" },
  { value: "HOSPITALITY", label: "Hospitality" },
  { value: "RETAIL", label: "Retail" },
  { value: "HEALTHCARE", label: "Healthcare" },
  { value: "EDUCATION", label: "Education" },
  { value: "TECHNOLOGY", label: "Technology" },
  { value: "MANUFACTURING", label: "Manufacturing" },
  { value: "LOGISTICS", label: "Logistics" },
  { value: "PROFESSIONAL_SERVICES", label: "Professional services" },
  { value: "FINANCIAL_SERVICES", label: "Financial services" },
  { value: "MEDIA", label: "Media" },
  { value: "NON_PROFIT", label: "Non-profit" },
  { value: "OTHER", label: "Other" },
] as const;

// Mirrors server contacts constants (feature 07).
export const CONTACT_NAME_PART_MAX_LENGTH = 80;
export const CONTACT_JOB_TITLE_MAX_LENGTH = 120;
export const CONTACT_TAGS_MAX = 10;
export const CONTACT_DUPLICATES_MAX = 5;

// Mirrors server lead constants (feature 10).
export const LEAD_NAME_MAX_LENGTH = 160;
export const LEAD_REQUIREMENT_MAX_LENGTH = 2000;
export const LEAD_UNQUALIFIED_NOTE_MAX_LENGTH = 500;
export const LEAD_TAGS_MAX = 10;
export const NOTE_MAX_LENGTH = 5000;
/** Matches server ACTIVITY_SUBJECT_MAX_LENGTH. */
export const ACTIVITY_SUBJECT_MAX_LENGTH = 200;
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
/** Matches server ATTACHMENT_FILE_NAME_MAX_LENGTH. */
export const ATTACHMENT_FILE_NAME_MAX_LENGTH = 150;

export const ACCOUNT_SIZES = ["1-10", "11-50", "51-200", "201-500", "500+"] as const;

export function industryLabel(value: string | null): string | null {
  if (!value) return null;
  return ACCOUNT_INDUSTRIES.find((i) => i.value === value)?.label ?? value;
}

// Mirrors server constants (feature 15).
export const FOLLOW_UP_TITLE_MAX_LENGTH = 200;
export const FOLLOW_UP_STEPS_MAX = 15;
export const FOLLOW_UP_STEP_DAY_MAX = 90;

// Mirrors server constants (feature 19).
export const QUOTATION_ITEMS_MAX = 50;
export const QUOTATION_ITEM_NAME_MAX_LENGTH = 200;
export const QUOTATION_ITEM_DESCRIPTION_MAX_LENGTH = 1000;
export const QUOTATION_TERMS_MAX_LENGTH = 5000;
export const QUOTATION_ATTENTION_MAX_LENGTH = 120;
export const QUOTATION_SEND_TO_MAX = 5;
export const QUOTATION_EMAIL_SUBJECT_MAX_LENGTH = 200;
export const QUOTATION_EMAIL_MESSAGE_MAX_LENGTH = 5000;
export const QUOTATION_DECISION_NOTE_MAX_LENGTH = 1000;
export const COMPANY_LOGO_MAX_BYTES = 1 * 1024 * 1024;
export const COMPANY_ADDRESS_LINES_MAX = 4;
export const COMPANY_ADDRESS_LINE_MAX_LENGTH = 120;

// Mirrors server constants (feature 19a).
export const TEMPLATE_NAME_MAX_LENGTH = 100;
export const TEMPLATE_DESCRIPTION_MAX_LENGTH = 300;
export const TEMPLATE_SECTIONS_MAX = 20;
export const TEMPLATE_CUSTOM_SECTIONS_MAX = 8;
export const TEMPLATE_SECTION_TITLE_MAX_LENGTH = 120;
export const TEMPLATE_BLOCKS_MAX = 60;
export const TEMPLATE_FIXED_SECTION_BLOCKS_MAX = 10;
export const TEMPLATE_PACKAGES_MAX = 4;
export const TEMPLATE_CONTENT_MAX_BYTES = 90_000;
export const TEMPLATE_COVER_LABEL_MAX_LENGTH = 40;
export const TEMPLATE_DEFAULT_FIELD_MAX_LENGTH = 200;
export const QUOTATION_DOCUMENT_FIELD_MAX_LENGTH = 200;
export const QUOTATION_DOCUMENT_BLOCKS_MAX = 60;
export const BLOCK_HEADING_MAX_LENGTH = 200;
export const BLOCK_PARAGRAPH_MAX_LENGTH = 5000;
export const BLOCK_LIST_ITEMS_MAX = 50;
export const BLOCK_LIST_ITEM_MAX_LENGTH = 1000;
export const BLOCK_LABELLED_ITEMS_MAX = 30;
export const BLOCK_LABEL_MAX_LENGTH = 80;
export const BLOCK_LABELLED_TEXT_MAX_LENGTH = 1000;
export const BLOCK_TABLE_COLUMNS_MAX = 6;
export const BLOCK_TABLE_COLUMN_MAX_LENGTH = 100;
export const BLOCK_TABLE_ROWS_MAX = 60;
export const BLOCK_TABLE_CELL_MAX_LENGTH = 500;
export const BLOCK_NUMBER_START_MAX = 999;
export const QUOTATION_NUMBER_PATTERN_MAX_LENGTH = 40;
export const QUOTATION_NUMBER_NEXT_MAX = 999_999;
export const BRAND_IMAGES_PAGE_SIZE = 12;
/** What the native colour input shows while the hex text is not a valid colour. */
export const COLOR_INPUT_FALLBACK = "#000000";

// Mirrors server constants (feature 19b).
export const SIGNER_NAME_MIN = 2;
export const SIGNER_NAME_MAX = 120;
export const SIGNER_JOB_TITLE_MAX = 120;
export const SIGNATURE_STROKES_MAX = 60;
export const SIGNATURE_NUMBERS_MAX = 6000;
export const SIGNATURE_STROKE_NUMBERS_MAX = 2000;
export const SIGNATURE_WIDTH = 600;
export const SIGNATURE_HEIGHT = 200;
/** The drawing must be at least this wide, in the 600 x 200 box. */
export const SIGNATURE_MIN_WIDTH = 40;
export const SIGNED_COPY_MAX_BYTES = 10 * 1024 * 1024;

// Mirrors server constants (feature 20). Proformas reuse the QUOTATION_* limits for lines, emails and numbering.
export const PROFORMA_NOTE_MAX_LENGTH = 1000;
export const PROFORMA_DUE_DAYS_MAX = 365;

/** Dashboard (feature 26). Mirrors the server's constants of the same name. */
export const DASHBOARD_FUNNEL_PERIODS = [
  "THIS_MONTH",
  "LAST_MONTH",
  "LAST_3_MONTHS",
] as const;
/** A tab focus within this long of the last load does not reload the dashboard. */
export const DASHBOARD_FOCUS_FLOOR_MS = 30_000;

// Mirrors server/src/common/constants.ts (feature 26, Part B).
/** The longest period a report may cover, in days (both ends included). */
export const REPORT_MAX_DAYS = 366;
export const SERVICE_OUTCOMES = [
  "ON_TIME",
  "DONE_LATE",
  "SKIPPED",
  "OPEN",
  "LATE_NOW",
] as const;
export const AGEING_BUCKETS = [
  "NOT_DUE",
  "LATE_1_30",
  "LATE_31_60",
  "LATE_61_90",
  "LATE_OVER_90",
] as const;

// Global search (feature 27)
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 120;
export const SEARCH_DEBOUNCE_MS = 250;

// Export (feature 27, Part B). Mirrors server/src/common/constants.ts.
export const EXPORT_FORMATS = ["csv", "xlsx"] as const;
/** Selection is per page and a page holds at most 100 rows. */
export const EXPORT_MAX_IDS = 100;
export const EXPORT_MAX_COLUMNS = 60;
export const EXPORT_XLSX_TEXT_MAX = 32_767;
/** Client only: wait this long after a filter change before counting the rows again. */
export const EXPORT_COUNT_DEBOUNCE_MS = 300;

// Real-time notifications (feature 28c). Mirrors server/src/common/constants.ts where marked.
export const LIVE_NAMESPACE = "/notifications";
/** Mirrors the server's PUSH_MAX_DEVICES_PER_USER. */
export const PUSH_MAX_DEVICES_PER_USER = 10;
/** Mirrors the server's PUSH_LABEL_MAX_LENGTH. */
export const PUSH_LABEL_MAX_LENGTH = 100;
/** Client only: the bell's fallback poll while the live connection is up and while it is not. */
export const BELL_POLL_CONNECTED_MS = 300_000;
export const BELL_POLL_OFFLINE_MS = 60_000;
export const LIVE_REAUTH_MIN_GAP_MS = 60_000;
export const LIVE_RECONNECT_DELAY_MS = 1_000;
export const LIVE_RECONNECT_DELAY_MAX_MS = 30_000;
/** Sign-out waits at most this long for the push device to be removed. */
export const PUSH_SIGN_OUT_WAIT_MS = 3_000;
