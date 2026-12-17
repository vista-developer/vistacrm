import type {
  LeadStatus,
  LeadUnqualifiedReason,
} from '../generated/prisma/client';
import { fieldError } from '../common/errors/field-error';

export const MSG_NEEDS_REASON = 'Choose a reason';
export const MSG_NEEDS_NOTE = 'Add a short note';
export const MSG_REASON_ONLY_UNQUALIFIED =
  'A reason is only for unqualified or junk leads';
export const MSG_REASON_NOT_LISTED = 'Choose a reason from the list';

type ClosedStatus = 'UNQUALIFIED' | 'JUNK';

/** The reasons each status offers. OTHER fits both and needs a note. */
const REASONS: Record<ClosedStatus, readonly LeadUnqualifiedReason[]> = {
  UNQUALIFIED: [
    'NOT_INTERESTED',
    'NO_BUDGET',
    'SERVICE_NOT_OFFERED',
    'CHOSE_ANOTHER_FIRM',
    'UNREACHABLE',
    'DUPLICATE',
    'OTHER',
  ],
  JUNK: [
    'SPAM',
    'INVALID_DETAILS',
    'JOB_SEEKER',
    'COMPETITOR',
    'AFFILIATE',
    'OTHER',
  ],
};

function isClosed(status: LeadStatus): status is ClosedStatus {
  return status === 'UNQUALIFIED' || status === 'JUNK';
}

export type StoredStatus = {
  status: LeadStatus;
  unqualifiedReason: LeadUnqualifiedReason | null;
  unqualifiedNote: string | null;
};

/** The status part of an update request; `undefined` means unchanged. */
export type StatusRequest = {
  status?: LeadStatus | undefined;
  unqualifiedReason?: LeadUnqualifiedReason | undefined;
  unqualifiedNote?: string | null | undefined;
};

/** Only the columns the request changes. */
export type StatusChange = {
  status?: LeadStatus;
  unqualifiedReason?: LeadUnqualifiedReason | null;
  unqualifiedNote?: string | null;
};

/**
 * Status rules of an update (plan 5.3). Any of the settable statuses may follow
 * any other. Entering UNQUALIFIED or JUNK needs one of its own reasons, and
 * OTHER needs a note. Leaving them clears reason and note. While already there,
 * reason or note can change without `status`; a stored reason stays valid. Moving from OTHER to another reason keeps the
 * stored note unless a new one is sent. Throws 400 on the field in error.
 */
export function resolveStatus(
  existing: StoredStatus,
  request: StatusRequest,
): StatusChange {
  const target = request.status ?? existing.status;
  const sentReasonOrNote =
    request.unqualifiedReason !== undefined ||
    request.unqualifiedNote !== undefined;

  if (!isClosed(target)) {
    if (sentReasonOrNote) {
      throw fieldError('unqualifiedReason', MSG_REASON_ONLY_UNQUALIFIED);
    }
    const change: StatusChange = {};
    if (request.status !== undefined) change.status = request.status;
    if (isClosed(existing.status)) {
      change.unqualifiedReason = null;
      change.unqualifiedNote = null;
    }
    return change;
  }

  const entering = existing.status !== target;
  const reason =
    request.unqualifiedReason ?? (entering ? null : existing.unqualifiedReason);
  if (reason === null) throw fieldError('unqualifiedReason', MSG_NEEDS_REASON);
  if (
    (entering || reason !== existing.unqualifiedReason) &&
    !REASONS[target].includes(reason)
  ) {
    throw fieldError('unqualifiedReason', MSG_REASON_NOT_LISTED);
  }
  const note =
    request.unqualifiedNote !== undefined
      ? request.unqualifiedNote
      : entering
        ? null
        : existing.unqualifiedNote;
  if (reason === 'OTHER' && (note === null || note.trim() === '')) {
    throw fieldError('unqualifiedNote', MSG_NEEDS_NOTE);
  }
  return {
    ...(request.status === undefined ? {} : { status: request.status }),
    unqualifiedReason: reason,
    unqualifiedNote: note,
  };
}
