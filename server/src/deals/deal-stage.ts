import { ConflictException } from '@nestjs/common';
import { fieldError } from '../common/errors/field-error';
import type {
  DealLostReason,
  PipelineStageType,
} from '../generated/prisma/client';

export const MSG_NEEDS_REASON = 'Choose a reason';
export const MSG_NEEDS_NOTE = 'Add a short note';
export const MSG_REASON_ONLY_LOST = 'A reason is only for lost deals';
export const MSG_WON_BY_PAYMENT =
  'A deal is won when its first payment is recorded';
export const MSG_WON_LOCKED = 'A won deal cannot be moved';

export type StageFacts = { id: string; type: PipelineStageType };

/** What the rules need to know about a deal as stored. */
export type StoredStage = {
  stage: StageFacts;
  closedAt: Date | null;
  lostReason: DealLostReason | null;
  lostNote: string | null;
};

/** The request of a move; `undefined` means not sent. */
export type StageMoveRequest = {
  to: StageFacts;
  lostReason?: DealLostReason | undefined;
  lostNote?: string | null | undefined;
};

/** Only the columns the move changes. */
export type StageMoveData = {
  stageId?: string;
  closedAt?: Date | null;
  lostReason?: DealLostReason | null;
  lostNote?: string | null;
};

export type StageMove = {
  /** True: one DealStageHistory row is written. False: only reason or note changed. */
  stageChanged: boolean;
  data: StageMoveData;
};

/**
 * Stage rules of a move (plan 5.4). Returns null when there is nothing to
 * write. Nobody reaches Won by hand, Super Admin included, and a won deal
 * does not move until feature 22. Entering Lost needs a reason (Other needs a
 * note) and sets `closedAt`; leaving it clears closedAt, reason and note. A
 * reason or note with any other stage is refused. `now` is the closing time.
 */
export function resolveStageMove(
  existing: StoredStage,
  request: StageMoveRequest,
  now: Date,
): StageMove | null {
  const { stage: from } = existing;
  const { to } = request;
  if (from.type === 'WON') throw new ConflictException(MSG_WON_LOCKED);
  if (to.type === 'WON') throw new ConflictException(MSG_WON_BY_PAYMENT);

  const sameStage = from.id === to.id;
  const sentReasonOrNote =
    request.lostReason !== undefined || request.lostNote !== undefined;

  if (to.type === 'OPEN') {
    if (sentReasonOrNote) {
      throw fieldError('lostReason', MSG_REASON_ONLY_LOST);
    }
    if (sameStage) return null;
    const data: StageMoveData = { stageId: to.id };
    if (from.type === 'LOST') {
      data.closedAt = null;
      data.lostReason = null;
      data.lostNote = null;
    }
    return { stageChanged: true, data };
  }

  // Target is Lost.
  const entering = from.type !== 'LOST';
  const reason = request.lostReason ?? (entering ? null : existing.lostReason);
  if (reason === null) throw fieldError('lostReason', MSG_NEEDS_REASON);
  const note =
    request.lostNote !== undefined
      ? request.lostNote
      : entering
        ? null
        : existing.lostNote;
  if (reason === 'OTHER' && (note === null || note.trim() === '')) {
    throw fieldError('lostNote', MSG_NEEDS_NOTE);
  }
  if (
    !entering &&
    sameStage &&
    reason === existing.lostReason &&
    note === existing.lostNote
  ) {
    return null;
  }
  const data: StageMoveData = {};
  if (!sameStage) data.stageId = to.id;
  if (entering) data.closedAt = now;
  if (reason !== existing.lostReason) data.lostReason = reason;
  if (note !== existing.lostNote) data.lostNote = note;
  return { stageChanged: !sameStage, data };
}
