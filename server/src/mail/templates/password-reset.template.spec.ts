import { passwordResetEmail } from './password-reset.template';

const url = 'http://localhost:3000/reset-password#token=abc_DEF-123';

describe('passwordResetEmail', () => {
  const mail = passwordResetEmail({
    name: 'Alex',
    resetUrl: url,
    expiresInMinutes: 30,
  });

  it('has the brand in the subject', () => {
    expect(mail.subject).toBe('Reset your Vista CRM password');
  });

  it('puts the URL and the expiry in both text and html', () => {
    expect(mail.text).toContain(url);
    expect(mail.html).toContain(url);
    expect(mail.text).toContain('30 minutes');
    expect(mail.html).toContain('30 minutes');
  });

  it('escapes the name and the url in html', () => {
    const evil = passwordResetEmail({
      name: '<script>alert(1)</script> & Co',
      resetUrl: 'http://x.test/r#token=a"b&c',
      expiresInMinutes: 30,
    });
    expect(evil.html).not.toContain('<script>');
    expect(evil.html).toContain('&lt;script&gt;');
    expect(evil.html).toContain('&amp; Co');
    expect(evil.html).toContain('href="http://x.test/r#token=a&quot;b&amp;c"');
  });

  it('has no images and no http URL other than the reset URL', () => {
    expect(mail.html).not.toContain('<img');
    const withoutReset = mail.html.split(url).join('');
    expect(withoutReset).not.toMatch(/https?:\/\//);
  });
});

describe('passwordResetEmail sent by an admin', () => {
  const plain = passwordResetEmail({
    name: 'Alex',
    resetUrl: url,
    expiresInMinutes: 30,
  });
  const sent = passwordResetEmail({
    name: 'Alex',
    resetUrl: url,
    expiresInMinutes: 30,
    sentByName: 'Sam <b>',
  });

  it('names the admin in the intro and closing and escapes it in HTML', () => {
    expect(sent.text).toContain('Sam <b> sent you a link');
    expect(sent.text).toContain('contact Sam <b>');
    expect(sent.html).toContain('Sam &lt;b&gt; sent you a link');
    expect(sent.html).not.toContain('<b>');
  });

  it('keeps the subject and link, and the plain text is unchanged without it', () => {
    expect(sent.subject).toBe(plain.subject);
    expect(sent.text).toContain(url);
    expect(plain.text).toContain('We received a request');
  });
});
