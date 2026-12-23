import type { ClientCheckedItem } from '../reminders/reminder.types';
import {
  documentBlock,
  firstEmailReplyTo,
  renderDocumentMessage,
} from './document-request-text';

describe('firstEmailReplyTo', () => {
  const person = (email: string, isActive: boolean) => ({ email, isActive });
  it('prefers the person who asked, then the person doing the work, then the company', () => {
    expect(
      firstEmailReplyTo({
        requester: person('ask@f.test', true),
        assignee: person('do@f.test', true),
        companyEmail: 'info@f.test',
      }),
    ).toBe('ask@f.test');
    expect(
      firstEmailReplyTo({
        requester: person('ask@f.test', false),
        assignee: person('do@f.test', true),
        companyEmail: 'info@f.test',
      }),
    ).toBe('do@f.test');
    expect(
      firstEmailReplyTo({
        requester: person('ask@f.test', false),
        assignee: person('do@f.test', false),
        companyEmail: null,
      }),
    ).toBeNull();
  });
});

describe('renderDocumentMessage', () => {
  const item = (
    eventId: string,
    sortKey: number,
    owner: { id: string; email: string } | null,
  ): ClientCheckedItem => ({
    template: 'DOCUMENT_REQUEST',
    eventId,
    sortKey,
    owner,
    company: 'Firm LLC',
    companyEmail: 'info@f.test',
    block: documentBlock({
      service: `S${eventId}`,
      period: 'p',
      message: 'm',
      sendBy: '2027-02-20',
      askedOn: '2027-02-03',
    }),
  });

  it('orders blocks oldest first and writes dates in words', () => {
    const message = renderDocumentMessage([
      item('b', 2, null),
      item('a', 1, null),
    ]);
    expect(message.template).toBe('DOCUMENT_REQUEST');
    expect(message.blocks.map((b) => b.service)).toEqual(['Sa', 'Sb']);
    expect(message.blocks[0]?.sendBy).toBe('20 Feb 2027');
    expect(message.blocks[0]?.askedOn).toBe('3 Feb 2027');
  });

  it('replies to the person doing the work only when every block shares one', () => {
    const sara = { id: 'sara', email: 'sara@f.test' };
    expect(
      renderDocumentMessage([item('a', 1, sara), item('b', 2, sara)]).replyTo,
    ).toBe('sara@f.test');
    expect(
      renderDocumentMessage([
        item('a', 1, sara),
        item('b', 2, { id: 'omar', email: 'o@f.test' }),
      ]).replyTo,
    ).toBe('info@f.test');
    expect(renderDocumentMessage([item('a', 1, null)]).replyTo).toBe(
      'info@f.test',
    );
  });
});
