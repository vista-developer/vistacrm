/**
 * The state of the public legal texts (feature 28, plan sections 5.17 and 9 Q19 to Q25). Approving
 * them is a code change by the developer after the firm or its adviser has signed off: set the
 * status to "APPROVED", fill in the effective date, and the draft banner goes away.
 */
export type LegalTextStatus = "DRAFT" | "APPROVED";

export const LEGAL_TEXT_STATUS: LegalTextStatus = "DRAFT";

/** "YYYY-MM-DD" once approved; null while the text is a draft. */
export const LEGAL_EFFECTIVE_DATE: string | null = null;

/** The Emirate whose courts decide disputes (Q22). The firm's adviser confirms it with the text. */
export const LEGAL_GOVERNING_EMIRATE = "Ajman";

/** Where the server is hosted (Q25). Null until the firm knows; the privacy policy then says so. */
export const LEGAL_HOSTING_COUNTRY: string | null = "India";

export const isLegalDraft = (): boolean => LEGAL_TEXT_STATUS === "DRAFT";
