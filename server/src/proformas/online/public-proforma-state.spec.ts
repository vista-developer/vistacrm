import {
  linkWindowOpen,
  publicProformaState,
  type PublicProformaFacts,
} from './public-proforma-state';

const facts = (
  over: Partial<PublicProformaFacts> = {},
): PublicProformaFacts => ({
  linkRevoked: false,
  status: 'SENT',
  dueOn: '2027-01-10',
  dealArchived: false,
  dealStageType: 'OPEN',
  paidOrConfirming: false,
  ...over,
});

describe('publicProformaState', () => {
  it('opens an active link on a sent proforma', () => {
    expect(publicProformaState(facts(), '2027-01-05')).toBe('OPEN');
  });

  it('is a 404 for a turned-off link and for a draft', () => {
    expect(
      publicProformaState(facts({ linkRevoked: true }), '2027-01-05'),
    ).toBeNull();
    expect(
      publicProformaState(facts({ status: 'DRAFT' }), '2027-01-05'),
    ).toBeNull();
  });

  it('stays open through day 180 after the due date and closes on day 181', () => {
    expect(linkWindowOpen('2027-01-10', '2027-07-09')).toBe(true);
    expect(linkWindowOpen('2027-01-10', '2027-07-10')).toBe(false);
    expect(publicProformaState(facts(), '2027-07-10')).toBeNull();
  });

  it('shows a cancelled proforma as cancelled', () => {
    expect(
      publicProformaState(facts({ status: 'CANCELLED' }), '2027-01-05'),
    ).toBe('CANCELLED');
  });

  it('closes a lost deal, unless the money already came', () => {
    const lost = facts({ dealStageType: 'LOST' });
    expect(publicProformaState(lost, '2027-01-05')).toBe('CLOSED');
    expect(
      publicProformaState({ ...lost, paidOrConfirming: true }, '2027-01-05'),
    ).toBe('OPEN');
  });

  it('keeps a won deal open', () => {
    expect(
      publicProformaState(facts({ dealStageType: 'WON' }), '2027-01-05'),
    ).toBe('OPEN');
  });
});
