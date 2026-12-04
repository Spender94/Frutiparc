/**
 * Équivalent de l'objet `Key` de Flash : on interroge l'état des touches à chaque image.
 * Les codes sont les `keyCode` historiques (37 = gauche, 49 = « 1 »…), ce qui permet
 * de reprendre tels quels les tableaux de configuration des jeux.
 */
export const Key = {
  BACKSPACE: 8,
  ENTER: 13,
  SHIFT: 16,
  ESCAPE: 27,
  SPACE: 32,
  LEFT: 37,
  UP: 38,
  RIGHT: 39,
  DOWN: 40,
} as const;

/** Vrai si l'événement vient d'un champ où l'on tape du texte (pseudo au clavier du téléphone). */
export function isEditable(target: EventTarget | null): boolean {
  const el = target as { tagName?: string; isContentEditable?: boolean } | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable === true);
}

export class Keyboard {
  private readonly down = new Set<number>();
  /** Touches relâchées avant d'avoir été vues par une image : retirées à la fin de l'image. */
  private readonly releasedEarly = new Set<number>();
  private readonly fresh = new Set<number>();
  /** Touches tenues par les commandes tactiles, cumulées avec le vrai clavier. */
  private readonly virtual = new Set<number>();
  /** Appuis tactiles brefs : vus pendant une image. */
  private readonly taps = new Set<number>();
  private readonly blocked = new Set<number>([Key.SPACE, Key.LEFT, Key.UP, Key.RIGHT, Key.DOWN]);

  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      if (isEditable(e.target)) return;
      if (!this.down.has(e.keyCode)) this.fresh.add(e.keyCode);
      this.down.add(e.keyCode);
      this.releasedEarly.delete(e.keyCode);
      if (this.blocked.has(e.keyCode)) e.preventDefault();
    });
    target.addEventListener('keyup', (e) => {
      // Un appui très bref (plus court qu'une image) doit quand même être vu une fois.
      if (this.fresh.has(e.keyCode)) this.releasedEarly.add(e.keyCode);
      else this.down.delete(e.keyCode);
    });
    // Évite les touches « collées » quand la fenêtre perd le focus.
    target.addEventListener('blur', () => {
      this.down.clear();
      this.fresh.clear();
      this.releasedEarly.clear();
      this.virtual.clear();
      this.taps.clear();
    });
  }

  /** Touches dont le navigateur ne doit pas faire son effet (touches de jeu choisies par le joueur). */
  block(codes: Iterable<number>): void {
    for (const code of codes) this.blocked.add(code);
  }

  press(code: number): void {
    this.virtual.add(code);
  }

  release(code: number): void {
    this.virtual.delete(code);
  }

  /** Appui bref (bouton tactile) : la touche est vue pendant la prochaine image. */
  tap(code: number): void {
    this.taps.add(code);
  }

  releaseVirtual(): void {
    this.virtual.clear();
  }

  isDown(code: number): boolean {
    return this.down.has(code) || this.virtual.has(code) || this.taps.has(code);
  }

  /** À appeler une fois par image, après la logique du jeu. */
  endFrame(): void {
    for (const code of this.releasedEarly) this.down.delete(code);
    this.releasedEarly.clear();
    this.fresh.clear();
    this.taps.clear();
  }
}
