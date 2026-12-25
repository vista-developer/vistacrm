import { fillPlaceholders, quotationEmail } from './quotation.template';

const values = {
  number: 'QT-2026-0001',
  company: 'Vista Accounting',
  name: 'Sam',
  validUntil: '18 Jan 2027',
  sender: 'Alex',
};

describe('fillPlaceholders', () => {
  it('fills every placeholder', () => {
    expect(
      fillPlaceholders(
        'Dear {name}, {number} from {company} until {validUntil}. {sender}',
        values,
      ),
    ).toBe(
      'Dear Sam, QT-2026-0001 from Vista Accounting until 18 Jan 2027. Alex',
    );
  });

  it('leaves unknown placeholders and does not search values again', () => {
    expect(
      fillPlaceholders('{other} {name}', { ...values, name: '{number}' }),
    ).toBe('{other} {number}');
  });
});

describe('quotationEmail', () => {
  it('escapes HTML and ampersands', () => {
    const email = quotationEmail('S', 'Hi <script>alert(1)</script> & co');
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;');
    expect(email.html).toContain('&amp; co');
  });

  it('keeps line breaks', () => {
    const email = quotationEmail('S', 'Line one\nLine two\n\nNew paragraph');
    expect(email.html).toContain('Line one<br>Line two');
    expect(email.html.match(/<p>/g)?.length).toBeGreaterThanOrEqual(2);
    expect(email.text).toContain('Line one\nLine two\n\nNew paragraph');
  });

  it('keeps the subject as given', () => {
    expect(quotationEmail('Quotation QT-1', 'x').subject).toBe(
      'Quotation QT-1',
    );
  });
});

describe('quotationEmail with a link (plan 19b)', () => {
  const link = 'https://app.test/q#token=abc_DEF-1.xyz';

  it('adds a button and the plain address to both parts', () => {
    const mail = quotationEmail('Subject', 'Hello', link);
    expect(mail.text).toContain(`View and accept: ${link}`);
    expect(mail.html).toContain(`href="${link}"`);
    expect(mail.html).toContain('>View and accept</a>');
    expect(mail.html).toContain(`Or open this address: ${link}`);
  });

  it('puts the link after the staff message and before the footer', () => {
    const mail = quotationEmail('Subject', 'Hello', link);
    expect(mail.text.indexOf('Hello')).toBeLessThan(mail.text.indexOf(link));
    expect(mail.text.indexOf(link)).toBeLessThan(mail.text.indexOf('--'));
  });

  it('escapes the link in the markup', () => {
    const mail = quotationEmail('S', 'Hi', 'https://x.test/q#a="><script>');
    expect(mail.html).not.toContain('<script>');
  });

  it('has no link or button without one', () => {
    for (const mail of [
      quotationEmail('S', 'Hello'),
      quotationEmail('S', 'Hello', null),
    ]) {
      expect(mail.html).not.toContain('<a ');
      expect(mail.text).not.toContain('View and accept');
    }
  });
});

describe('documentEmail signature (plan 28d)', () => {
  const signature = '<b>Sam</b> & "Co"\nDirect: 050';

  it('escapes the signature in the HTML part and keeps it as written in the text part', () => {
    const mail = quotationEmail(
      'Subject',
      'Hello\n\nKind regards,\nAlex',
      'https://example.test/q/1',
      signature,
    );
    expect(mail.html).toContain(
      '&lt;b&gt;Sam&lt;/b&gt; &amp; &quot;Co&quot;<br>Direct: 050',
    );
    expect(mail.html).not.toContain('<b>');
    expect(mail.text).toContain(
      'Kind regards,\nAlex\n\n<b>Sam</b> & "Co"\nDirect: 050\n\nView and accept: https://example.test/q/1',
    );
  });

  it('is unchanged without a signature', () => {
    const plain = quotationEmail('S', 'Hello', 'https://example.test/q/1');
    const none = quotationEmail('S', 'Hello', 'https://example.test/q/1', null);
    expect(none).toEqual(plain);
    expect(plain.text).toBe(
      'Hello\n\nView and accept: https://example.test/q/1\n\n--\nVista CRM',
    );
  });
});
