import {
  INTAKE_ANSWER_MAX_LENGTH,
  INTAKE_ANSWERS_MAX,
  INTAKE_QUESTION_MAX_LENGTH,
} from '../common/constants';
import type { IntakeAnswer } from './leads.types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Stored JSON to the typed list. Anything malformed is dropped, so bad data
 * can never break the page. Values are returned as stored, never rewritten.
 */
export function readIntakeAnswers(value: unknown): IntakeAnswer[] {
  if (!Array.isArray(value)) return [];
  const out: IntakeAnswer[] = [];
  for (const item of value as unknown[]) {
    if (!isRecord(item)) continue;
    const { question, answer } = item;
    if (typeof question !== 'string' || typeof answer !== 'string') continue;
    if (question.trim() === '' || answer.trim() === '') continue;
    out.push({ question, answer });
    if (out.length >= INTAKE_ANSWERS_MAX) break;
  }
  return out;
}

export type IntakeAnswerInput = {
  question: string;
  answer: string | readonly string[];
};

/**
 * The only way to write answers: trims, joins several values with ", ", drops
 * empty pairs and applies the limits. Returns an empty list for nothing, which
 * the caller stores as SQL NULL, never JSON null.
 */
export function toIntakeAnswers(
  input: readonly IntakeAnswerInput[],
): IntakeAnswer[] {
  const out: IntakeAnswer[] = [];
  // PostgreSQL counts jsonb text bytes, including spaces between keys and values.
  let bytes = 2;
  for (const item of input) {
    const question = item.question.trim().slice(0, INTAKE_QUESTION_MAX_LENGTH);
    const values =
      typeof item.answer === 'string' ? [item.answer] : item.answer;
    const answer = values
      .map((part) => part.trim())
      .filter((part) => part !== '')
      .join(', ')
      .slice(0, INTAKE_ANSWER_MAX_LENGTH);
    if (question === '' || answer === '') continue;
    const pair = { question, answer };
    bytes += Buffer.byteLength(JSON.stringify(pair)) + 5;
    if (bytes > 65_536) break;
    out.push(pair);
    if (out.length >= INTAKE_ANSWERS_MAX) break;
  }
  return out;
}
