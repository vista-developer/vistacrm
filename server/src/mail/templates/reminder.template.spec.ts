import {
  REMINDER_EMAIL_BUTTON,
  REMINDER_EMAIL_FOOTER,
  reminderEmail,
} from './reminder.template';

const url = 'http://localhost:3000/follow-ups?view=DUE&assignee=u1';

describe('reminderEmail', () => {
  const mail = reminderEmail(
    {
      title: '2 follow-ups due today',
      lines: ['Call · Lead Ahmed Khan', 'Meeting · a record hidden from you'],
      more: 0,
    },
    'Sara',
    url,
  );

  it('uses the title as the subject and lists the lines', () => {
    expect(mail.subject).toBe('2 follow-ups due today');
    expect(mail.text).toContain('- Call · Lead Ahmed Khan');
    expect(mail.html).toContain('<li>Meeting · a record hidden from you</li>');
  });

  it('has the button and the footer', () => {
    expect(mail.text).toContain(`${REMINDER_EMAIL_BUTTON}: ${url}`);
    expect(mail.html).toContain(REMINDER_EMAIL_BUTTON);
    expect(mail.text).toContain(REMINDER_EMAIL_FOOTER);
    expect(mail.html).toContain('Settings &gt; Reminders');
  });

  it('says how many more there are', () => {
    const more = reminderEmail(
      { title: 't', lines: ['a'], more: 4 },
      'Sara',
      url,
    );
    expect(more.text).toContain('- and 4 more');
    expect(more.html).toContain('<li>and 4 more</li>');
  });

  it('escapes everything it was given in html', () => {
    const evil = reminderEmail(
      {
        title: '<b>x</b> & "y"',
        lines: ['<script>alert(1)</script>', "it's <img src=x>"],
        more: 0,
      },
      '<i>Sara</i>',
      'http://x.test/a?b=1&c="2"',
    );
    expect(evil.html).not.toContain('<script>');
    expect(evil.html).not.toContain('<img');
    expect(evil.html).not.toContain('<i>');
    expect(evil.html).toContain('&lt;script&gt;');
    expect(evil.html).toContain(
      'href="http://x.test/a?b=1&amp;c=&quot;2&quot;"',
    );
  });

  it('has the link as its only url', () => {
    const urls = (mail.html.match(/https?:\/\/[^"\s<]+/g) ?? []).map((u) =>
      u.replace(/&amp;/g, '&'),
    );
    expect([...new Set(urls)]).toEqual([url]);
    expect(mail.text.match(/https?:\/\//g)).toHaveLength(1);
  });
});
