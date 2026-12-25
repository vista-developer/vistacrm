/**
 * The seam to Meta's Graph API (plan 28, 4.5). Services use this interface, so
 * tests and a later SDK swap never touch them (extensibility rule 4).
 */
export const META_GRAPH = Symbol('META_GRAPH');

export type MetaGraphErrorKind =
  | 'TOKEN_INVALID'
  | 'APP_REMOVED'
  | 'PERMISSION'
  | 'LEADS_ACCESS'
  | 'RATE_LIMIT'
  | 'NOT_FOUND'
  | 'TEMPORARY'
  | 'OTHER';

/**
 * A Graph failure. Only the numbers and the kind are kept: Meta's message can
 * quote the person's data and its trace id pairs with a token.
 */
export class MetaGraphError extends Error {
  constructor(
    readonly kind: MetaGraphErrorKind,
    readonly httpStatus: number | null,
    readonly code: number | null,
    readonly subcode: number | null,
  ) {
    super(`Meta Graph error kind=${kind}`);
    this.name = 'MetaGraphError';
  }

  /** A short code for `MetaLeadEvent.lastErrorCode` and logs. */
  get shortCode(): string {
    if (this.code !== null) return `GRAPH_${this.code}`;
    return this.kind === 'TEMPORARY' ? 'HTTP_TIMEOUT' : 'GRAPH_ERROR';
  }
}

export type MetaPermissionState = {
  permission: string;
  status: string;
};

/** A Page the connected account manages, with its access key. */
export type MetaPageRecord = {
  id: string;
  name: string;
  accessToken: string | null;
  businessId: string | null;
  businessName: string | null;
};

export type MetaBusinessRecord = { id: string; name: string };

export type MetaQuestionRecord = { key: string; label: string; type: string };

export type MetaFormRecord = {
  id: string;
  name: string;
  status: string;
  locale: string | null;
  questions: MetaQuestionRecord[];
};

export type MetaFieldDatum = { name: string; values: string[] };

export type MetaLeadRecord = {
  id: string;
  createdTime: Date | null;
  formId: string | null;
  adId: string | null;
  adsetId: string | null;
  campaignId: string | null;
  isOrganic: boolean | null;
  /** "fb", "ig" or null. */
  platform: string | null;
  fieldData: MetaFieldDatum[];
};

export type MetaTokenFacts = {
  isValid: boolean;
  expiresAt: Date | null;
  dataAccessExpiresAt: Date | null;
  scopes: string[];
};

export interface MetaGraph {
  /** The address the browser opens to sign in with Facebook. */
  dialogUrl(state: string, redirectUri: string): string;
  /** Code from the dialog to a long-lived user token. */
  exchangeCode(code: string, redirectUri: string): Promise<string>;
  me(token: string): Promise<{ id: string; name: string }>;
  permissions(token: string): Promise<MetaPermissionState[]>;
  /** Pages the account manages itself. */
  accounts(token: string): Promise<MetaPageRecord[]>;
  businesses(token: string): Promise<MetaBusinessRecord[]>;
  ownedPages(
    token: string,
    business: MetaBusinessRecord,
  ): Promise<MetaPageRecord[]>;
  debugToken(token: string): Promise<MetaTokenFacts>;
  subscribePage(pageId: string, pageToken: string): Promise<void>;
  unsubscribePage(pageId: string, pageToken: string): Promise<void>;
  forms(pageId: string, pageToken: string): Promise<MetaFormRecord[]>;
  lead(leadgenId: string, pageToken: string): Promise<MetaLeadRecord>;
}
