import { phoneSearchDigits } from '../common/normalize';
import type { SearchCandidate, SearchHit } from '../common/types/search';

/** A local number (050 123 4567) is the end of the stored international one. */
const LOCAL_PHONE_MIN_DIGITS = 9;

function samePhone(text: string, digits: string): boolean {
  const stored = phoneSearchDigits(text);
  if (stored === null) return false;
  if (stored === digits) return true;
  return digits.length >= LOCAL_PHONE_MIN_DIGITS && stored.endsWith(digits);
}

function scoreOf(
  query: string,
  digits: string | null,
  candidate: SearchCandidate,
): 1 | 2 | 3 {
  const texts = candidate.matchText;
  if (texts.some((text) => text === query)) return 3;
  if (digits !== null && texts.some((text) => samePhone(text, digits))) {
    return 3;
  }
  const startsWith = texts.some(
    (text) =>
      text.startsWith(query) ||
      text.split(/[\s,.@\-_/]+/).some((word) => word.startsWith(query)),
  );
  return startsWith ? 2 : 1;
}

/**
 * Exact beats starts-with beats contains, then the most recently changed, then
 * id so the order never flips between two searches. `more` is true when more
 * than `take` candidates remained.
 */
export function rankCandidates(
  q: string,
  candidates: SearchCandidate[],
  take: number,
): { items: SearchHit[]; more: boolean } {
  const query = q.trim().toLowerCase();
  const digits = phoneSearchDigits(q);
  const scored = candidates.map((candidate) => ({
    candidate,
    score: scoreOf(query, digits, candidate),
  }));
  scored.sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    const time =
      b.candidate.updatedAt.getTime() - a.candidate.updatedAt.getTime();
    if (time !== 0) return time;
    return a.candidate.hit.id < b.candidate.hit.id ? -1 : 1;
  });
  return {
    items: scored.slice(0, take).map((row) => row.candidate.hit),
    more: scored.length > take,
  };
}
