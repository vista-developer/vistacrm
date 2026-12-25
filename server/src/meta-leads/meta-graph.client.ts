import { createHmac } from 'node:crypto';
import {
  META_FORMS_PER_PAGE_MAX,
  META_GRAPH_VERSION,
  META_HTTP_TIMEOUT_MS,
  META_PAGES_MAX,
} from '../common/constants';
import type { MetaConfig } from '../common/config/env';
import {
  MetaGraphError,
  type MetaBusinessRecord,
  type MetaFieldDatum,
  type MetaFormRecord,
  type MetaGraph,
  type MetaGraphErrorKind,
  type MetaLeadRecord,
  type MetaPageRecord,
  type MetaPermissionState,
  type MetaQuestionRecord,
  type MetaTokenFacts,
} from './meta-graph';

const GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;
const DIALOG_BASE = `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`;
const PAGE_SIZE = '100';

/** Graph error codes (plan 28, 4.5). */
const RATE_LIMIT_CODES: readonly number[] = [4, 17, 32, 613, 80001];
const TEMPORARY_CODES: readonly number[] = [1, 2];
/**
 * Code 200 subcodes that mean "this Page's Leads access does not include the
 * app". Verified against a real Page at build time (plan 28, 4.5); until then
 * the error maps to PERMISSION, which also needs a reconnect.
 */
export const LEADS_ACCESS_SUBCODES: readonly number[] = [];

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function numberOf(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return null;
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? (value as unknown[]) : [];
}

function dateOfUnix(value: unknown): Date | null {
  const seconds = numberOf(value);
  // Meta sends 0 for "never".
  return seconds === null || seconds <= 0 ? null : new Date(seconds * 1000);
}

/** The error kind of a Graph failure (plan 28, 4.5). Pure. */
export function graphErrorKind(
  httpStatus: number | null,
  code: number | null,
  subcode: number | null,
): MetaGraphErrorKind {
  if (code === 190 && subcode === 458) return 'APP_REMOVED';
  if (code === 190 || code === 102) return 'TOKEN_INVALID';
  if (
    code === 200 &&
    subcode !== null &&
    LEADS_ACCESS_SUBCODES.includes(subcode)
  ) {
    return 'LEADS_ACCESS';
  }
  if (code === 10 || (code !== null && code >= 200 && code <= 299)) {
    return 'PERMISSION';
  }
  if (code !== null && RATE_LIMIT_CODES.includes(code)) return 'RATE_LIMIT';
  if (code === 100 && subcode === 33) return 'NOT_FOUND';
  if (
    (code !== null && TEMPORARY_CODES.includes(code)) ||
    (httpStatus !== null && httpStatus >= 500)
  ) {
    return 'TEMPORARY';
  }
  return 'OTHER';
}

type Call = {
  method: 'GET' | 'POST' | 'DELETE';
  path: string;
  /** Sent in the Authorization header, with an appsecret_proof, never in the URL. */
  token?: string;
  /** For the calls Meta wants the secret on in the query (the two token exchanges). */
  query?: Record<string, string>;
  /** `{app-id}|{app-secret}` for debug_token. */
  appToken?: boolean;
};

/**
 * `fetch` against Graph. No retry here: the caller decides (the timer's back-off,
 * or a 502 for staff). Only codes and the kind are ever logged or kept.
 */
export class MetaGraphClient implements MetaGraph {
  constructor(private readonly config: MetaConfig | null) {}

  private need(): MetaConfig {
    if (this.config === null) {
      throw new MetaGraphError('OTHER', null, null, null);
    }
    return this.config;
  }

  dialogUrl(state: string, redirectUri: string): string {
    const config = this.need();
    const url = new URL(DIALOG_BASE);
    url.searchParams.set('client_id', config.appId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', state);
    url.searchParams.set('config_id', config.loginConfigId);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('override_default_response_type', 'true');
    return url.toString();
  }

  async exchangeCode(code: string, redirectUri: string): Promise<string> {
    const config = this.need();
    const short = await this.call({
      method: 'GET',
      path: '/oauth/access_token',
      query: {
        client_id: config.appId,
        client_secret: config.appSecret,
        redirect_uri: redirectUri,
        code,
      },
    });
    const shortToken = isRecord(short) ? text(short.access_token) : null;
    if (shortToken === null) throw new MetaGraphError('OTHER', 200, null, null);
    const long = await this.call({
      method: 'GET',
      path: '/oauth/access_token',
      query: {
        grant_type: 'fb_exchange_token',
        client_id: config.appId,
        client_secret: config.appSecret,
        fb_exchange_token: shortToken,
      },
    });
    const longToken = isRecord(long) ? text(long.access_token) : null;
    if (longToken === null) throw new MetaGraphError('OTHER', 200, null, null);
    return longToken;
  }

  async me(token: string): Promise<{ id: string; name: string }> {
    const body = await this.call({
      method: 'GET',
      path: '/me',
      token,
      query: { fields: 'id,name' },
    });
    const id = isRecord(body) ? text(body.id) : null;
    if (id === null) throw new MetaGraphError('OTHER', 200, null, null);
    return { id, name: isRecord(body) ? (text(body.name) ?? '') : '' };
  }

  async permissions(token: string): Promise<MetaPermissionState[]> {
    const body = await this.call({
      method: 'GET',
      path: '/me/permissions',
      token,
    });
    const out: MetaPermissionState[] = [];
    for (const item of listOf(isRecord(body) ? body.data : null)) {
      if (!isRecord(item)) continue;
      const permission = text(item.permission);
      const status = text(item.status);
      if (permission !== null && status !== null)
        out.push({ permission, status });
    }
    return out;
  }

  accounts(token: string): Promise<MetaPageRecord[]> {
    return this.paged(
      '/me/accounts',
      token,
      { fields: 'id,name,access_token,tasks' },
      META_PAGES_MAX,
      (item) => this.toPage(item, null),
    );
  }

  businesses(token: string): Promise<MetaBusinessRecord[]> {
    return this.paged(
      '/me/businesses',
      token,
      { fields: 'id,name' },
      META_PAGES_MAX,
      (item) => {
        const id = text(item.id);
        return id === null ? null : { id, name: text(item.name) ?? '' };
      },
    );
  }

  ownedPages(
    token: string,
    business: MetaBusinessRecord,
  ): Promise<MetaPageRecord[]> {
    return this.paged(
      `/${encodeURIComponent(business.id)}/owned_pages`,
      token,
      { fields: 'id,name,access_token' },
      META_PAGES_MAX,
      (item) => this.toPage(item, business),
    );
  }

  async debugToken(token: string): Promise<MetaTokenFacts> {
    const config = this.need();
    // Meta requires input_token in the query for this call. The query is never logged.
    const body = await this.call({
      method: 'GET',
      path: '/debug_token',
      token: `${config.appId}|${config.appSecret}`,
      appToken: true,
      query: { input_token: token },
    });
    const data = isRecord(body) && isRecord(body.data) ? body.data : {};
    return {
      isValid: data.is_valid === true,
      expiresAt: dateOfUnix(data.expires_at),
      dataAccessExpiresAt: dateOfUnix(data.data_access_expires_at),
      scopes: listOf(data.scopes).filter(
        (scope): scope is string => typeof scope === 'string',
      ),
    };
  }

  async subscribePage(pageId: string, pageToken: string): Promise<void> {
    await this.call({
      method: 'POST',
      path: `/${encodeURIComponent(pageId)}/subscribed_apps`,
      token: pageToken,
      query: { subscribed_fields: 'leadgen' },
    });
  }

  async unsubscribePage(pageId: string, pageToken: string): Promise<void> {
    await this.call({
      method: 'DELETE',
      path: `/${encodeURIComponent(pageId)}/subscribed_apps`,
      token: pageToken,
    });
  }

  forms(pageId: string, pageToken: string): Promise<MetaFormRecord[]> {
    return this.paged(
      `/${encodeURIComponent(pageId)}/leadgen_forms`,
      pageToken,
      {
        fields: 'id,name,status,locale,questions{key,label,type},created_time',
      },
      META_FORMS_PER_PAGE_MAX,
      (item) => {
        const id = text(item.id);
        if (id === null) return null;
        const questions: MetaQuestionRecord[] = [];
        for (const q of listOf(item.questions)) {
          if (!isRecord(q)) continue;
          const key = text(q.key);
          if (key === null) continue;
          questions.push({
            key,
            label: text(q.label) ?? key,
            type: text(q.type) ?? 'CUSTOM',
          });
        }
        return {
          id,
          name: text(item.name) ?? id,
          status: text(item.status) ?? 'UNKNOWN',
          locale: text(item.locale),
          questions,
        };
      },
    );
  }

  async lead(leadgenId: string, pageToken: string): Promise<MetaLeadRecord> {
    const body = await this.call({
      method: 'GET',
      path: `/${encodeURIComponent(leadgenId)}`,
      token: pageToken,
      query: {
        fields:
          'id,created_time,form_id,ad_id,adset_id,campaign_id,is_organic,platform,field_data',
      },
    });
    if (!isRecord(body)) throw new MetaGraphError('OTHER', 200, null, null);
    const fieldData: MetaFieldDatum[] = [];
    for (const entry of listOf(body.field_data)) {
      if (!isRecord(entry)) continue;
      const name = text(entry.name);
      if (name === null) continue;
      fieldData.push({
        name,
        values: listOf(entry.values).filter(
          (value): value is string => typeof value === 'string',
        ),
      });
    }
    const created =
      typeof body.created_time === 'string'
        ? new Date(body.created_time)
        : null;
    return {
      id: text(body.id) ?? leadgenId,
      createdTime:
        created !== null && !Number.isNaN(created.getTime()) ? created : null,
      formId: text(body.form_id),
      adId: text(body.ad_id),
      adsetId: text(body.adset_id),
      campaignId: text(body.campaign_id),
      isOrganic: typeof body.is_organic === 'boolean' ? body.is_organic : null,
      platform: text(body.platform),
      fieldData,
    };
  }

  // --- plumbing ---------------------------------------------------------------

  private toPage(
    item: Json,
    business: MetaBusinessRecord | null,
  ): MetaPageRecord | null {
    const id = text(item.id);
    if (id === null) return null;
    return {
      id,
      name: text(item.name) ?? id,
      accessToken: text(item.access_token),
      businessId: business?.id ?? null,
      businessName: business?.name ?? null,
    };
  }

  /** Follows the paging cursor (not Meta's `next` address) until `max` rows. */
  private async paged<T>(
    path: string,
    token: string,
    query: Record<string, string>,
    max: number,
    parse: (item: Json) => T | null,
  ): Promise<T[]> {
    const out: T[] = [];
    let after: string | null = null;
    for (let guard = 0; guard < 50 && out.length < max; guard += 1) {
      const body: unknown = await this.call({
        method: 'GET',
        path,
        token,
        query: {
          ...query,
          limit: PAGE_SIZE,
          ...(after === null ? {} : { after }),
        },
      });
      if (!isRecord(body)) break;
      for (const item of listOf(body.data)) {
        if (!isRecord(item)) continue;
        const parsed = parse(item);
        if (parsed !== null) out.push(parsed);
        if (out.length >= max) break;
      }
      const paging = isRecord(body.paging) ? body.paging : null;
      const cursors =
        paging !== null && isRecord(paging.cursors) ? paging.cursors : null;
      const next = cursors === null ? null : text(cursors.after);
      if (paging === null || text(paging.next) === null || next === null) break;
      after = next;
    }
    return out;
  }

  private async call(call: Call): Promise<unknown> {
    const config = this.need();
    const url = new URL(`${GRAPH_BASE}${call.path}`);
    for (const [key, value] of Object.entries(call.query ?? {})) {
      url.searchParams.set(key, value);
    }
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (call.token !== undefined) {
      headers.Authorization = `Bearer ${call.token}`;
      if (call.appToken !== true) {
        url.searchParams.set(
          'appsecret_proof',
          createHmac('sha256', config.appSecret)
            .update(call.token)
            .digest('hex'),
        );
      }
    }
    let response: Response;
    try {
      response = await fetch(url, {
        method: call.method,
        headers,
        signal: AbortSignal.timeout(META_HTTP_TIMEOUT_MS),
      });
    } catch {
      throw new MetaGraphError('TEMPORARY', null, null, null);
    }
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    if (!response.ok) {
      const error = isRecord(body) && isRecord(body.error) ? body.error : null;
      const code = error === null ? null : numberOf(error.code);
      const subcode = error === null ? null : numberOf(error.error_subcode);
      throw new MetaGraphError(
        graphErrorKind(response.status, code, subcode),
        response.status,
        code,
        subcode,
      );
    }
    return body;
  }
}
