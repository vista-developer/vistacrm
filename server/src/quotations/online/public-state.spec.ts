import { publicState, type PublicFacts } from './public-state';

const NOW = new Date('2026-12-21T10:00:00.000Z');
const TODAY = '2026-12-21';
const DAY = 86_400_000;

function facts(extra: Partial<PublicFacts> = {}): PublicFacts {
  return {
    linkRevoked: false,
    status: 'SENT',
    validUntil: '2027-01-20',
    decidedAt: null,
    dealArchived: false,
    dealStageType: 'OPEN',
    otherAccepted: false,
    ...extra,
  };
}

describe('publicState', () => {
  it('is a 404 (null) for a turned-off link and for a draft', () => {
    expect(publicState(facts({ linkRevoked: true }), TODAY, NOW)).toBeNull();
    expect(publicState(facts({ status: 'DRAFT' }), TODAY, NOW)).toBeNull();
    expect(
      publicState(facts({ status: 'ACCEPTED', linkRevoked: true }), TODAY, NOW),
    ).toBeNull();
  });

  it('is REPLACED for a superseded version', () => {
    expect(publicState(facts({ status: 'SUPERSEDED' }), TODAY, NOW)).toBe(
      'REPLACED',
    );
  });

  it('is EXPIRED for an expired version and for a sent one past its date before the job ran', () => {
    expect(publicState(facts({ status: 'EXPIRED' }), TODAY, NOW)).toBe(
      'EXPIRED',
    );
    expect(publicState(facts({ validUntil: '2026-12-20' }), TODAY, NOW)).toBe(
      'EXPIRED',
    );
    expect(publicState(facts({ validUntil: '2026-12-21' }), TODAY, NOW)).toBe(
      'OPEN',
    );
  });

  it('puts an expired date ahead of a closed deal', () => {
    expect(
      publicState(
        facts({ validUntil: '2026-12-01', dealArchived: true }),
        TODAY,
        NOW,
      ),
    ).toBe('EXPIRED');
  });

  it('is CLOSED for a rejected version', () => {
    expect(publicState(facts({ status: 'REJECTED' }), TODAY, NOW)).toBe(
      'CLOSED',
    );
  });

  it('is CLOSED for a sent version whose deal is archived, not open, or has another accepted version', () => {
    expect(publicState(facts({ dealArchived: true }), TODAY, NOW)).toBe(
      'CLOSED',
    );
    expect(publicState(facts({ dealStageType: 'WON' }), TODAY, NOW)).toBe(
      'CLOSED',
    );
    expect(publicState(facts({ dealStageType: 'LOST' }), TODAY, NOW)).toBe(
      'CLOSED',
    );
    expect(publicState(facts({ otherAccepted: true }), TODAY, NOW)).toBe(
      'CLOSED',
    );
  });

  it('is OPEN for a sent version of an open deal', () => {
    expect(publicState(facts(), TODAY, NOW)).toBe('OPEN');
  });

  it('is ACCEPTED for an accepted version, through day 90', () => {
    const accepted = (days: number): PublicFacts =>
      facts({
        status: 'ACCEPTED',
        decidedAt: new Date(NOW.getTime() - days * DAY),
      });
    expect(publicState(accepted(0), TODAY, NOW)).toBe('ACCEPTED');
    expect(publicState(accepted(89), TODAY, NOW)).toBe('ACCEPTED');
    expect(publicState(accepted(90), TODAY, NOW)).toBe('ACCEPTED');
  });

  it('is CLOSED once an accepted version is more than 90 days old', () => {
    expect(
      publicState(
        facts({
          status: 'ACCEPTED',
          decidedAt: new Date(NOW.getTime() - 91 * DAY),
        }),
        TODAY,
        NOW,
      ),
    ).toBe('CLOSED');
  });

  it('stays ACCEPTED when the deal moved on after the acceptance', () => {
    expect(
      publicState(
        facts({
          status: 'ACCEPTED',
          decidedAt: new Date(NOW.getTime() - DAY),
          dealStageType: 'WON',
          dealArchived: true,
        }),
        TODAY,
        NOW,
      ),
    ).toBe('ACCEPTED');
  });
});
