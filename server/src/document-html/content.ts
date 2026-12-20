/**
 * The content schema of quotation templates and of the quotations made from
 * them (plan 19a, 4.3 and 5.3). Pure: `parseTemplateContent` and
 * `parseBlocks` check untrusted JSON and return a cleaned copy, or the list of
 * problems with their paths. This file is the single source of the schema; the
 * DTO validators, the service and the seed all go through it.
 *
 * Editable text is plain text with three marks (`**bold**`, `==highlight==`,
 * `{placeholder}`); nothing here is HTML.
 */
import {
  BLOCK_HEADING_MAX,
  BLOCK_LABEL_MAX,
  BLOCK_LABELLED_ITEMS_MAX,
  BLOCK_LABELLED_TEXT_MAX,
  BLOCK_LIST_ITEMS_MAX,
  BLOCK_LIST_ITEM_MAX,
  BLOCK_NUMBERED_START_MAX,
  BLOCK_PARAGRAPH_MAX,
  BLOCK_TABLE_CELL_MAX,
  BLOCK_TABLE_COLUMNS_MAX,
  BLOCK_TABLE_COLUMN_MAX,
  BLOCK_TABLE_ROWS_MAX,
  QUOTATION_CONTENT_MAX_BYTES,
  QUOTATION_FIELD_MAX,
  QUOTATION_TEMPLATE_CONTENT_MAX_BYTES,
  TEMPLATE_BLOCKS_MAX,
  TEMPLATE_COVER_LABEL_MAX,
  TEMPLATE_CUSTOM_SECTIONS_MAX,
  TEMPLATE_DEFAULT_FIELD_MAX,
  TEMPLATE_FIXED_SECTION_BLOCKS_MAX,
  TEMPLATE_PACKAGES_MAX,
  TEMPLATE_SECTIONS_MAX,
  TEMPLATE_SECTION_TITLE_MAX,
} from '../common/constants';

export const SECTION_KINDS = [
  'COVER',
  'INTRO',
  'ABOUT',
  'CLIENTS',
  'SCOPE',
  'PRICING',
  'PACKAGES',
  'TERMS',
  'RESPONSIBILITIES',
  'SIGNATURE',
  'CUSTOM',
] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

export const TEMPLATE_IMAGE_SLOTS = [
  'cover',
  'watermark',
  'clientLogos',
  'footerStrip',
  'qrCode',
] as const;
export type TemplateImageSlot = (typeof TEMPLATE_IMAGE_SLOTS)[number];

/** Text with **bold**, ==highlight== and {placeholder} marks; never HTML. */
export type MarkedText = string;

export type TemplateBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: MarkedText }
  | { type: 'paragraph'; text: MarkedText }
  | { type: 'bullets'; items: MarkedText[] }
  | { type: 'numbered'; items: MarkedText[]; start: number }
  | { type: 'labelled'; items: { label: string; text: MarkedText }[] }
  | {
      type: 'table';
      columns: string[];
      rows: MarkedText[][];
      numbered: boolean;
    }
  | { type: 'pageBreak' };

export type TemplateSection = {
  /** v4 uuid, stable inside the template (keys, overrides). */
  id: string;
  kind: SectionKind;
  enabled: boolean;
  /** Null: the kind's default title. "": no heading. */
  title: string | null;
  newPage: boolean;
  blocks: TemplateBlock[];
  /** PACKAGES only, else []. */
  packageIds: string[];
};

export type CoverLabels = { submittedToLabel: string; serviceLabel: string };

export type TemplateContent = {
  schema: 1;
  cover: CoverLabels;
  defaults: { serviceTitle: string | null; contractPeriod: string | null };
  sections: TemplateSection[];
};

/** A catalog package as a quotation's PACKAGES section prints it. */
export type PackageSnapshot = {
  id: string;
  name: string;
  tagline: string | null;
  lines: { name: string; included: boolean; note: string | null }[];
  /** Price for the quotation's interval and currency, "1,200.00" style digits, or null. */
  price: string | null;
};

export type PricingStyle = 'SIMPLE' | 'DETAILED';

export type QuotationSection = TemplateSection & {
  packages?: PackageSnapshot[];
};

/** Stored on Quotation.content. */
export type QuotationContent = {
  schema: 1;
  template: {
    id: string | null;
    name: string;
    numberPrefix: string | null;
    primaryColor: string;
    accentColor: string;
    pricingStyle: PricingStyle;
    cover: CoverLabels;
  };
  fields: { serviceTitle: string | null; contractPeriod: string | null };
  sections: QuotationSection[];
  /** Written in send step A, read only for non-draft rendering. */
  frozen: null | {
    seller: {
      legalName: string;
      addressLines: string[];
      trn: string | null;
      phone: string | null;
      email: string | null;
      website: string | null;
      additionalPhones: string[];
    };
    client: { name: string; city: string | null; country: string | null };
    /** YYYY-MM-DD, company calendar. */
    issuedOn: string;
  };
};

export type ContentIssue = { path: string; message: string };
export type ParseResult<T> =
  { ok: true; value: T } | { ok: false; issues: ContentIssue[] };

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const HEX_COLOR = /^#[0-9A-F]{6}$/;

/** Sections that print a fixed part after their blocks: few blocks only. */
const FIXED_PART_KINDS: readonly SectionKind[] = [
  'PRICING',
  'PACKAGES',
  'CLIENTS',
  'SIGNATURE',
];

// --- text cleaning ---------------------------------------------------------------

/** CRLF to LF, tabs to spaces, other control characters removed, NFC. */
export function cleanText(raw: string): string {
  return (
    raw
      .replace(/\r\n?/g, '\n')
      .replace(/\t/g, ' ')
      // C0 except LF, DEL and C1, and the two Unicode line separators.
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028\u2029]/g, '')
      .normalize('NFC')
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function tooLong(max: number): string {
  return `Use ${max} characters or fewer`;
}

class Collector {
  readonly issues: ContentIssue[] = [];

  add(path: string, message: string): void {
    this.issues.push({ path, message });
  }

  /** The record, or null after an issue. Extra and missing keys are refused. */
  record(
    value: unknown,
    path: string,
    keys: readonly string[],
    optional: readonly string[] = [],
  ): Record<string, unknown> | null {
    if (!isRecord(value)) {
      this.add(path, 'Expected an object');
      return null;
    }
    let ok = true;
    for (const key of Object.keys(value)) {
      if (!keys.includes(key) && !optional.includes(key)) {
        this.add(`${path}.${key}`, 'This field is not allowed');
        ok = false;
      }
    }
    for (const key of keys) {
      if (!(key in value)) {
        this.add(`${path}.${key}`, 'This field is required');
        ok = false;
      }
    }
    return ok ? value : null;
  }

  /** Cleaned text of `min..max` characters; line breaks only when `multiline`. */
  text(
    value: unknown,
    path: string,
    min: number,
    max: number,
    multiline: boolean,
  ): string | null {
    if (typeof value !== 'string') {
      this.add(path, 'Enter text');
      return null;
    }
    const cleaned = cleanText(value);
    if (!multiline && cleaned.includes('\n')) {
      this.add(path, 'Remove the line breaks');
      return null;
    }
    if (cleaned.length > max) {
      this.add(path, tooLong(max));
      return null;
    }
    if (cleaned.length < min) {
      this.add(
        path,
        min === 1 ? 'Enter some text' : `Use at least ${min} characters`,
      );
      return null;
    }
    return cleaned;
  }

  array(
    value: unknown,
    path: string,
    min: number,
    max: number,
  ): unknown[] | null {
    if (!Array.isArray(value)) {
      this.add(path, 'Expected a list');
      return null;
    }
    if (value.length < min) {
      this.add(path, `Add at least ${min}`);
      return null;
    }
    if (value.length > max) {
      this.add(path, `Use ${max} or fewer`);
      return null;
    }
    return value as unknown[];
  }
}

// --- blocks ------------------------------------------------------------------------

function parseBlock(
  raw: unknown,
  path: string,
  c: Collector,
): TemplateBlock | null {
  if (!isRecord(raw)) {
    c.add(path, 'Expected an object');
    return null;
  }
  const type = raw['type'];
  switch (type) {
    case 'heading': {
      const r = c.record(raw, path, ['type', 'level', 'text']);
      if (r === null) return null;
      const level = r['level'];
      if (level !== 1 && level !== 2 && level !== 3) {
        c.add(`${path}.level`, 'Choose heading 1, 2 or 3');
        return null;
      }
      const text = c.text(
        r['text'],
        `${path}.text`,
        1,
        BLOCK_HEADING_MAX,
        false,
      );
      return text === null ? null : { type: 'heading', level, text };
    }
    case 'paragraph': {
      const r = c.record(raw, path, ['type', 'text']);
      if (r === null) return null;
      const text = c.text(
        r['text'],
        `${path}.text`,
        1,
        BLOCK_PARAGRAPH_MAX,
        true,
      );
      return text === null ? null : { type: 'paragraph', text };
    }
    case 'bullets':
    case 'numbered': {
      const numbered = type === 'numbered';
      const r = c.record(
        raw,
        path,
        numbered ? ['type', 'items', 'start'] : ['type', 'items'],
      );
      if (r === null) return null;
      const list = c.array(
        r['items'],
        `${path}.items`,
        1,
        BLOCK_LIST_ITEMS_MAX,
      );
      if (list === null) return null;
      const items: string[] = [];
      let ok = true;
      list.forEach((item, i) => {
        const text = c.text(
          item,
          `${path}.items[${i}]`,
          1,
          BLOCK_LIST_ITEM_MAX,
          true,
        );
        if (text === null) ok = false;
        else items.push(text);
      });
      if (!ok) return null;
      if (!numbered) return { type: 'bullets', items };
      const start = r['start'];
      if (
        typeof start !== 'number' ||
        !Number.isInteger(start) ||
        start < 1 ||
        start > BLOCK_NUMBERED_START_MAX
      ) {
        c.add(
          `${path}.start`,
          `Use a whole number from 1 to ${BLOCK_NUMBERED_START_MAX}`,
        );
        return null;
      }
      return { type: 'numbered', items, start };
    }
    case 'labelled': {
      const r = c.record(raw, path, ['type', 'items']);
      if (r === null) return null;
      const list = c.array(
        r['items'],
        `${path}.items`,
        1,
        BLOCK_LABELLED_ITEMS_MAX,
      );
      if (list === null) return null;
      const items: { label: string; text: string }[] = [];
      let ok = true;
      list.forEach((item, i) => {
        const base = `${path}.items[${i}]`;
        const entry = c.record(item, base, ['label', 'text']);
        if (entry === null) {
          ok = false;
          return;
        }
        const label = c.text(
          entry['label'],
          `${base}.label`,
          1,
          BLOCK_LABEL_MAX,
          false,
        );
        const text = c.text(
          entry['text'],
          `${base}.text`,
          0,
          BLOCK_LABELLED_TEXT_MAX,
          true,
        );
        if (label === null || text === null) ok = false;
        else items.push({ label, text });
      });
      return ok ? { type: 'labelled', items } : null;
    }
    case 'table': {
      const r = c.record(raw, path, ['type', 'columns', 'rows', 'numbered']);
      if (r === null) return null;
      if (typeof r['numbered'] !== 'boolean') {
        c.add(`${path}.numbered`, 'Choose yes or no');
        return null;
      }
      const cols = c.array(
        r['columns'],
        `${path}.columns`,
        1,
        BLOCK_TABLE_COLUMNS_MAX,
      );
      const rowList = c.array(
        r['rows'],
        `${path}.rows`,
        1,
        BLOCK_TABLE_ROWS_MAX,
      );
      if (cols === null || rowList === null) return null;
      const columns: string[] = [];
      let ok = true;
      cols.forEach((col, i) => {
        const text = c.text(
          col,
          `${path}.columns[${i}]`,
          0,
          BLOCK_TABLE_COLUMN_MAX,
          false,
        );
        if (text === null) ok = false;
        else columns.push(text);
      });
      const rows: string[][] = [];
      rowList.forEach((row, ri) => {
        const rowPath = `${path}.rows[${ri}]`;
        const cells = c.array(row, rowPath, cols.length, cols.length);
        if (cells === null) {
          ok = false;
          return;
        }
        const out: string[] = [];
        cells.forEach((cell, ci) => {
          const text = c.text(
            cell,
            `${rowPath}[${ci}]`,
            0,
            BLOCK_TABLE_CELL_MAX,
            true,
          );
          if (text === null) ok = false;
          else out.push(text);
        });
        rows.push(out);
      });
      return ok
        ? { type: 'table', columns, rows, numbered: r['numbered'] }
        : null;
    }
    case 'pageBreak': {
      const r = c.record(raw, path, ['type']);
      return r === null ? null : { type: 'pageBreak' };
    }
    default:
      c.add(`${path}.type`, 'Unknown block type');
      return null;
  }
}

function parseBlockList(
  raw: unknown,
  path: string,
  max: number,
  c: Collector,
): TemplateBlock[] | null {
  const list = c.array(raw, path, 0, max);
  if (list === null) return null;
  const blocks: TemplateBlock[] = [];
  let ok = true;
  list.forEach((entry, i) => {
    const block = parseBlock(entry, `${path}[${i}]`, c);
    if (block === null) ok = false;
    else blocks.push(block);
  });
  return ok ? blocks : null;
}

/** The blocks of one text section (a quotation's introduction, scope or terms). */
export function parseBlocks(
  value: unknown,
  path = 'blocks',
): ParseResult<TemplateBlock[]> {
  const c = new Collector();
  const blocks = parseBlockList(value, path, TEMPLATE_BLOCKS_MAX, c);
  if (blocks === null || c.issues.length > 0) {
    return { ok: false, issues: c.issues };
  }
  return { ok: true, value: blocks };
}

// --- sections and the whole content ----------------------------------------------------

function parseSection(
  raw: unknown,
  path: string,
  c: Collector,
  allowPackages: boolean,
): QuotationSection | null {
  const r = c.record(
    raw,
    path,
    ['id', 'kind', 'enabled', 'title', 'newPage', 'blocks', 'packageIds'],
    allowPackages ? ['packages'] : [],
  );
  if (r === null) return null;
  let ok = true;
  const id = r['id'];
  if (typeof id !== 'string' || !UUID_V4.test(id)) {
    c.add(`${path}.id`, 'Use a valid id');
    ok = false;
  }
  const kind = r['kind'];
  const kindOk = SECTION_KINDS.find((k) => k === kind);
  if (kindOk === undefined) {
    c.add(`${path}.kind`, 'Unknown section type');
    ok = false;
  }
  if (typeof r['enabled'] !== 'boolean') {
    c.add(`${path}.enabled`, 'Choose on or off');
    ok = false;
  }
  if (typeof r['newPage'] !== 'boolean') {
    c.add(`${path}.newPage`, 'Choose yes or no');
    ok = false;
  }
  let title: string | null = null;
  if (r['title'] !== null) {
    const parsed = c.text(
      r['title'],
      `${path}.title`,
      0,
      TEMPLATE_SECTION_TITLE_MAX,
      false,
    );
    if (parsed === null) ok = false;
    else title = parsed;
  }
  if (kindOk === 'COVER' && title !== null) {
    c.add(`${path}.title`, 'The cover has no title');
    ok = false;
  }
  const blockMax =
    kindOk !== undefined && FIXED_PART_KINDS.includes(kindOk)
      ? TEMPLATE_FIXED_SECTION_BLOCKS_MAX
      : kindOk === 'COVER'
        ? 0
        : TEMPLATE_BLOCKS_MAX;
  const blocks = parseBlockList(r['blocks'], `${path}.blocks`, blockMax, c);
  if (blocks === null) ok = false;

  let packageIds: string[] = [];
  const ids = c.array(
    r['packageIds'],
    `${path}.packageIds`,
    0,
    TEMPLATE_PACKAGES_MAX,
  );
  if (ids === null) ok = false;
  else {
    if (ids.length > 0 && kindOk !== 'PACKAGES') {
      c.add(`${path}.packageIds`, 'Only the packages section has packages');
      ok = false;
    }
    const seen = new Set<string>();
    for (const [i, entry] of ids.entries()) {
      if (typeof entry !== 'string' || !UUID_V4.test(entry)) {
        c.add(`${path}.packageIds[${i}]`, 'Use a valid id');
        ok = false;
      } else if (seen.has(entry)) {
        c.add(`${path}.packageIds[${i}]`, 'Choose each package once');
        ok = false;
      } else {
        seen.add(entry);
      }
    }
    packageIds = ids.filter((e): e is string => typeof e === 'string');
  }

  let packages: PackageSnapshot[] | undefined;
  if (allowPackages && 'packages' in r) {
    const parsed = parsePackageSnapshots(r['packages'], `${path}.packages`, c);
    if (parsed === null) ok = false;
    else packages = parsed;
  }
  if (
    !ok ||
    typeof id !== 'string' ||
    kindOk === undefined ||
    blocks === null ||
    typeof r['enabled'] !== 'boolean' ||
    typeof r['newPage'] !== 'boolean'
  ) {
    return null;
  }
  return {
    id,
    kind: kindOk,
    enabled: r['enabled'],
    title,
    newPage: r['newPage'],
    blocks,
    packageIds,
    ...(packages === undefined ? {} : { packages }),
  };
}

function parsePackageSnapshots(
  raw: unknown,
  path: string,
  c: Collector,
): PackageSnapshot[] | null {
  const list = c.array(raw, path, 0, TEMPLATE_PACKAGES_MAX);
  if (list === null) return null;
  const out: PackageSnapshot[] = [];
  let ok = true;
  list.forEach((entry, i) => {
    const base = `${path}[${i}]`;
    const r = c.record(entry, base, [
      'id',
      'name',
      'tagline',
      'lines',
      'price',
    ]);
    if (r === null) {
      ok = false;
      return;
    }
    const name = c.text(r['name'], `${base}.name`, 1, 200, false);
    const tagline =
      r['tagline'] === null
        ? null
        : c.text(r['tagline'], `${base}.tagline`, 0, 200, false);
    const price =
      r['price'] === null
        ? null
        : c.text(r['price'], `${base}.price`, 1, 40, false);
    const lines = c.array(r['lines'], `${base}.lines`, 0, 100);
    const id = r['id'];
    if (
      name === null ||
      lines === null ||
      typeof id !== 'string' ||
      (r['tagline'] !== null && tagline === null) ||
      (r['price'] !== null && price === null)
    ) {
      ok = false;
      return;
    }
    const parsedLines: PackageSnapshot['lines'] = [];
    for (const [li, line] of lines.entries()) {
      const lr = c.record(line, `${base}.lines[${li}]`, [
        'name',
        'included',
        'note',
      ]);
      if (lr === null || typeof lr['included'] !== 'boolean') {
        ok = false;
        continue;
      }
      const lname = c.text(
        lr['name'],
        `${base}.lines[${li}].name`,
        1,
        200,
        false,
      );
      const note =
        lr['note'] === null
          ? null
          : c.text(lr['note'], `${base}.lines[${li}].note`, 0, 200, false);
      if (lname === null || (lr['note'] !== null && note === null)) {
        ok = false;
        continue;
      }
      parsedLines.push({ name: lname, included: lr['included'], note });
    }
    out.push({ id, name, tagline, lines: parsedLines, price });
  });
  return ok ? out : null;
}

function checkSectionRules(
  sections: readonly TemplateSection[],
  path: string,
  c: Collector,
): void {
  const ids = new Set<string>();
  const counts = new Map<SectionKind, number>();
  sections.forEach((section, i) => {
    if (ids.has(section.id)) {
      c.add(`${path}[${i}].id`, 'Every section needs its own id');
    }
    ids.add(section.id);
    counts.set(section.kind, (counts.get(section.kind) ?? 0) + 1);
    if (section.kind === 'COVER' && i !== 0) {
      c.add(`${path}[${i}]`, 'The cover must be the first section');
    }
  });
  for (const [kind, count] of counts) {
    if (kind === 'CUSTOM') {
      if (count > TEMPLATE_CUSTOM_SECTIONS_MAX) {
        c.add(
          path,
          `Use ${TEMPLATE_CUSTOM_SECTIONS_MAX} custom sections or fewer`,
        );
      }
    } else if (count > 1) {
      c.add(path, `Use only one ${kind.toLowerCase()} section`);
    }
  }
  const pricing = sections.find((s) => s.kind === 'PRICING');
  if (pricing === undefined) {
    c.add(path, 'Every template needs the Costing and Structure section');
  } else if (!pricing.enabled) {
    c.add(
      `${path}[${sections.indexOf(pricing)}].enabled`,
      'Every quotation shows its prices',
    );
  }
}

function parseCoverLabels(
  raw: unknown,
  path: string,
  c: Collector,
): CoverLabels | null {
  const r = c.record(raw, path, ['submittedToLabel', 'serviceLabel']);
  if (r === null) return null;
  const submittedToLabel = c.text(
    r['submittedToLabel'],
    `${path}.submittedToLabel`,
    1,
    TEMPLATE_COVER_LABEL_MAX,
    false,
  );
  const serviceLabel = c.text(
    r['serviceLabel'],
    `${path}.serviceLabel`,
    1,
    TEMPLATE_COVER_LABEL_MAX,
    false,
  );
  return submittedToLabel === null || serviceLabel === null
    ? null
    : { submittedToLabel, serviceLabel };
}

function parseDefaults(
  raw: unknown,
  path: string,
  max: number,
  c: Collector,
): { serviceTitle: string | null; contractPeriod: string | null } | null {
  const r = c.record(raw, path, ['serviceTitle', 'contractPeriod']);
  if (r === null) return null;
  const pick = (
    key: 'serviceTitle' | 'contractPeriod',
  ): string | null | undefined => {
    if (r[key] === null) return null;
    const text = c.text(r[key], `${path}.${key}`, 1, max, false);
    return text === null ? undefined : text;
  };
  const serviceTitle = pick('serviceTitle');
  const contractPeriod = pick('contractPeriod');
  return serviceTitle === undefined || contractPeriod === undefined
    ? null
    : { serviceTitle, contractPeriod };
}

function sizeIssue(value: unknown, max: number, c: Collector): void {
  let bytes = 0;
  try {
    bytes = Buffer.byteLength(JSON.stringify(value) ?? '', 'utf8');
  } catch {
    c.add('content', 'This content cannot be saved');
    return;
  }
  if (bytes > max) {
    c.add(
      'content',
      `Use ${Math.floor(max / 1000)} kB of text or less in total`,
    );
  }
}

/** Checks and cleans a template's content. */
export function parseTemplateContent(
  value: unknown,
  path = 'content',
): ParseResult<TemplateContent> {
  const c = new Collector();
  const r = c.record(value, path, ['schema', 'cover', 'defaults', 'sections']);
  if (r === null) return { ok: false, issues: c.issues };
  if (r['schema'] !== 1) c.add(`${path}.schema`, 'Unsupported version');
  const cover = parseCoverLabels(r['cover'], `${path}.cover`, c);
  const defaults = parseDefaults(
    r['defaults'],
    `${path}.defaults`,
    TEMPLATE_DEFAULT_FIELD_MAX,
    c,
  );
  const list = c.array(
    r['sections'],
    `${path}.sections`,
    1,
    TEMPLATE_SECTIONS_MAX,
  );
  const sections: TemplateSection[] = [];
  if (list !== null) {
    list.forEach((entry, i) => {
      const section = parseSection(entry, `${path}.sections[${i}]`, c, false);
      if (section !== null) sections.push(section);
    });
    if (sections.length === list.length) {
      checkSectionRules(sections, `${path}.sections`, c);
    }
  }
  sizeIssue(value, QUOTATION_TEMPLATE_CONTENT_MAX_BYTES, c);
  if (c.issues.length > 0 || cover === null || defaults === null) {
    return { ok: false, issues: c.issues };
  }
  return { ok: true, value: { schema: 1, cover, defaults, sections } };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The stored `Quotation.content`. It was written by this code, so a failure
 * means damage: callers treat null as "no usable content". Colours are checked
 * again here, because they are written into CSS.
 */
export function readQuotationContent(value: unknown): QuotationContent | null {
  const c = new Collector();
  const r = c.record(value, 'content', [
    'schema',
    'template',
    'fields',
    'sections',
    'frozen',
  ]);
  if (r === null || r['schema'] !== 1) return null;
  const t = c.record(r['template'], 'content.template', [
    'id',
    'name',
    'numberPrefix',
    'primaryColor',
    'accentColor',
    'pricingStyle',
    'cover',
  ]);
  if (t === null) return null;
  const cover = parseCoverLabels(t['cover'], 'content.template.cover', c);
  const name = c.text(t['name'], 'content.template.name', 1, 100, false);
  const primary = t['primaryColor'];
  const accent = t['accentColor'];
  const style = t['pricingStyle'];
  const prefix = t['numberPrefix'];
  const templateId = t['id'];
  if (
    cover === null ||
    name === null ||
    typeof primary !== 'string' ||
    !HEX_COLOR.test(primary) ||
    typeof accent !== 'string' ||
    !HEX_COLOR.test(accent) ||
    (style !== 'SIMPLE' && style !== 'DETAILED') ||
    (prefix !== null &&
      (typeof prefix !== 'string' || !/^[A-Z0-9]{1,10}$/.test(prefix))) ||
    (templateId !== null &&
      (typeof templateId !== 'string' || !UUID_V4.test(templateId)))
  ) {
    return null;
  }
  const fields = parseDefaults(
    r['fields'],
    'content.fields',
    QUOTATION_FIELD_MAX,
    c,
  );
  const list = c.array(
    r['sections'],
    'content.sections',
    1,
    TEMPLATE_SECTIONS_MAX,
  );
  if (fields === null || list === null) return null;
  const sections: QuotationSection[] = [];
  for (const [i, entry] of list.entries()) {
    const section = parseSection(entry, `content.sections[${i}]`, c, true);
    if (section === null) return null;
    sections.push(section);
  }
  checkSectionRules(sections, 'content.sections', c);
  sizeIssue(value, QUOTATION_CONTENT_MAX_BYTES, c);

  let frozen: QuotationContent['frozen'] = null;
  if (r['frozen'] !== null) {
    const f = c.record(r['frozen'], 'content.frozen', [
      'seller',
      'client',
      'issuedOn',
    ]);
    if (f === null) return null;
    const s = c.record(f['seller'], 'content.frozen.seller', [
      'legalName',
      'addressLines',
      'trn',
      'phone',
      'email',
      'website',
      'additionalPhones',
    ]);
    const cl = c.record(f['client'], 'content.frozen.client', [
      'name',
      'city',
      'country',
    ]);
    if (
      s === null ||
      cl === null ||
      typeof f['issuedOn'] !== 'string' ||
      !DAY.test(f['issuedOn']) ||
      typeof s['legalName'] !== 'string' ||
      !Array.isArray(s['addressLines']) ||
      !s['addressLines'].every((x): x is string => typeof x === 'string') ||
      !Array.isArray(s['additionalPhones']) ||
      !s['additionalPhones'].every((x): x is string => typeof x === 'string') ||
      typeof cl['name'] !== 'string'
    ) {
      return null;
    }
    const optional = (v: unknown): string | null | undefined =>
      v === null ? null : typeof v === 'string' ? v : undefined;
    const trn = optional(s['trn']);
    const phone = optional(s['phone']);
    const email = optional(s['email']);
    const website = optional(s['website']);
    const city = optional(cl['city']);
    const country = optional(cl['country']);
    if (
      trn === undefined ||
      phone === undefined ||
      email === undefined ||
      website === undefined ||
      city === undefined ||
      country === undefined
    ) {
      return null;
    }
    frozen = {
      seller: {
        legalName: s['legalName'],
        addressLines: s['addressLines'],
        trn,
        phone,
        email,
        website,
        additionalPhones: s['additionalPhones'],
      },
      client: { name: cl['name'], city, country },
      issuedOn: f['issuedOn'],
    };
  }
  if (c.issues.length > 0) return null;
  return {
    schema: 1,
    template: {
      id: templateId,
      name,
      numberPrefix: prefix,
      primaryColor: primary,
      accentColor: accent,
      pricingStyle: style,
      cover,
    },
    fields,
    sections,
    frozen,
  };
}
