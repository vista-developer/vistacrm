import { buildLeadAssignedMessage } from './lead-assigned-message';

const lead = (n: number, companyName: string | null = null) => ({
  id: `id-${n}`,
  name: `Lead ${n}`,
  companyName,
});

describe('buildLeadAssignedMessage', () => {
  it('names one lead and links to it', () => {
    expect(
      buildLeadAssignedMessage({
        actorName: 'Asha',
        recipientId: 'u1',
        leads: [lead(1)],
        total: 1,
      }),
    ).toEqual({
      title: 'Asha gave you a lead',
      body: 'Lead 1',
      link: '/leads/id-1',
    });
  });

  it('adds the company when it is set', () => {
    expect(
      buildLeadAssignedMessage({
        actorName: 'Asha',
        recipientId: 'u1',
        leads: [lead(1, 'Acme LLC')],
        total: 1,
      }).body,
    ).toBe('Lead 1 · Acme LLC');
  });

  it('lists up to five names and counts the rest', () => {
    const message = buildLeadAssignedMessage({
      actorName: 'Asha',
      recipientId: 'u1',
      leads: [1, 2, 3, 4, 5].map((n) => lead(n)),
      total: 7,
    });
    expect(message.title).toBe('Asha gave you 7 leads');
    expect(message.body).toBe(
      'Lead 1\nLead 2\nLead 3\nLead 4\nLead 5\nand 2 more',
    );
    expect(message.link).toBe('/leads?owner=u1');
  });

  it('has no "and more" line when all are listed', () => {
    const message = buildLeadAssignedMessage({
      actorName: 'Asha',
      recipientId: 'u1',
      leads: [lead(1), lead(2)],
      total: 2,
    });
    expect(message.body).toBe('Lead 1\nLead 2');
  });
});
