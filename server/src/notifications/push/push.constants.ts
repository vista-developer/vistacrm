import type { VapidConfig } from '../../common/config/env';

/** Injection token for the VAPID settings; null when push is off. */
export const PUSH_CONFIG = Symbol('PUSH_CONFIG');
export type PushConfigValue = VapidConfig | null;
