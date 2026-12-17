import type { CurrencyOptions } from './currencies';
import type { FollowUpPlanSetting } from './follow-up-plan';

export type { CurrencyOptions };

/** Mirrored in client/src/types/index.ts. */
export type CurrencySettings = CurrencyOptions & {
  /** Supported, not active, sorted. */
  available: string[];
};

/** The follow-up plan as the settings page reads and saves it. */
export type FollowUpPlanSettings = FollowUpPlanSetting & {
  /** Null until the first save. Sent back on save to detect another editor. */
  updatedAt: string | null;
};
