import { BRAND_NAME } from '../../common/constants';

export type PasswordResetEmailInput = {
  name: string;
  resetUrl: string;
  expiresInMinutes: number;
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
  const { name, resetUrl, expiresInMinutes } = input;
  const subject = `Reset your ${BRAND_NAME} password`;
  const intro = `We received a request to reset the password for your ${BRAND_NAME} account.`;
  const expiry = `This link expires in ${expiresInMinutes} minutes and can be used once.`;
  const ignore =
    "If you didn't ask for this, you can ignore this email. Your password won't change.";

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
