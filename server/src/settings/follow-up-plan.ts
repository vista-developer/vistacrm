/**
 * The FOLLOW_UP_PLAN setting (plan 15, 5.4): pure data and a parser, shared by
 * the settings service, the plan service and the DTO. A missing row means the
 * default. A stored value that does not parse is never repaired.
 */
import {
  FOLLOW_UP_STEP_DAY_MAX,
  FOLLOW_UP_STEPS_MAX,
  FOLLOW_UP_TITLE_MAX_LENGTH,
} from '../common/constants';
import { FollowUpType } from '../generated/prisma/client';

export const PLAN_START_STATUSES = ['ATC', 'CONTACTED'] as const;
export type PlanStartStatus = (typeof PLAN_START_STATUSES)[number];

export type FollowUpPlanStep = {
  day: number;
  type: FollowUpType;
  title: string;
};

/** Value of the FOLLOW_UP_PLAN setting, as stored. */
export type FollowUpPlanSetting = {
  enabled: boolean;
  startStatuses: PlanStartStatus[];
  /** ISO weekdays, 1 Monday to 7 Sunday, ascending. */
  daysOff: number[];
  /** Ascending by day. */
  steps: FollowUpPlanStep[];
};

export const DEFAULT_FOLLOW_UP_PLAN: Readonly<FollowUpPlanSetting> = {
  enabled: true,
  startStatuses: ['ATC', 'CONTACTED'],
  daysOff: [6, 7],
  steps: [1, 2, 3, 4, 5].map((day) => ({
    day,
    type: FollowUpType.CALL,
    title: `Follow-up day ${day}`,
  })),
};

export function copyOfPlanSetting(
  setting: Readonly<FollowUpPlanSetting>,
): FollowUpPlanSetting {
  return {
    enabled: setting.enabled,
    startStatuses: [...setting.startStatuses],
    daysOff: [...setting.daysOff],
    steps: setting.steps.map((step) => ({ ...step })),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStartStatus(value: unknown): value is PlanStartStatus {
  return PLAN_START_STATUSES.some((status) => status === value);
}

function isFollowUpType(value: unknown): value is FollowUpType {
  return Object.values(FollowUpType).some((type) => type === value);
}

function parseStep(value: unknown): FollowUpPlanStep | null {
  if (!isRecord(value)) return null;
  const { day, type, title } = value;
  if (
    typeof day !== 'number' ||
    !Number.isInteger(day) ||
    day < 1 ||
    day > FOLLOW_UP_STEP_DAY_MAX ||
    !isFollowUpType(type) ||
    typeof title !== 'string' ||
    title.trim() === '' ||
    title.length > FOLLOW_UP_TITLE_MAX_LENGTH
  ) {
    return null;
  }
  return { day, type, title };
}

/**
 * Checks the stored JSON: `enabled` a boolean; `startStatuses` unique ticked
 * statuses; `daysOff` unique weekdays 1 to 7, never all seven (no day would be
 * left to move to); `steps` 1 to 15 with unique days. Null for anything else.
 */
export function parseFollowUpPlanSetting(
  value: unknown,
): FollowUpPlanSetting | null {
  if (!isRecord(value)) return null;
  const { enabled, startStatuses, daysOff, steps } = value;
  if (
    typeof enabled !== 'boolean' ||
    !Array.isArray(startStatuses) ||
    !Array.isArray(daysOff) ||
    !Array.isArray(steps)
  ) {
    return null;
  }
  const statuses: PlanStartStatus[] = [];
  for (const status of startStatuses as unknown[]) {
    if (!isStartStatus(status) || statuses.includes(status)) return null;
    statuses.push(status);
  }
  const off: number[] = [];
  for (const day of daysOff as unknown[]) {
    if (
      typeof day !== 'number' ||
      !Number.isInteger(day) ||
      day < 1 ||
      day > 7 ||
      off.includes(day)
    ) {
      return null;
    }
    off.push(day);
  }
  if (off.length === 7) return null;
  if (steps.length < 1 || steps.length > FOLLOW_UP_STEPS_MAX) return null;
  const parsed: FollowUpPlanStep[] = [];
  for (const raw of steps as unknown[]) {
    const step = parseStep(raw);
    if (step === null || parsed.some(({ day }) => day === step.day)) {
      return null;
    }
    parsed.push(step);
  }
  return {
    enabled,
    startStatuses: statuses,
    daysOff: off.sort((a, b) => a - b),
    steps: parsed.sort((a, b) => a.day - b.day),
  };
}
