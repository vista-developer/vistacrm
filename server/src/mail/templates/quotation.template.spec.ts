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
