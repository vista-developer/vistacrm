import {
  DOCUMENT_EMAIL_FOOTER,
  DOCUMENT_EMAIL_REPLY_LINE,
  documentReminderEmail,
  documentRequestEmail,
  type DocumentEmailBlock,
} from './document-request.template';

const block: DocumentEmailBlock = {
  service: 'VAT return filing',
  period: 'Jan-Mar 2027',
  message: 'Bank statements for January to March,\nand all sales invoices',
  sendBy: '20 Feb 2027',
  askedOn: '3 Feb 2027',
};

describe('documentRequestEmail (first email)', () => {
  it('greets one contact by name and uses the approved sentences', () => {
    const mail = documentRequestEmail({
      company: 'Vista Accounting LLC',
      requester: 'Sara Ahmed',
      name: 'Omar',
      block,
    });
    expect(mail.subject).toBe(
      'Documents needed for your VAT return filing (Jan-Mar 2027)',
    );
    expect(mail.text).toContain('Dear Omar,');
    expect(mail.text).toContain(
      'To prepare your VAT return filing for Jan-Mar 2027, we need the following from you:',
    );
    expect(mail.text).toContain('Please send them by 20 Feb 2027.');
    expect(mail.text).toContain(DOCUMENT_EMAIL_REPLY_LINE);
    expect(mail.text).toContain(DOCUMENT_EMAIL_FOOTER);
    expect(mail.text.endsWith('Sara Ahmed\nVista Accounting LLC')).toBe(true);
  });

  it('says Hello to several contacts and leaves out the send-by line when not set', () => {
    const mail = documentRequestEmail({
      company: 'Vista',
      requester: 'Sara',
      name: null,
      block: { ...block, sendBy: null },
    });
    expect(mail.text.startsWith('Hello,')).toBe(true);
    expect(mail.text).not.toContain('Please send them by');
  });

  it('keeps line breaks, escapes HTML, adds no link and never prints a due date', () => {
    const mail = documentRequestEmail({
      company: 'Vista',
      requester: 'Sara',
      name: 'Omar',
      block: {
        ...block,
        message: '<b>statements</b>\nsee https://x.test & more',
      },
    });
    expect(mail.html).toContain(
      '&lt;b&gt;statements&lt;/b&gt;<br>see https://x.test &amp; more',
    );
    expect(mail.html).not.toContain('<a ');
    expect(mail.html).not.toContain('<b>');
    expect(mail.text).not.toMatch(/due/i);
  });

  it('leaves the period out for one-time work', () => {
    const mail = documentRequestEmail({
      company: 'Vista',
      requester: 'Sara',
      name: 'Omar',
      block: { ...block, period: 'One-time' },
    });
    expect(mail.subject).toBe('Documents needed for your VAT return filing');
    expect(mail.text).toContain('To prepare your VAT return filing, we need');
  });

  it('keeps a subject on one line', () => {
    const mail = documentRequestEmail({
      company: 'Vista',
      requester: 'Sara',
      name: 'Omar',
      block: { ...block, service: 'VAT\r\nBcc: x@y.test' },
    });
    expect(mail.subject).not.toMatch(/[\r\n]/);
  });
});

describe('documentReminderEmail', () => {
  it('words a reminder for one request', () => {
    const mail = documentReminderEmail(
      { company: 'Vista Accounting LLC', blocks: [block] },
      'Omar',
    );
    expect(mail.subject).toBe(
      'Reminder: documents needed for your VAT return filing (Jan-Mar 2027)',
    );
    expect(mail.text).toContain(
      'Dear Omar, on 3 Feb 2027 we asked you for documents for your VAT return filing for Jan-Mar 2027, and we have not received them yet:',
    );
    expect(mail.text).toContain('Please send them by 20 Feb 2027.');
    expect(mail.text.endsWith('Vista Accounting LLC')).toBe(true);
  });

  it('words a reminder for several requests, one block each', () => {
    const mail = documentReminderEmail(
      {
        company: 'Vista',
        blocks: [
          block,
          {
            ...block,
            service: 'Bookkeeping',
            sendBy: null,
            askedOn: '5 Feb 2027',
          },
        ],
      },
      'Omar',
    );
    expect(mail.subject).toBe('Reminder: documents needed by Vista');
    expect(mail.text).toContain(
      'Dear Omar, we are still waiting for documents for 2 pieces of work:',
    );
    expect(mail.text).toContain(
      'VAT return filing for Jan-Mar 2027, asked on 3 Feb 2027:',
    );
    expect(mail.text).toContain(
      'Bookkeeping for Jan-Mar 2027, asked on 5 Feb 2027:',
    );
    expect(mail.text.match(/Please send them by/g)).toHaveLength(1);
  });
});

describe('documentRequestEmail signature (plan 28d)', () => {
  const input = {
    company: 'Vista Accounting LLC',
    requester: 'Sara Ahmed',
    name: 'Omar',
    block,
  };

  it('puts the signature between the requester and the company, escaped in HTML', () => {
    const mail = documentRequestEmail({
      ...input,
      signature: 'Tax <Manager>\nDirect: 050',
    });
    expect(
      mail.text.endsWith(
        'Sara Ahmed\nTax <Manager>\nDirect: 050\nVista Accounting LLC',
      ),
    ).toBe(true);
    expect(mail.html).toContain(
      'Sara Ahmed<br>Tax &lt;Manager&gt;<br>Direct: 050<br>Vista Accounting LLC',
    );
    expect(mail.html).not.toContain('<Manager>');
  });

  it('is unchanged without a signature, and reminders never have one', () => {
    expect(documentRequestEmail({ ...input, signature: null })).toEqual(
      documentRequestEmail(input),
    );
    const reminder = documentReminderEmail(
      { company: 'Vista Accounting LLC', blocks: [block] },
      'Omar',
    );
    expect(reminder.text.endsWith('Vista Accounting LLC')).toBe(true);
  });
});
