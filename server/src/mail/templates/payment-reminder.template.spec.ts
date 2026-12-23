import { paymentReminderEmail } from './payment-reminder.template';

const block = {
  kind: 'DUE' as const,
  proformaNumber: 'PF-1',
  period: '1 Jan to 31 Jan 2027',
  dueDate: '12 Jan 2027',
  amount: 'AED 100.00',
  total: null,
  link: 'https://app.example.com/p/token',
  canPay: false,
  bank: null,
};

describe('paymentReminderEmail', () => {
  it('escapes names and company in the HTML', () => {
    const out = paymentReminderEmail(
      { company: 'A <b>&</b> Co', blocks: [block] },
      '<script>x</script>',
    );
    expect(out.html).not.toContain('<script>');
    expect(out.html).not.toContain('<b>&</b>');
  });

  it('uses the proforma link as the only URL and a view label without card payment', () => {
    const out = paymentReminderEmail(
      { company: 'Firm', blocks: [block] },
      'Sam',
    );
    const urls = new Set(out.html.match(/https?:\/\/[^"'\s<)]+/g) ?? []);
    expect([...urls]).toEqual([block.link]);
    expect(out.html).toContain('View proforma');
  });
});
