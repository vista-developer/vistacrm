/**
 * The email a client's billing contact gets about an unpaid period (plan 23,
 * 5.6). Fixed wording, approved by the developer (2026-12-22): there is no
 * editable text yet. Plain text and escaped HTML; the only URLs are the
 * proforma links.
 */
export type PaymentReminderBlock = {
  kind: 'DUE' | 'OVERDUE';
  proformaNumber: string;
  period: string;
  /** Written date, for "was due on". */
  dueDate: string;
  /** What is still to pay, with its currency. */
  amount: string;
  /** The period's total with its currency, when part of it is paid. */
  total: string | null;
  link: string;
  /** The link takes a card payment. */
  canPay: boolean;
  bank: {
    accountName: string;
    bankName: string;
    iban: string;
    swift: string | null;
  } | null;
};

export type PaymentReminderInput = {
  company: string;
  blocks: readonly PaymentReminderBlock[];
};

export const PAYMENT_REMINDER_FOOTER =
  'If you have already paid, thank you, and please ignore this message.';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

/** The sentence about one period. */
function sentence(
  block: PaymentReminderBlock,
  lead: string,
  single: boolean,
): string {
  const { proformaNumber: number, period, amount } = block;
  if (block.kind === 'DUE') {
    return single
      ? `${lead}this is a reminder that proforma invoice ${number} for ${period} is due today. Amount to pay: ${amount}.`
      : `Proforma invoice ${number} for ${period} is due today. Amount to pay: ${amount}.`;
  }
  return single
    ? `${lead}proforma invoice ${number} for ${period} was due on ${block.dueDate} and ${amount} is still unpaid.`
    : `Proforma invoice ${number} for ${period} was due on ${block.dueDate} and ${amount} is still unpaid.`;
}

function partPaid(block: PaymentReminderBlock): string | null {
  return block.total === null
    ? null
    : `Amount still to pay: ${block.amount} of ${block.total}.`;
}

function bankLine(block: PaymentReminderBlock): string | null {
  const { bank } = block;
  if (bank === null) return null;
  const swift = bank.swift === null ? '' : `, SWIFT ${bank.swift}`;
  return `Or pay by bank transfer: ${bank.accountName}, ${bank.bankName}, IBAN ${bank.iban}${swift}. Please use ${block.proformaNumber} as the reference.`;
}

function buttonLabel(block: PaymentReminderBlock): string {
  return block.canPay ? 'View and pay' : 'View proforma';
}

/** Subject, plain text and HTML. `name` is the contact's name. */
export function paymentReminderEmail(
  input: PaymentReminderInput,
  name: string,
): { subject: string; text: string; html: string } {
  const [first] = input.blocks;
  const single = input.blocks.length === 1 && first !== undefined;
  const subject = single
    ? first.kind === 'DUE'
      ? `Payment due today: proforma ${first.proformaNumber}`
      : `Payment overdue: proforma ${first.proformaNumber}`
    : `Payment reminder from ${input.company}`;
  const lead = `Dear ${name}, `;
  const intro = single ? null : `You have ${input.blocks.length} payments due.`;

  const textBlocks = input.blocks.map((block) =>
    [
      sentence(block, lead, single),
      partPaid(block),
      `${buttonLabel(block)}: ${block.link}`,
      bankLine(block),
    ]
      .filter((line): line is string => line !== null)
      .join('\n'),
  );
  const text = [
    ...(single ? [] : [`Dear ${name},`, '', intro ?? '', '']),
    textBlocks.join('\n\n'),
    '',
    PAYMENT_REMINDER_FOOTER,
    '',
    input.company,
  ].join('\n');

  const htmlBlocks = input.blocks.map((block) => {
    const rows = [
      `<p>${escapeHtml(sentence(block, lead, single))}</p>`,
      partPaid(block) === null
        ? null
        : `<p>${escapeHtml(partPaid(block) ?? '')}</p>`,
      `<p><a href="${escapeHtml(block.link)}">${escapeHtml(buttonLabel(block))}</a></p>`,
      bankLine(block) === null
        ? null
        : `<p>${escapeHtml(bankLine(block) ?? '')}</p>`,
    ];
    return rows.filter((row): row is string => row !== null).join('\n');
  });
  const html = [
    ...(single
      ? []
      : [
          `<p>Dear ${escapeHtml(name)},</p>`,
          `<p>${escapeHtml(intro ?? '')}</p>`,
        ]),
    htmlBlocks.join('\n<hr>\n'),
    `<p>${escapeHtml(PAYMENT_REMINDER_FOOTER)}</p>`,
    `<p>${escapeHtml(input.company)}</p>`,
  ].join('\n');

  return { subject: oneLine(subject), text, html };
}
