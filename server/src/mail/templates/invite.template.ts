import { BRAND_NAME } from '../../common/constants';

export type InviteEmailInput = {
  name: string;
  inviteUrl: string;
  expiresInHours: number;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function inviteEmail(input: InviteEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const { name, inviteUrl, expiresInHours } = input;
  const subject = `You have been invited to ${BRAND_NAME}`;
  const intro = `An account has been created for you on ${BRAND_NAME}. Use the link below to choose your password.`;
  const expiry = `This link expires in ${expiresInHours} hours and can be used once.`;
  const ignore = "If you weren't expecting this, you can ignore this email.";

  const text = [
    `Hi ${name},`,
    '',
    intro,
    '',
    inviteUrl,
    '',
    expiry,
    ignore,
    '',
    BRAND_NAME,
  ].join('\n');

  const url = escapeHtml(inviteUrl);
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
