import type { NetStatus } from './netSource';

/** « Le serveur se réveille » après 2 s sans réponse ; secours hors ligne proposé après 60 s. */
export const WAKING_AFTER_MS = 2000;
export const FAIL_AFTER_MS = 60_000;

export type ConnectView = 'none' | 'connecting' | 'waking' | 'failed' | 'lost' | 'outdated';

export function connectView(status: NetStatus, since: number, now: number): ConnectView {
  if (status === 'online') return 'none';
  if (status === 'lost') return 'lost';
  if (status === 'outdated') return 'outdated';
  const t = now - since;
  return t >= FAIL_AFTER_MS ? 'failed' : t >= WAKING_AFTER_MS ? 'waking' : 'connecting';
}
