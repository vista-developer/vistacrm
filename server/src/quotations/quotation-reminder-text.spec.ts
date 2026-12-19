import type { CheckedItem } from '../reminders/reminder.types';
import {
  QUOTATIONS_LINK,
  quotationLine,
  renderQuotationMessage,
} from './quotation-reminder-text';

function item(extra: Partial<CheckedItem> = {}): CheckedItem {
  return {
    eventId: 'e1',
    role: 'OWNER',
    timing: 'DAY_AT_TIME',
    offsetDays: -2,
    grouped: true,
    sortKey: 1,
    label: 'Quotation',
    time: null,
    line: 'QT-2026-0001 v1 · Deal · AED 5,250.00',
    assignee: { id: 'u1', name: 'Sam' },
    link: '/quotations/q1',
    ...extra,
  };
}

describe('quotation reminder text', () => {
  it('words a line with number, deal and total', () => {
    expect(
      quotationLine({
        role: 'OWNER',
        ownerName: 'Sam',
        number: 'QT-2026-0001',
        version: 1,
        dealTitle: 'Audit',
        total: '5250.00',
        currency: 'AED',
        sentDaysAgo: null,
      }),
    ).toBe('QT-2026-0001 v1 · Audit · AED 5,250.00');
  });

  it('words a no-answer line with the days since sending and names the owner for a manager', () => {
    expect(
      quotationLine({
        role: 'REPORTING_MANAGER',
        ownerName: 'Sam',
        number: 'QT-2026-0001',
        version: 2,
        dealTitle: 'Audit',
        total: '1.00',
        currency: 'AED',
        sentDaysAgo: 3,
      }),
    ).toBe('Sam: QT-2026-0001 v2 · Audit · sent 3 days ago');
  });

  it('titles a single expiry by its days before', () => {
    expect(renderQuotationMessage('EXPIRY', [item()], 'IN_APP').title).toBe(
      'Quotation expires in 2 days',
    );
    expect(
      renderQuotationMessage('EXPIRY', [item({ offsetDays: 0 })], 'IN_APP')
        .title,
    ).toBe('Quotation expires today');
  });

  it('links one quotation and falls back to the list for several', () => {
    expect(renderQuotationMessage('EXPIRY', [item()], 'IN_APP').link).toBe(
      '/quotations/q1',
    );
    const many = renderQuotationMessage(
      'NO_RESPONSE',
      [item({ eventId: 'a' }), item({ eventId: 'b' })],
      'IN_APP',
    );
    expect(many.link).toBe(QUOTATIONS_LINK);
    expect(many.title).toBe('No answer on 2 quotations');
  });

  it('keeps a digest to five lines and counts the rest', () => {
    const items = Array.from({ length: 8 }, (_v, i) =>
      item({ eventId: `e${i}`, sortKey: i }),
    );
    const message = renderQuotationMessage('EXPIRY', items, 'IN_APP');
    expect(message.lines).toHaveLength(5);
    expect(message.more).toBe(3);
  });
});
