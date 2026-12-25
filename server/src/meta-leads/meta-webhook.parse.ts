import { META_WEBHOOK_MAX_CHANGES } from '../common/constants';

/** One `leadgen` change, narrowed to the fields we use (plan 28, 4.4). */
export type LeadgenChange = {
  leadgenId: string;
  pageId: string;
  formId: string;
  adId: string | null;
  /** Meta calls the ad set `adgroup_id` here. */
  adsetId: string | null;
  createdAt: Date | null;
};

export type ParsedWebhook =
  { ok: true; changes: LeadgenChange[] } | { ok: false };

const ID = /^\d{1,32}$/;

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function id(value: unknown): string | null {
  const text = typeof value === 'number' ? String(value) : value;
  return typeof text === 'string' && ID.test(text) ? text : null;
}

/**
 * Keeps only `entry[].changes[]` with `field === "leadgen"` and numeric ids.
 * Not JSON, not `object: "page"`, or more than 1,000 changes: not ok. Unknown
 * fields are ignored. Pure; the caller has already checked the signature.
 */
/** Unix seconds to a date; null for anything invalid or absurd (before 2010, or a day ahead). */
export function dateOfCreatedTime(value: unknown): Date | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  const date = new Date(value * 1000);
  const time = date.getTime();
  if (!Number.isFinite(time)) return null;
  if (time < Date.UTC(2010, 0, 1)) return null;
  if (time > Date.now() + 24 * 60 * 60_000) return null;
  return date;
}

export function parseWebhook(raw: Buffer): ParsedWebhook {
  let body: unknown;
  try {
    body = JSON.parse(raw.toString('utf8'));
  } catch {
    return { ok: false };
  }
  const root = record(body);
  if (root === null || root.object !== 'page' || !Array.isArray(root.entry)) {
    return { ok: false };
  }
  const changes: LeadgenChange[] = [];
  let seen = 0;
  for (const entry of root.entry as unknown[]) {
    const item = record(entry);
    if (item === null || !Array.isArray(item.changes)) continue;
    for (const raw of item.changes as unknown[]) {
      const change = record(raw);
      if (change === null || change.field !== 'leadgen') continue;
      seen += 1;
      if (seen > META_WEBHOOK_MAX_CHANGES) return { ok: false };
      const value = record(change.value);
      if (value === null) continue;
      const leadgenId = id(value.leadgen_id);
      const pageId = id(value.page_id);
      const formId = id(value.form_id);
      if (leadgenId === null || pageId === null || formId === null) continue;
      const created = dateOfCreatedTime(value.created_time);
      changes.push({
        leadgenId,
        pageId,
        formId,
        adId: id(value.ad_id),
        adsetId: id(value.adgroup_id),
        createdAt: created,
      });
    }
  }
  return { ok: true, changes };
}
