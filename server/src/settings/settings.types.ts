import type { CurrencyOptions } from './currencies';

export type { CurrencyOptions };

/** Mirrored in client/src/types/index.ts. */
export type CurrencySettings = CurrencyOptions & {
  /** Supported, not active, sorted. */
  available: string[];
};
