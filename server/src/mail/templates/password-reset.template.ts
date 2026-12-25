import { BRAND_NAME } from '../../common/constants';

export type PasswordResetEmailInput = {
  name: string;
  resetUrl: string;
  expiresInMinutes: number;
  /** Plan 28e, 5.4: set when an admin sent the link; changes the intro and closing. */
  sentByName?: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function passwordResetEmail(input: PasswordResetEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const { name, resetUrl, expiresInMinutes, sentByName } = input;
  const subject = `Reset your ${BRAND_NAME} password`;
  const intro =
    sentByName === undefined
      ? `We received a request to reset the password for your ${BRAND_NAME} account.`
      : `${sentByName} sent you a link to reset the password for your ${BRAND_NAME} account.`;
  const expiry = `This link expires in ${expiresInMinutes} minutes and can be used once.`;
  const ignore =
    sentByName === undefined
      ? "If you didn't ask for this, you can ignore this email. Your password won't change."
      : `If you weren't expecting this, contact ${sentByName}. Your password won't change unless you use the link.`;

  const text = [
    `Hi ${name},`,
    '',
    intro,
    '',
    resetUrl,
    '',
    expiry,
    ignore,
    '',
    BRAND_NAME,
  ].join('\n');

  const url = escapeHtml(resetUrl);
  const html = [
    `<p>Hi ${escapeHtml(name)},</p>`,
    `<p>${escapeHtml(intro)}</p>`,
    `<p><a href="${url}">${url}</a></p>`,
    `<p>${escapeHtml(expiry)}</p>`,
    `<p>${escapeHtml(ignore)}</p>`,
    `<p>${escapeHtml(BRAND_NAME)}</p>`,
  ].join('\n');

  return { subject, text, html };
}
