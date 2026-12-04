export type HapticKind = 'tap' | 'bonus' | 'death';

const PATTERNS: Record<HapticKind, number[]> = {
  tap: [8],
  bonus: [25],
  death: [60, 40, 90],
};

export function hapticPattern(kind: HapticKind): number[] {
  return PATTERNS[kind];
}

/** Vibration (Android ; Safari sur iPhone n'en a pas), seulement quand on joue au toucher. */
export function vibrate(kind: HapticKind, active: boolean, nav: { vibrate?: (p: number[]) => boolean } | undefined): void {
  if (!active || !nav?.vibrate) return;
  try {
    nav.vibrate(PATTERNS[kind]);
  } catch {
    // Refusé (pas de geste récent, réglage du téléphone) : sans importance.
  }
}
