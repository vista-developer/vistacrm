/** Cost factor for bcrypt password hashing. */
export const BCRYPT_ROUNDS = 12;

/** Access token lifetime in seconds. */
export const ACCESS_TOKEN_TTL_SECONDS = 900;
/** Refresh token / session lifetime in days. */
export const REFRESH_TOKEN_TTL_DAYS = 7;
/** Window in which a just-rotated refresh token may be replayed without revoking the family. */
export const REFRESH_REUSE_GRACE_SECONDS = 30;

/** Minimum password length in characters. */
export const PASSWORD_MIN_LENGTH = 8;
/** Maximum password size in UTF-8 bytes (bcrypt input limit). */
export const PASSWORD_MAX_BYTES = 72;

export const ACCESS_COOKIE_NAME = 'vista_at';
export const REFRESH_COOKIE_NAME = 'vista_rt';

/** Throttler starting values; tunable without a contract change. */
export const LOGIN_ACCOUNT_LIMIT = 5;
export const LOGIN_IP_LIMIT = 30;
export const LOGIN_WINDOW_SECONDS = 60;
export const REFRESH_IP_LIMIT = 30;
export const PASSWORD_CHANGE_LIMIT = 5;
export const PASSWORD_CHANGE_WINDOW_SECONDS = 900;

export const BRAND_NAME = 'Vista CRM';
export const PASSWORD_RESET_TOKEN_TTL_MINUTES = 30;
export const PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS = 60;
export const FORGOT_ACCOUNT_LIMIT = 3;
export const FORGOT_IP_LIMIT = 10;
export const FORGOT_WINDOW_SECONDS = 900;
export const RESET_IP_LIMIT = 10;
export const RESET_WINDOW_SECONDS = 900;
/** Plan 28e, 5.8: the admin password routes, per signed-in admin. */
export const ADMIN_PASSWORD_LIMIT = 10;
export const ADMIN_PASSWORD_WINDOW_SECONDS = 900;
export const SMTP_CONNECTION_TIMEOUT_MS = 10_000;
export const SMTP_SOCKET_TIMEOUT_MS = 20_000;

export const INVITE_TOKEN_TTL_HOURS = 72;
export const REPORTING_CHAIN_MAX_DEPTH = 50;
export const USER_NAME_MAX_LENGTH = 120;
export const TEAM_NAME_MAX_LENGTH = 80;

export const ACCOUNT_NAME_MAX_LENGTH = 200;
export const ACCOUNT_TAGS_MAX = 10;
export const TAG_NAME_MAX_LENGTH = 40;
export const ACCOUNT_PARENT_MAX_DEPTH = 10;
export const ACCOUNT_DUPLICATES_MAX = 5;
export const ACCOUNT_CHILDREN_MAX = 50;

export const ACCOUNT_INDUSTRIES = [
  'TRADING',
  'REAL_ESTATE',
  'CONSTRUCTION',
  'HOSPITALITY',
  'RETAIL',
  'HEALTHCARE',
  'EDUCATION',
  'TECHNOLOGY',
  'MANUFACTURING',
  'LOGISTICS',
  'PROFESSIONAL_SERVICES',
  'FINANCIAL_SERVICES',
  'MEDIA',
  'NON_PROFIT',
  'OTHER',
] as const;

export const ACCOUNT_SIZES = [
  '1-10',
  '11-50',
  '51-200',
  '201-500',
  '500+',
] as const;

/** Websites on these domains are stored but never take part in uniqueness or duplicate checks. */
export const FREE_MAIL_DOMAINS: readonly string[] = [
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'gmx.com',
  'mail.com',
  'yandex.com',
];

/** Compared after name normalization, so no punctuation here. */
export const LEGAL_SUFFIXES: readonly string[] = [
  'llc',
  'l l c',
  'fze',
  'fzco',
  'fz llc',
  'fzllc',
  'dmcc',
  'ltd',
  'limited',
  'co',
  'company',
  'est',
  'establishment',
  'plc',
  'inc',
  'llp',
  'sole proprietorship llc',
];

export const CONTACT_NAME_PART_MAX_LENGTH = 80;
export const CONTACT_JOB_TITLE_MAX_LENGTH = 120;
export const CONTACT_TAGS_MAX = 10;
export const CONTACT_DUPLICATES_MAX = 5;
export const CONTACT_SEARCH_MAX_WORDS = 5;

/** Onboarding and engagements (plan 21, 5.13). */
export const ONBOARDING_START_RANGE_DAYS = 365;
export const ENGAGEMENT_BILLING_CONTACTS_MAX = 20;
export const ENGAGEMENT_SERVICES_MAX = 50;

/** Ownership changes (plan 08). */
export const REASSIGN_MAX_RECORDS = 100;
export const HANDOVER_BATCH_SIZE = 500;
export const AUDIT_INSERT_CHUNK = 1000;
/** Transactions that write many rows in a fixed number of statements. */
export const BULK_TX_OPTIONS = { maxWait: 5_000, timeout: 30_000 } as const;
/**
 * Default for every other transaction. The development database is remote
 * (about 200 ms a statement), and a send or an acceptance runs about fifty
 * statements, so 10 s was too close (P2028 on quotation send, 2026-12-22).
 */
export const DEFAULT_TX_OPTIONS = { maxWait: 5_000, timeout: 30_000 } as const;

/** Entities that can change owner. Values are PermissionModule values. */
export const REASSIGN_ENTITIES = [
  'ACCOUNTS',
  'CONTACTS',
  'LEADS',
  'DEALS',
] as const;
export type ReassignEntity = (typeof REASSIGN_ENTITIES)[number];

/** Lead sources and tag management (plan 09). */
export const LEAD_SOURCE_NAME_MAX_LENGTH = 60;
export const LEAD_SOURCES_MAX = 50;

/** Deal stages (plan 12). The maximum counts the fixed stages. */
export const STAGE_NAME_MAX_LENGTH = 40;
export const PIPELINE_STAGES_MAX = 20;
export const TAG_COLORS = [
  'blue',
  'violet',
  'teal',
  'amber',
  'rose',
  'green',
] as const;
export type TagColor = (typeof TAG_COLORS)[number];

/** Leads, notes and files (plan 10). */
export const LEAD_NAME_MAX_LENGTH = 160;
export const LEAD_REQUIREMENT_MAX_LENGTH = 2000;
export const LEAD_UNQUALIFIED_NOTE_MAX_LENGTH = 500;
export const LEAD_DUPLICATES_MAX = 5;
export const LEAD_TAGS_MAX = 10;
export const INTAKE_ANSWERS_MAX = 50;
export const INTAKE_QUESTION_MAX_LENGTH = 300;
export const INTAKE_ANSWER_MAX_LENGTH = 2000;
export const NOTE_MAX_LENGTH = 5000;
export const ACTIVITY_SUBJECT_MAX_LENGTH = 200;
/** Timeline paging (plan 14). */
export const TIMELINE_DEFAULT_LIMIT = 20;
export const TIMELINE_MAX_LIMIT = 50;
/** An activity may not be dated before this year. */
export const ACTIVITY_MIN_YEAR = 2000;
/** Clock drift allowed when checking that an activity has already happened. */
export const ACTIVITY_FUTURE_TOLERANCE_MS = 60_000;
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENTS_PER_RECORD_MAX = 100;
export const ATTACHMENT_LIST_DEFAULT_LIMIT = 10;
export const ATTACHMENT_LIST_MAX_LIMIT = 100;
export const ATTACHMENT_FILE_NAME_MAX_LENGTH = 150;
/** Leftover half-written uploads older than this are removed on start. */
export const STORAGE_TMP_MAX_AGE_HOURS = 24;
/** Clean-up of stored content that has no row (plan 16, 5.4). */
export const FILE_CLEANUP_GRACE_MS = 60 * 60 * 1000;
export const FILE_CLEANUP_BATCH = 50;
export const FILE_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
export const FILE_CLEANUP_FIRST_RUN_MS = 60 * 1000;
export const FILE_CLEANUP_MAX_BACKOFF_HOURS = 24;

/** Deals (plan 13). */
export const DEAL_TITLE_MAX_LENGTH = 160;
export const DEAL_LOST_NOTE_MAX_LENGTH = 500;
export const DEAL_TAGS_MAX = 10;
export const DEAL_BOARD_LIMITS = [25, 50, 100] as const;

/** Follow-ups (plan 15). */
export const HANDOVER_ENTITIES = [...REASSIGN_ENTITIES, 'TASKS'] as const;
export type HandoverEntity = (typeof HANDOVER_ENTITIES)[number];
export const FOLLOW_UP_TITLE_MAX_LENGTH = 200;
export const FOLLOW_UP_STEPS_MAX = 15;
export const FOLLOW_UP_STEP_DAY_MAX = 90;
/** ISO weekdays that can be switched off today (6 Saturday, 7 Sunday). */
export const ALLOWED_DAYS_OFF = [6, 7] as const;
export const FOLLOW_UP_MAX_YEARS_AHEAD = 5;
/** A timed follow-up may be saved this long after its time. */
export const FOLLOW_UP_PAST_TOLERANCE_MS = 60_000;
/** An all-day follow-up is due at the end of its day, company time. */
export const FOLLOW_UP_ALL_DAY_TIME = '23:59';
export const FOLLOW_UP_CARD_DEFAULT_LIMIT = 10;

/** Reminder engine and notifications (plan 17, 5.9). */
export const REMINDER_POLL_INTERVAL_MS = 60_000;
export const REMINDER_FIRST_RUN_MS = 15_000;
export const REMINDER_BATCH = 100;
export const REMINDER_LEASE_MS = 300_000;
export const REMINDER_MAX_ATTEMPTS = 5;
export const REMINDER_RETRY_BASE_MS = 60_000;
export const REMINDER_RETRY_MAX_MS = 3_600_000;
export const REMINDER_PLAN_GRACE_MS = 300_000;
export const REMINDER_FEED_OVERLAP_MS = 600_000;
/** How often every open subject is planned again, which catches changed days off. */
export const REMINDER_FULL_PASS_MS = 6 * 60 * 60 * 1000;
export const REMINDER_FEED_PAGE = 200;
export const REMINDER_RULES_PER_SUBJECT_MAX = 10;
export const REMINDER_MINUTES_BEFORE = [5, 10, 15, 30, 60, 120] as const;
export const REMINDER_DIGEST_LINES = 5;
export const REMINDER_EMAIL_LINES = 20;
export const REMINDER_LAST_ERROR_MAX_LENGTH = 200;
/** Payment reminders and automatic later-period proformas (plan 23, 5.15). */
export const REMINDER_LAST_DAY = 30;
/** Alias kept so payment code does not move (plan 25, 5.18). */
export const PAYMENT_REMINDER_LAST_DAY = REMINDER_LAST_DAY;
/** "Only for these services" on a rule (plan 25, 5.18). */
export const REMINDER_SERVICE_FILTER_MAX = 20;
/** Service work reminded: due date within this many days of today (plan 25, 5.2). */
export const SERVICE_REMINDER_WINDOW_DAYS = 31;
/** Document requests to clients (plan 25, 5.18). */
export const DOCUMENT_REQUEST_MESSAGE_MAX = 1000;
export const DOCUMENT_REQUEST_SEND_BY_MAX_DAYS = 365;
/** A request older than this is no longer planned (its schedule ends at day 30). */
export const DOCUMENT_REQUEST_OPEN_DAYS = 31;
export const REMINDER_DAYS_LIST_MAX = 10;
export const REMINDER_CLIENT_CONTACTS_MAX = 10;
export const REMINDER_ADMINS_MAX = 50;
export const CLIENT_EMAIL_HISTORY_MAX = 20;
export const PERIOD_PROFORMA_DAYS_MAX = 30;
export const PERIOD_PROFORMA_DEFAULTS = {
  auto: true,
  daysBefore: 7,
  sendTime: '09:00',
} as const;
export const AUTO_PERIOD_PROFORMA_FIRST_RUN_MS = 25_000;
export const AUTO_PERIOD_PROFORMA_INTERVAL_MS = 60_000;
export const AUTO_PERIOD_PROFORMA_BATCH = 5;
export const NOTIFICATION_TITLE_MAX_LENGTH = 200;
export const NOTIFICATION_BODY_MAX_LENGTH = 1000;
export const NOTIFICATION_LIST_DEFAULT_LIMIT = 20;
export const NOTIFICATION_LIST_MAX_LIMIT = 50;

/** Live notifications and browser push (plan 28c, 5.13). */
export const LIVE_NAMESPACE = '/notifications';
export const LIVE_MAX_SOCKETS_PER_USER = 20;
export const LIVE_SESSION_SWEEP_MS = 15_000;
export const LIVE_PING_INTERVAL_MS = 25_000;
export const LIVE_PING_TIMEOUT_MS = 20_000;
export const LIVE_MAX_HTTP_BUFFER_BYTES = 10_000;
export const NOTIFICATION_FEED_FIRST_RUN_MS = 5_000;
export const NOTIFICATION_FEED_POLL_MS = 2_000;
/** Longer than `IMPORT_TX_OPTIONS.timeout` (120 s) plus a margin. */
export const NOTIFICATION_FEED_OVERLAP_MS = 150_000;
export const NOTIFICATION_FEED_BATCH = 500;
export const PUSH_MAX_AGE_MS = 10 * 60_000;
export const PUSH_TTL_SECONDS = 86_400;
export const PUSH_TIMEOUT_MS = 10_000;
export const PUSH_MAX_DEVICES_PER_USER = 10;
export const PUSH_MAX_CONSECUTIVE_FAILURES = 10;
export const PUSH_CLEANUP_FIRST_RUN_MS = 60_000;
export const PUSH_CLEANUP_INTERVAL_MS = 6 * 60 * 60_000;
export const PUSH_LABEL_MAX_LENGTH = 100;
export const PUSH_ENDPOINT_MAX_LENGTH = 1000;
/** Hostname suffixes a push endpoint may use (SSRF allowlist, plan 28c, 4.3). */
export const PUSH_ENDPOINT_HOSTS = [
  'fcm.googleapis.com',
  '.push.services.mozilla.com',
  '.notify.windows.com',
  '.push.apple.com',
  'web.push.apple.com',
] as const;
export const PUSH_TEST_THROTTLE = { limit: 3, ttl: 60_000 } as const;
export const LEAD_ASSIGNED_NAMES_MAX = 5;

/** Service catalog (plan 18, 5.8). */
export const SERVICE_NAME_MAX_LENGTH = 120;
export const SERVICE_CODE_MAX_LENGTH = 20;
export const SERVICE_DESCRIPTION_MAX_LENGTH = 1000;
export const PACKAGE_NAME_MAX_LENGTH = 60;
export const PACKAGE_TAGLINE_MAX_LENGTH = 120;
export const PACKAGE_LINE_NOTE_MAX_LENGTH = 120;
export const CATALOG_SERVICES_MAX = 200;
export const CATALOG_PACKAGES_MAX = 30;
export const PACKAGE_SERVICES_MAX = 40;
/** One price per billing period. */
export const CATALOG_PRICES_MAX = 4;

/** Quotations (plan 19, 5.11). */
export const QUOTATION_ITEMS_MAX = 50;
export const QUOTATION_ITEM_NAME_MAX = 200;
export const QUOTATION_ITEM_DESCRIPTION_MAX = 1000;
export const QUOTATION_TERMS_MAX = 5000;
export const QUOTATION_SEND_TO_MAX = 5;
export const QUOTATION_EMAIL_SUBJECT_MAX = 200;
export const QUOTATION_EMAIL_MESSAGE_MAX = 5000;
export const QUOTATION_SEND_LEASE_MS = 300_000;
export const QUOTATION_EXPIRY_INTERVAL_MS = 3_600_000;
export const QUOTATION_EXPIRY_FIRST_RUN_MS = 30_000;
export const QUOTATION_EXPIRY_BATCH = 200;
export const QUOTATION_LIST_MAX_LIMIT = 100;
export const QUOTATION_ATTENTION_MAX = 120;
export const QUOTATION_DECISION_NOTE_MAX = 1000;
/** Whole and fractional digits of a line quantity. */
export const QUANTITY_PATTERN = /^(?!0+(\.0+)?$)\d{1,8}(\.\d{1,2})?$/;
export const COMPANY_LOGO_MAX_BYTES = 1 * 1024 * 1024;
export const COMPANY_LOGO_MAX_PIXELS = 4000;

/** Quotation templates, brand images and the HTML document (plan 19a, 5.15). */
export const QUOTATION_TEMPLATES_MAX = 50;
export const QUOTATION_TEMPLATES_LIST_MAX_LIMIT = 100;
export const QUOTATION_TEMPLATE_OPTIONS_MAX = 50;
export const QUOTATION_TEMPLATE_CONTENT_MAX_BYTES = 90_000;
export const QUOTATION_CONTENT_MAX_BYTES = 120_000;
export const TEMPLATE_NAME_MAX = 100;
export const TEMPLATE_DESCRIPTION_MAX = 300;
export const TEMPLATE_SECTIONS_MAX = 20;
export const TEMPLATE_CUSTOM_SECTIONS_MAX = 8;
export const TEMPLATE_BLOCKS_MAX = 60;
export const TEMPLATE_FIXED_SECTION_BLOCKS_MAX = 10;
export const TEMPLATE_PACKAGES_MAX = 4;
export const TEMPLATE_SECTION_TITLE_MAX = 120;
export const TEMPLATE_COVER_LABEL_MAX = 40;
export const TEMPLATE_DEFAULT_FIELD_MAX = 200;
export const BLOCK_HEADING_MAX = 200;
export const BLOCK_PARAGRAPH_MAX = 5000;
export const BLOCK_LIST_ITEMS_MAX = 50;
export const BLOCK_LIST_ITEM_MAX = 1000;
export const BLOCK_NUMBERED_START_MAX = 999;
export const BLOCK_LABELLED_ITEMS_MAX = 30;
export const BLOCK_LABEL_MAX = 80;
export const BLOCK_LABELLED_TEXT_MAX = 1000;
export const BLOCK_TABLE_COLUMNS_MAX = 6;
export const BLOCK_TABLE_COLUMN_MAX = 100;
export const BLOCK_TABLE_ROWS_MAX = 60;
export const BLOCK_TABLE_CELL_MAX = 500;
export const QUOTATION_FIELD_MAX = 200;
export const QUOTATION_NUMBER_ATTEMPTS = 5;
export const QUOTATION_NUMBER_MAX = 40;
export const QUOTATION_PDF_MAX_BYTES = 15 * 1024 * 1024;
export const COMPANY_PHONES_EXTRA_MAX = 2;

/** Limits of a brand image by kind (plan 19a, 5.7). */
export const BRAND_IMAGE_LIMITS = {
  COVER: { maxBytes: 5 * 1024 * 1024, maxPixels: 6000 },
  CLIENT_LOGOS: { maxBytes: 3 * 1024 * 1024, maxPixels: 5000 },
  FOOTER_STRIP: { maxBytes: 2 * 1024 * 1024, maxPixels: 6000 },
  WATERMARK: { maxBytes: 1 * 1024 * 1024, maxPixels: 3000 },
  QR_CODE: { maxBytes: 512 * 1024, maxPixels: 2000 },
  LOGO: {
    maxBytes: COMPANY_LOGO_MAX_BYTES,
    maxPixels: COMPANY_LOGO_MAX_PIXELS,
  },
} as const;
export const BRAND_IMAGE_MAX_BYTES_ANY = 5 * 1024 * 1024;
export const BRAND_IMAGE_CACHE_BYTES = 64 * 1024 * 1024;
export const BRAND_IMAGE_NAME_MAX = 120;
export const BRAND_IMAGES_LIST_MAX_LIMIT = 100;

/** The Chromium renderer (plan 19a, 5.6). */
export const PDF_MAX_CONCURRENT_RENDERS = 2;
export const PDF_QUEUE_MAX = 20;
export const PDF_QUEUE_WAIT_MS = 20_000;
export const PDF_RENDER_TIMEOUT_MS = 30_000;
export const PDF_BROWSER_LAUNCH_TIMEOUT_MS = 30_000;
export const PDF_BROWSER_RECYCLE_AFTER = 200;
export const PDF_BROWSER_IDLE_CLOSE_MS = 600_000;
export const PDF_BROWSER_WARMUP_MS = 20_000;
export const PDF_BROWSER_KILL_AFTER_MS = 5_000;
export const PDF_SHUTDOWN_WAIT_MS = 5_000;
export const PDF_HTML_MAX_BYTES = 25 * 1024 * 1024;

/** The online quotation link, signature and signed copies (plan 19b, 5.12). */
export const QUOTATION_LINK_DAYS_AFTER_ACCEPT = 90;
export const SIGNER_NAME_MIN = 2;
export const SIGNER_NAME_MAX = 120;
export const SIGNER_JOB_TITLE_MAX = 120;
export const SIGNATURE_STROKES_MAX = 60;
export const SIGNATURE_NUMBERS_MAX = 6000;
export const SIGNATURE_STROKE_NUMBERS_MAX = 2000;
export const SIGNATURE_WIDTH = 600;
export const SIGNATURE_HEIGHT = 200;
export const SIGNATURE_MIN_WIDTH = 40;
export const SIGNATURE_IP_MAX = 45;
export const SIGNATURE_USER_AGENT_MAX = 300;
export const SIGNED_COPY_MAX_BYTES = 10 * 1024 * 1024;
/** Public quotation page limits, per IP (plan 19b, 5.10). */
export const PUBLIC_READ_LIMIT = 60;
export const PUBLIC_READ_WINDOW_SECONDS = 60;
export const PUBLIC_ACCEPT_LIMIT = 10;
export const PUBLIC_ACCEPT_WINDOW_SECONDS = 600;
export const PUBLIC_CHECKOUT_LIMIT = 10;
export const PUBLIC_CHECKOUT_WINDOW_SECONDS = 600;
/** The header that carries the link token; never a path, query or body. */
export const QUOTATION_TOKEN_HEADER = 'x-quotation-token';

/** Proforma invoices (plan 20, 5.14). The rest reuses the QUOTATION_* limits. */
export const PROFORMA_LINK_DAYS_AFTER_DUE = 180;
export const PROFORMA_NOTE_MAX = 1000;
export const PROFORMA_CONTENT_MAX_BYTES = 20_000;
export const PROFORMA_TOKEN_HEADER = 'x-proforma-token';
export const PROFORMA_LIST_MAX_LIMIT = 100;
export const PROFORMA_DUE_DAYS_MAX = 365;
export const PROFORMA_PAID_REFERENCE_MAX = 120;

/** The automatic first proforma after an online acceptance (plan 20, 5.8). */
export const AUTO_PROFORMA_KICK_GRACE_MS = 60_000;
export const AUTO_PROFORMA_LEASE_MS = 600_000;
export const AUTO_PROFORMA_FIRST_RUN_MS = 20_000;
export const AUTO_PROFORMA_INTERVAL_MS = 60_000;
export const AUTO_PROFORMA_BATCH = 5;
export const AUTO_PROFORMA_MAX_ATTEMPTS = 5;
/** Minutes before the next try after the 1st, 2nd, 3rd and 4th failure. */
export const AUTO_PROFORMA_RETRY_MINUTES: readonly number[] = [1, 5, 15, 60];
/** The contacts a quotation remembers it was emailed to. */
export const QUOTATION_SENT_TO_MAX = 10;

/**
 * Online payment through the gateway (plan 19b, 5.7). The minimum is set a
 * little above the gateway's own so a settlement-currency rule never refuses a
 * session we already took money for. Other currencies cannot be paid online.
 */
export const ONLINE_PAYMENT_MINIMUM: Readonly<Record<string, string>> = {
  AED: '2.00',
  USD: '1.00',
};
/** The gateway refuses more than 8 digits of minor units. */
export const ONLINE_PAYMENT_MAX_MINOR = 99_999_999;
/** A checkout we sent a client to ends by itself after this long. */
export const ONLINE_PAYMENT_SESSION_MS = 60 * 60 * 1000;
/** An open checkout with less than this left is closed and replaced. */
export const ONLINE_PAYMENT_RESUME_MIN_MS = 2 * 60 * 1000;
/** A row that never got a session after this long was left by a crash. */
export const ONLINE_PAYMENT_STALE_MS = 5 * 60 * 1000;
export const ONLINE_PAYMENT_RECONCILE_FIRST_RUN_MS = 60_000;
export const ONLINE_PAYMENT_RECONCILE_INTERVAL_MS = 5 * 60 * 1000;
export const ONLINE_PAYMENT_RECONCILE_BATCH = 50;
export const ONLINE_PAYMENT_RECHECK_OPEN_MS = 5 * 60 * 1000;
export const ONLINE_PAYMENT_RECHECK_PROCESSING_MS = 60 * 60 * 1000;
export const ONLINE_PAYMENT_PROCESSING_MAX_DAYS = 14;
/** Short network limits for the gateway client, so a request never hangs for a minute. */
export const PAYMENT_GATEWAY_TIMEOUT_MS = 10_000;
export const PAYMENT_GATEWAY_MAX_RETRIES = 1;

/** Billing periods, payments and tax invoices (plan 22, 5.18). */
export const BILLING_CYCLE_LEAD_DAYS = 30;
export const BILLING_CYCLES_PER_RUN_MAX = 24;
export const BILLING_JOB_FIRST_RUN_MS = 30_000;
export const BILLING_JOB_INTERVAL_MS = 3_600_000;
export const BILLING_JOB_BATCH = 50;
export const PAYMENT_REFERENCE_MAX = 100;
export const PAYMENT_NOTE_MAX = 500;
export const VOID_REASON_MAX = 500;
export const TAX_INVOICE_NUMBER_MAX = 50;
export const TAX_INVOICE_SEND_TO_MAX = 10;
export const BILLING_FILE_MAX_BYTES = ATTACHMENT_MAX_BYTES;

/** Client services and service work (plan 24, 5.15). */
export const SERVICE_CYCLE_LEAD_DAYS = 30;
export const SERVICE_CYCLES_PER_RUN_MAX = 24;
export const SERVICE_JOB_FIRST_RUN_MS = 45_000;
export const SERVICE_JOB_INTERVAL_MS = 3_600_000;
export const SERVICE_JOB_BATCH = 50;
export const SERVICE_BOARD_DONE_DAYS = 30;
export const SERVICE_NOTE_MAX = 2000;
export const SERVICE_REFERENCE_MAX = 100;
export const SERVICE_REASON_MAX = 500;
export const SERVICE_DUE_MONTHS_MAX = 12;
export const SERVICE_DUE_DAYS_MAX = 365;
/** The board's per-column page sizes, as the deals board. */
export const SERVICE_BOARD_LIMITS = [25, 50, 100] as const;
/** The furthest ahead a service may be given an end date. */
export const SERVICE_END_MAX_DAYS_AHEAD = 365;
/** Modules a person can be picked for: every handover entity and client services. */
export const ASSIGNEE_MODULES = [
  ...HANDOVER_ENTITIES,
  'CLIENT_SERVICES',
] as const;
export type AssigneeModule = (typeof ASSIGNEE_MODULES)[number];
/** Most old-frequency periods a frequency change makes to close the gap before its start date. */
export const SERVICE_GAP_CYCLES_MAX = 120;

/** Dashboard (plan 26): "soon" means today and the next this many days. */
export const DASHBOARD_SOON_DAYS = 7;

/** Dashboard (plan 26 A2): rows in each short list. */
export const DASHBOARD_ROWS = 5;
/** Dashboard (plan 26 A2): months in the money chart, this month included. */
export const DASHBOARD_MONEY_MONTHS = 12;
/** Dashboard (plan 26 A2): the funnel's fixed periods. */
export const DASHBOARD_FUNNEL_PERIODS = [
  'THIS_MONTH',
  'LAST_MONTH',
  'LAST_3_MONTHS',
] as const;
export type DashboardFunnelPeriod = (typeof DASHBOARD_FUNNEL_PERIODS)[number];

/** Dashboard (plan 26 A2.11): periods of the money rankings. */
export const DASHBOARD_RANK_PERIODS = ['THIS_QUARTER', 'THIS_YEAR'] as const;
export type DashboardRankPeriod = (typeof DASHBOARD_RANK_PERIODS)[number];
/** Dashboard (plan 26 A2.11): most rows in a ranking. */
export const DASHBOARD_RANK_ROWS = 10;
/** Dashboard (plan 26 A2.11): most staff rows in the follow-ups table. */
export const DASHBOARD_STAFF_ROWS = 50;

/** Reports (plan 26 B.5.6). */
export const REPORT_MAX_DAYS = 366;
/** The most pieces of service work a report reads in one period. */
export const REPORT_ROW_CAP = 20_000;
export const REPORT_RANK_ROWS = 10;
export const REPORT_OWING_ROWS = 20;
/** Most staff or person rows in a report table. */
export const REPORT_STAFF_ROWS = 50;
/** The outcomes of service work due in a period (the list's `outcomes` filter). */
export const SERVICE_OUTCOMES = [
  'ON_TIME',
  'DONE_LATE',
  'SKIPPED',
  'OPEN',
  'LATE_NOW',
] as const;
export type ServiceOutcome = (typeof SERVICE_OUTCOMES)[number];
/** Receivables ageing buckets, in order. */
export const AGEING_BUCKETS = [
  'NOT_DUE',
  'LATE_1_30',
  'LATE_31_60',
  'LATE_61_90',
  'LATE_OVER_90',
] as const;
export type AgeingBucket = (typeof AGEING_BUCKETS)[number];

/** Global search (plan 27, Part A). */
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 120;
export const SEARCH_DEFAULT_LIMIT = 5;
export const SEARCH_GROUP_MAX_LIMIT = 10;
export const SEARCH_CANDIDATES = 20;

/** Export (plan 27, Part B and B2). */
export const EXPORT_FORMATS = ['csv', 'xlsx'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export const EXPORT_MAX_ROWS = 10_000;
export const EXPORT_PAGE_SIZE = 1_000;
export const EXPORT_TX_TIMEOUT_MS = 30_000;
export const EXPORT_MAX_IDS = 100;
export const EXPORT_MAX_COLUMNS = 60;
export const EXPORT_XLSX_TEXT_MAX = 32_767;

/** Import (plan 27, Part C and C2). */
export const IMPORT_MAX_ROWS = 5_000;
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_COLUMNS = 100;
export const IMPORT_BATCH_SIZE = 200;
export const IMPORT_ERRORS_MAX = 200;
export const IMPORT_PREVIEW_TTL_HOURS = 24;
/** A check nobody started keeps its file a little longer than it stays valid. */
export const IMPORT_PREVIEW_CLEANUP_HOURS = 25;
export const IMPORT_FIRST_RUN_MS = 20_000;
export const IMPORT_POLL_INTERVAL_MS = 5_000;
/** Longer than a batch transaction may run (`IMPORT_TX_OPTIONS`), so a lease never ends mid-batch. */
export const IMPORT_LEASE_MS = 300_000;
export const IMPORT_MAX_ATTEMPTS = 3;
/** A csv-parse record bigger than this is refused. */
export const IMPORT_MAX_RECORD_BYTES = 64 * 1024;
/** One import batch of 200 rows is one transaction (plan 27, 5.10). */
export const IMPORT_TX_OPTIONS = { maxWait: 5_000, timeout: 120_000 } as const;
/** An uploaded .xlsx may open to at most this much XML (a zip bomb guard). */
export const IMPORT_MAX_UNZIPPED_BYTES = 40 * 1024 * 1024;
export const IMPORT_MAX_ZIP_ENTRIES = 500;

/** Audit log viewer (plan 27, 5.17). */
export const AUDIT_LOG_MAX_LIMIT = 100;
export const AUDIT_LOG_RANGE_MAX_DAYS = 366;
export const AUDIT_LOG_DEFAULT_DAYS = 30;

/** Meta lead ads (plan 28, 5.15). */
// Pin the newest version in Meta's changelog on the build day (plan 28, Q17).
export const META_GRAPH_VERSION = 'v26.0';
export const META_HTTP_TIMEOUT_MS = 10_000;
export const META_OAUTH_STATE_TTL_MS = 10 * 60_000;
export const META_INTAKE_FIRST_RUN_MS = 20_000;
export const META_INTAKE_POLL_MS = 15_000;
export const META_INTAKE_BATCH = 20;
export const META_INTAKE_LEASE_MS = 2 * 60_000;
export const META_INTAKE_MAX_ATTEMPTS = 8;
export const META_INTAKE_BACKOFF_MAX_MS = 60 * 60_000;
export const META_IGNORED_RETENTION_DAYS = 30;
export const META_HEALTH_INTERVAL_MS = 6 * 60 * 60_000;
export const META_DATA_ACCESS_WARN_DAYS = 14;
export const META_PAGES_MAX = 100;
export const META_FORMS_PER_PAGE_MAX = 200;
export const META_BACKFILL_MAX_DAYS = 90;
export const META_BACKFILL_PAGE_SIZE = 100;
export const META_BACKFILL_MAX_LEADS = 5_000;
export const META_WEBHOOK_MAX_CHANGES = 1_000;
/** Part A housekeeping and notices. */
export const META_HOUSEKEEPING_INTERVAL_MS = 60 * 60_000;
export const META_ADMIN_NOTICE_MAX = 20;

/** Profile pictures and email signatures (plan 28d, 5.8). */
export const AVATAR_UPLOAD_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_UPLOAD_MAX_PIXELS = 4096;
export const AVATAR_SIDE_PX = 256;
export const AVATAR_WEBP_QUALITY = 0.86;
/** The DB CHECK `UserAvatar_size_check`: the processed square, in bytes. */
export const AVATAR_STORED_MAX_BYTES = 262144;
export const EMAIL_SIGNATURE_MAX_LENGTH = 500;
export const EMAIL_SIGNATURE_MAX_LINES = 8;
