import { BRAND_NAME } from '../../common/constants';

/** The part of a reminder message an email shows. */
export type ReminderEmailMessage = {
  title: string;
  lines: readonly string[];
  more: number;
};

export const REMINDER_EMAIL_BUTTON = `Open ${BRAND_NAME}`;
export const REMINDER_EMAIL_FOOTER =
  'You get this because the reminder is set up under Settings > Reminders.';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Plain text and escaped HTML for one reminder (plan 17, 5.5). `url` is the
 * full address of the button and the only link in the email. No notes, phone
 * numbers or customer email addresses are ever passed in: the lines are what
 * the resolver worded for this recipient.
 */
export function reminderEmail(
  message: ReminderEmailMessage,
  name: string,
  url: string,
): { subject: string; text: string; html: string } {
  const subject = message.title;
  const more = message.more > 0 ? `and ${message.more} more` : null;
  const lines = more === null ? [...message.lines] : [...message.lines, more];

  const text = [
    `Hi ${name},`,
    '',
    message.title,
    '',
    ...lines.map((line) => `- ${line}`),
    '',
    `${REMINDER_EMAIL_BUTTON}: ${url}`,
    '',
    REMINDER_EMAIL_FOOTER,
    '',
    BRAND_NAME,
  ].join('\n');

  const safeUrl = escapeHtml(url);
  const html = [
    `<p>Hi ${escapeHtml(name)},</p>`,
    `<p><strong>${escapeHtml(message.title)}</strong></p>`,
    '<ul>',
    ...lines.map((line) => `<li>${escapeHtml(line)}</li>`),
    '</ul>',
    `<p><a href="${safeUrl}">${escapeHtml(REMINDER_EMAIL_BUTTON)}</a></p>`,
    `<p>${escapeHtml(REMINDER_EMAIL_FOOTER)}</p>`,
    `<p>${escapeHtml(BRAND_NAME)}</p>`,
  ].join('\n');

  return { subject, text, html };
}
