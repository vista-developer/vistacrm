import { companyDay } from '../../common/company-time';
import { BRAND_NAME } from '../../common/constants';

export type PasswordSetNoticeInput = {
  name: string;
  changedByName: string;
  changedAt: Date;
  /** The company's IANA time zone, so the date is the company's day. */
  timeZone: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Plan 28e, Q6: tells a person an admin set their password. It never holds the
 * password or a link.
 */
export function passwordSetNoticeEmail(input: PasswordSetNoticeInput): {
  subject: string;
  text: string;
  html: string;
} {
  const { name, changedByName, changedAt, timeZone } = input;
  const date = companyDay(changedAt, timeZone);
  const subject = `Your ${BRAND_NAME} password was changed`;
  const intro = `Your ${BRAND_NAME} password was changed by ${changedByName} on ${date}. You have been signed out on every device.`;
  const closing = `If you weren't expecting this, contact ${changedByName}.`;

  const text = [`Hi ${name},`, '', intro, closing, '', BRAND_NAME].join('\n');
  const html = [
    `<p>Hi ${escapeHtml(name)},</p>`,
    `<p>${escapeHtml(intro)}</p>`,
    `<p>${escapeHtml(closing)}</p>`,
    `<p>${escapeHtml(BRAND_NAME)}</p>`,
  ].join('\n');
  return { subject, text, html };
}
