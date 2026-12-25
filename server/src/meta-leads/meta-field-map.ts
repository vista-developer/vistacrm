import {
  INTAKE_ANSWERS_MAX,
  LEAD_REQUIREMENT_MAX_LENGTH,
} from '../common/constants';
import type { IntakeAnswerInput } from '../leads/lead-intake';
import { MetaFieldTarget } from '../generated/prisma/client';
import type { MetaFieldDatum } from './meta-graph';

export type MetaQuestion = { key: string; label: string; type: string };
export type MetaFieldMapItem = { key: string; target: MetaFieldTarget };

/** Targets that can be used for one question only. */
const SINGLE_TARGETS: readonly MetaFieldTarget[] = [
  MetaFieldTarget.NAME,
  MetaFieldTarget.FIRST_NAME,
  MetaFieldTarget.LAST_NAME,
  MetaFieldTarget.EMAIL,
  MetaFieldTarget.PHONE,
  MetaFieldTarget.COMPANY_NAME,
  MetaFieldTarget.JOB_TITLE,
];

const TARGET_WORDS: Record<MetaFieldTarget, string> = {
  NAME: 'full name',
  FIRST_NAME: 'first name',
  LAST_NAME: 'last name',
  EMAIL: 'email',
  PHONE: 'phone',
  COMPANY_NAME: 'company',
  JOB_TITLE: 'job title',
  REQUIREMENT: 'What they need',
  IGNORE: "don't keep",
};

/** Meta's question type to the lead field it normally fills (plan 28, 5.9). */
function targetOfType(type: string): MetaFieldTarget {
  switch (type) {
    case 'FULL_NAME':
      return MetaFieldTarget.NAME;
    case 'FIRST_NAME':
      return MetaFieldTarget.FIRST_NAME;
    case 'LAST_NAME':
      return MetaFieldTarget.LAST_NAME;
    case 'EMAIL':
    case 'WORK_EMAIL':
      return MetaFieldTarget.EMAIL;
    case 'PHONE':
    case 'WORK_PHONE_NUMBER':
      return MetaFieldTarget.PHONE;
    case 'COMPANY_NAME':
      return MetaFieldTarget.COMPANY_NAME;
    case 'JOB_TITLE':
      return MetaFieldTarget.JOB_TITLE;
    default:
      return MetaFieldTarget.REQUIREMENT;
  }
}

/**
 * The default mapping of a form's questions: by type, the first of each lead
 * field wins and a later one goes to What they need. A full name beside a first
 * or last name keeps the full name only. Pure.
 */
export function defaultFieldMap(
  questions: readonly MetaQuestion[],
): MetaFieldMapItem[] {
  const used = new Set<MetaFieldTarget>();
  const hasFull = questions.some((q) => targetOfType(q.type) === 'NAME');
  return questions.map((question) => {
    let target = targetOfType(question.type);
    const clashes =
      SINGLE_TARGETS.includes(target) &&
      (used.has(target) ||
        (hasFull && (target === 'FIRST_NAME' || target === 'LAST_NAME')));
    if (clashes) target = MetaFieldTarget.REQUIREMENT;
    if (SINGLE_TARGETS.includes(target)) used.add(target);
    return { key: question.key, target };
  });
}

/**
 * Keeps what staff chose for questions that are still on the form, gives new
 * questions their default and drops removed ones. Order follows the questions.
 */
export function mergeFieldMap(
  questions: readonly MetaQuestion[],
  existing: readonly MetaFieldMapItem[],
): MetaFieldMapItem[] {
  const chosen = new Map(existing.map((item) => [item.key, item.target]));
  const defaults = defaultFieldMap(questions);
  return defaults.map((item) => ({
    key: item.key,
    target: chosen.get(item.key) ?? item.target,
  }));
}

/**
 * What staff sent plus a default for every question they left out, so the
 * client may send only its changes. A default that would use a single-use
 * target twice becomes What they need. Order follows the questions.
 */
export function completeFieldMap(
  questions: readonly MetaQuestion[],
  sent: readonly MetaFieldMapItem[],
): MetaFieldMapItem[] {
  const chosen = new Map(sent.map((item) => [item.key, item.target]));
  const used = new Set(
    [...chosen.values()].filter((target) => SINGLE_TARGETS.includes(target)),
  );
  const defaults = defaultFieldMap(questions);
  return defaults.map((item) => {
    const picked = chosen.get(item.key);
    if (picked !== undefined) return { key: item.key, target: picked };
    const clash = SINGLE_TARGETS.includes(item.target) && used.has(item.target);
    return {
      key: item.key,
      target: clash ? MetaFieldTarget.REQUIREMENT : item.target,
    };
  });
}

/** Stored JSON back to the typed list; anything malformed is dropped. */
export function readFieldMap(value: unknown): MetaFieldMapItem[] {
  if (!Array.isArray(value)) return [];
  const targets = Object.values(MetaFieldTarget) as string[];
  const out: MetaFieldMapItem[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== 'object' || item === null) continue;
    const { key, target } = item as Record<string, unknown>;
    if (typeof key === 'string' && typeof target === 'string') {
      if (targets.includes(target)) {
        out.push({ key, target: target as MetaFieldTarget });
      }
    }
  }
  return out;
}

export function readQuestions(value: unknown): MetaQuestion[] {
  if (!Array.isArray(value)) return [];
  const out: MetaQuestion[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== 'object' || item === null) continue;
    const { key, label, type } = item as Record<string, unknown>;
    if (typeof key === 'string') {
      out.push({
        key,
        label: typeof label === 'string' ? label : key,
        type: typeof type === 'string' ? type : 'CUSTOM',
      });
    }
  }
  return out;
}

/**
 * The rules of plan 28, 5.8 for a whole mapping, in plain words. Null when it
 * is fine. `enabling` adds "map at least a name, email or phone".
 */
export function fieldMapProblem(
  map: readonly MetaFieldMapItem[],
  enabling: boolean,
): string | null {
  for (const target of SINGLE_TARGETS) {
    if (map.filter((item) => item.target === target).length > 1) {
      return `Only one question can go to ${TARGET_WORDS[target]}`;
    }
  }
  const has = (target: MetaFieldTarget): boolean =>
    map.some((item) => item.target === target);
  if (has('NAME') && (has('FIRST_NAME') || has('LAST_NAME'))) {
    return 'Use full name or first and last name, not both';
  }
  if (
    enabling &&
    !(has('NAME') || has('FIRST_NAME') || has('EMAIL') || has('PHONE'))
  ) {
    return 'Map at least a name, email or phone';
  }
  return null;
}

/** `what_service_do_you_need` to "What service do you need". */
export function wordsOfKey(key: string): string {
  const words = key
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return words === '' ? key : words.charAt(0).toUpperCase() + words.slice(1);
}

/** Meta's testing tool fills every answer with `<test lead: dummy data for …>`. */
export function isTestLead(fieldData: readonly MetaFieldDatum[]): boolean {
  const values = fieldData
    .flatMap((datum) => datum.values)
    .map((value) => value.trim())
    .filter((value) => value !== '');
  return (
    values.length > 0 &&
    values.every((value) => value.toLowerCase().startsWith('<test lead'))
  );
}

export type MappedLead = {
  name: string;
  email: string | null;
  phone: string | null;
  companyName: string | null;
  jobTitle: string | null;
  requirement: string | null;
  /** Only when the What they need text was cut: the same answers in full. */
  answers: IntakeAnswerInput[];
};

/** The text of the What they need field, cut at 1,999 characters plus an ellipsis. */
export function cutRequirement(lines: readonly string[]): {
  text: string | null;
  cut: boolean;
} {
  const full = lines.join('\n');
  if (full === '') return { text: null, cut: false };
  if (full.length <= LEAD_REQUIREMENT_MAX_LENGTH) {
    return { text: full, cut: false };
  }
  const room = LEAD_REQUIREMENT_MAX_LENGTH - 1;
  const head = full.slice(0, room);
  // Whole lines when the next one does not fit.
  const atLineEnd = full.charAt(room) === '\n';
  const lastBreak = head.lastIndexOf('\n');
  const body = atLineEnd || lastBreak <= 0 ? head : head.slice(0, lastBreak);
  return { text: `${body}…`, cut: true };
}

type Joined = { label: string; value: string };

/**
 * Applies a form's mapping to one lead's answers (plan 28, 5.9). Pure.
 * `fallbackName` is "Facebook lead" or "Instagram lead".
 */
export function applyFieldMap(input: {
  questions: readonly MetaQuestion[];
  fieldMap: readonly MetaFieldMapItem[];
  fieldData: readonly MetaFieldDatum[];
  fallbackName: string;
}): MappedLead {
  const target = new Map(input.fieldMap.map((item) => [item.key, item.target]));
  const labelOf = new Map(input.questions.map((q) => [q.key, q.label]));
  const answers = new Map<string, string>();
  for (const datum of input.fieldData) {
    const value = datum.values
      .map((part) => part.trim())
      .filter((part) => part !== '')
      .join(', ');
    if (value !== '' && !answers.has(datum.name))
      answers.set(datum.name, value);
  }

  const first = (wanted: MetaFieldTarget): string | null => {
    for (const question of input.questions) {
      if (target.get(question.key) !== wanted) continue;
      const value = answers.get(question.key);
      if (value !== undefined) return value;
    }
    return null;
  };

  // Form order first, then keys the form no longer lists, in answer order.
  const known = input.questions.map((q) => q.key);
  const order = [
    ...known,
    ...[...answers.keys()].filter((key) => !known.includes(key)),
  ];
  const lines: Joined[] = [];
  for (const key of order) {
    const value = answers.get(key);
    if (value === undefined) continue;
    // A key the stored form does not know goes to What they need.
    const where = target.get(key) ?? MetaFieldTarget.REQUIREMENT;
    if (where !== MetaFieldTarget.REQUIREMENT) continue;
    lines.push({ label: labelOf.get(key) ?? wordsOfKey(key), value });
  }

  const fullName = first(MetaFieldTarget.NAME);
  const joined = [
    first(MetaFieldTarget.FIRST_NAME),
    first(MetaFieldTarget.LAST_NAME),
  ]
    .filter((part): part is string => part !== null)
    .join(' ');
  const email = first(MetaFieldTarget.EMAIL);
  const phone = first(MetaFieldTarget.PHONE);
  const name =
    fullName ??
    (joined !== '' ? joined : (email ?? phone ?? input.fallbackName));

  const requirement = cutRequirement(
    lines.map((line) => `${line.label}: ${line.value}`),
  );
  return {
    name,
    email,
    phone,
    companyName: first(MetaFieldTarget.COMPANY_NAME),
    jobTitle: first(MetaFieldTarget.JOB_TITLE),
    requirement: requirement.text,
    answers: requirement.cut
      ? lines
          .slice(0, INTAKE_ANSWERS_MAX)
          .map((line) => ({ question: line.label, answer: line.value }))
      : [],
  };
}
