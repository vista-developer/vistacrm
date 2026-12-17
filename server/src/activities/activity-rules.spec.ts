import {
  MSG_WHATSAPP_NO_SUBJECT,
  checkNewActivity,
  hasOwnTime,
  hasSubject,
} from './activity-rules';

const NOW = new Date('2026-12-17T10:00:00.000Z');

describe('WhatsApp activities', () => {
  it('has its own time and no subject', () => {
    expect(hasSubject('WHATSAPP')).toBe(false);
    expect(hasOwnTime('WHATSAPP')).toBe(true);
  });

  it('needs a date and a time like a call', () => {
    expect(
      checkNewActivity(
        {
          type: 'WHATSAPP',
          subject: undefined,
          date: undefined,
          time: undefined,
        },
        'Asia/Dubai',
        NOW,
      ),
    ).toEqual({ failure: { field: 'date', message: 'Enter the date' } });
    expect(
      checkNewActivity(
        {
          type: 'WHATSAPP',
          subject: undefined,
          date: '2026-12-17',
          time: '13:30',
        },
        'Asia/Dubai',
        NOW,
      ),
    ).toEqual({ at: new Date('2026-12-17T09:30:00.000Z') });
  });

  it('refuses a subject', () => {
    expect(
      checkNewActivity(
        { type: 'WHATSAPP', subject: 'Hi', date: '2026-12-17', time: '13:30' },
        'Asia/Dubai',
        NOW,
      ),
    ).toEqual({
      failure: { field: 'subject', message: MSG_WHATSAPP_NO_SUBJECT },
    });
  });
});
