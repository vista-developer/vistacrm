/**
 * What a throw from the mail server means for sending it again (plan 20, 5.8;
 * moved here by plan 23, 5.9, so the reminder engine and the proforma jobs
 * read one rule). Pure.
 */
export type MailOutcome = 'REFUSED' | 'NOT_SENT' | 'UNKNOWN';

/** Sign-in, TLS and connection failures: nothing was handed over, whatever reply code came with them. */
const CONNECTION_CODES: ReadonlySet<string> = new Set([
  'EDNS',
  'EAUTH',
  'ETLS',
  'EREQUIRETLS',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
]);
const NOT_SENT_TIMEOUTS: ReadonlySet<string> = new Set([
  'CONNECT_TIMEOUT',
  'GREETING_TIMEOUT',
  'UPGRADE_TIMEOUT',
]);

/**
 * `REFUSED`: the server said no for good (`permanent` or a 5xx reply).
 * `NOT_SENT`: nothing was handed over (a 4xx reply, a failed connect, DNS,
 * sign-in, TLS or envelope). `UNKNOWN`: anything else, a connection that
 * closed in the middle included. `command` alone is not trusted: nodemailer
 * reports `CONN` for a connection that closed at any point.
 */
export function mailOutcome(error: unknown): MailOutcome {
  if (typeof error !== 'object' || error === null) return 'UNKNOWN';
  const e = error as {
    code?: unknown;
    originalCode?: unknown;
    responseCode?: unknown;
    permanent?: unknown;
    timeoutType?: unknown;
  };
  // These win over `permanent` and a 5xx reply: a 535 sign-in refusal is not the address's fault.
  for (const code of [e.code, e.originalCode]) {
    if (typeof code === 'string' && CONNECTION_CODES.has(code)) {
      return 'NOT_SENT';
    }
  }
  if (e.permanent === true) return 'REFUSED';
  if (typeof e.responseCode === 'number') {
    return e.responseCode >= 500 ? 'REFUSED' : 'NOT_SENT';
  }
  if (typeof e.timeoutType === 'string') {
    return NOT_SENT_TIMEOUTS.has(e.timeoutType) ? 'NOT_SENT' : 'UNKNOWN';
  }
  // No recipients to send to: nothing went out.
  if (e.code === 'EENVELOPE') return 'NOT_SENT';
  return 'UNKNOWN';
}
