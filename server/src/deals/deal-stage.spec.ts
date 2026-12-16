import { ConflictException } from '@nestjs/common';
import {
  MSG_NEEDS_NOTE,
  MSG_NEEDS_REASON,
  MSG_REASON_ONLY_LOST,
  MSG_WON_BY_PAYMENT,
  MSG_WON_LOCKED,
  resolveStageMove,
  type StageFacts,
  type StoredStage,
} from './deal-stage';

const proposal: StageFacts = { id: 'proposal', type: 'OPEN' };
const negotiation: StageFacts = { id: 'negotiation', type: 'OPEN' };
const won: StageFacts = { id: 'won', type: 'WON' };
const lost: StageFacts = { id: 'lost', type: 'LOST' };
const now = new Date('2026-12-16T10:00:00.000Z');
const closed = new Date('2026-12-01T10:00:00.000Z');

const open: StoredStage = {
  stage: proposal,
  closedAt: null,
  lostReason: null,
  lostNote: null,
};
const lostDeal: StoredStage = {
  stage: lost,
  closedAt: closed,
  lostReason: 'OTHER',
  lostNote: 'Went elsewhere',
};

function refusal(action: () => unknown): { status: number; body: unknown } {
  try {
    action();
  } catch (error) {
    const exception = error as {
      getStatus: () => number;
      getResponse: () => unknown;
    };
    return { status: exception.getStatus(), body: exception.getResponse() };
  }
  throw new Error('Expected a refusal');
}

describe('resolveStageMove', () => {
  it('moves an open deal to another open stage without touching closing data', () => {
    expect(resolveStageMove(open, { to: negotiation }, now)).toEqual({
      stageChanged: true,
      data: { stageId: 'negotiation' },
    });
  });

  it('does nothing when the stage is the same and nothing else is sent', () => {
    expect(resolveStageMove(open, { to: proposal }, now)).toBeNull();
    expect(resolveStageMove(lostDeal, { to: lost }, now)).toBeNull();
  });

  it('moves an open deal to Lost with a reason and sets closedAt', () => {
    expect(
      resolveStageMove(open, { to: lost, lostReason: 'PRICE_TOO_HIGH' }, now),
    ).toEqual({
      stageChanged: true,
      data: {
        stageId: 'lost',
        closedAt: now,
        lostReason: 'PRICE_TOO_HIGH',
      },
    });
    expect(
      resolveStageMove(
        open,
        { to: lost, lostReason: 'OTHER', lostNote: 'Closed down' },
        now,
      ),
    ).toEqual({
      stageChanged: true,
      data: {
        stageId: 'lost',
        closedAt: now,
        lostReason: 'OTHER',
        lostNote: 'Closed down',
      },
    });
  });

  it('refuses Lost without a reason, and Other without a note', () => {
    expect(refusal(() => resolveStageMove(open, { to: lost }, now))).toEqual({
      status: 400,
      body: {
        message: MSG_NEEDS_REASON,
        fieldErrors: { lostReason: [MSG_NEEDS_REASON] },
      },
    });
    for (const lostNote of [undefined, null, '   ']) {
      expect(
        refusal(() =>
          resolveStageMove(
            open,
            { to: lost, lostReason: 'OTHER', lostNote },
            now,
          ),
        ),
      ).toEqual({
        status: 400,
        body: {
          message: MSG_NEEDS_NOTE,
          fieldErrors: { lostNote: [MSG_NEEDS_NOTE] },
        },
      });
    }
  });

  it('refuses a reason or note with any other stage', () => {
    const expected = {
      status: 400,
      body: {
        message: MSG_REASON_ONLY_LOST,
        fieldErrors: { lostReason: [MSG_REASON_ONLY_LOST] },
      },
    };
    expect(
      refusal(() =>
        resolveStageMove(
          open,
          { to: negotiation, lostReason: 'NO_RESPONSE' },
          now,
        ),
      ),
    ).toEqual(expected);
    expect(
      refusal(() =>
        resolveStageMove(open, { to: proposal, lostNote: 'Hello' }, now),
      ),
    ).toEqual(expected);
    expect(
      refusal(() =>
        resolveStageMove(
          lostDeal,
          { to: proposal, lostReason: 'NO_RESPONSE' },
          now,
        ),
      ),
    ).toEqual(expected);
  });

  it('reopens a lost deal: clears closedAt, reason and note, and records a stage change', () => {
    expect(resolveStageMove(lostDeal, { to: proposal }, now)).toEqual({
      stageChanged: true,
      data: {
        stageId: 'proposal',
        closedAt: null,
        lostReason: null,
        lostNote: null,
      },
    });
  });

  it('changes the reason or note of a lost deal without a stage change', () => {
    expect(
      resolveStageMove(lostDeal, { to: lost, lostReason: 'NO_RESPONSE' }, now),
    ).toEqual({
      stageChanged: false,
      data: { lostReason: 'NO_RESPONSE' },
    });
    expect(
      resolveStageMove(lostDeal, { to: lost, lostNote: 'New context' }, now),
    ).toEqual({ stageChanged: false, data: { lostNote: 'New context' } });
    // Same values: nothing to write.
    expect(
      resolveStageMove(
        lostDeal,
        { to: lost, lostReason: 'OTHER', lostNote: 'Went elsewhere' },
        now,
      ),
    ).toBeNull();
  });

  it('keeps the stored note when the reason changes away from Other, and refuses clearing the note of Other', () => {
    expect(
      resolveStageMove(
        lostDeal,
        { to: lost, lostReason: 'PRICE_TOO_HIGH' },
        now,
      ),
    ).toEqual({
      stageChanged: false,
      data: { lostReason: 'PRICE_TOO_HIGH' },
    });
    expect(
      refusal(() =>
        resolveStageMove(lostDeal, { to: lost, lostNote: null }, now),
      ).status,
    ).toBe(400);
  });

  it('never accepts Won, for anyone', () => {
    for (const from of [open, lostDeal]) {
      const result = refusal(() => resolveStageMove(from, { to: won }, now));
      expect(result.status).toBe(409);
      expect(result.body).toMatchObject({ message: MSG_WON_BY_PAYMENT });
    }
    expect(() =>
      resolveStageMove(open, { to: won, lostReason: 'OTHER' }, now),
    ).toThrow(ConflictException);
  });

  it('never moves a won deal, not even to the same stage', () => {
    const wonDeal: StoredStage = { ...open, stage: won, closedAt: closed };
    for (const to of [proposal, lost, won]) {
      const result = refusal(() =>
        resolveStageMove(wonDeal, { to, lostReason: 'NO_RESPONSE' }, now),
      );
      expect(result.status).toBe(409);
      expect(result.body).toMatchObject({ message: MSG_WON_LOCKED });
    }
  });
});
