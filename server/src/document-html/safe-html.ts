/**
 * HTML that is safe to place in the document. The only way to make one is the
 * `html` tagged template, which escapes every interpolation that is not already
 * safe, or `rawHtml`, which only the renderer files use for strings they have
 * escaped themselves (plan 19a, 5.13).
 */
import { escapeHtml } from './escape';

export class SafeHtml {
  private constructor(private readonly text: string) {}

  /** For the renderer's own already-escaped fragments. */
  static raw(text: string): SafeHtml {
    return new SafeHtml(text);
  }

  toString(): string {
    return this.text;
  }
}

export type HtmlPart =
  SafeHtml | string | number | null | undefined | false | readonly HtmlPart[];

function part(value: HtmlPart): string {
  if (value === null || value === undefined || value === false) return '';
  if (value instanceof SafeHtml) return value.toString();
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return escapeHtml(value);
  return value.map(part).join('');
}

/** Escapes every interpolated string; markup comes only from the literal text. */
export function html(
  strings: TemplateStringsArray,
  ...values: HtmlPart[]
): SafeHtml {
  let out = '';
  strings.forEach((literal, i) => {
    out += literal;
    if (i < values.length) out += part(values[i]);
  });
  return SafeHtml.raw(out);
}

export function isSafeHtml(value: unknown): value is SafeHtml {
  return value instanceof SafeHtml;
}
