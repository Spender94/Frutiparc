import { isEditable } from '@frutiback/mt-engine';

/**
 * Commandes tactiles affichées ou non : actives au premier toucher (pas à la souris), cachées dès
 * qu'une vraie touche du clavier sert (tablette avec clavier), de retour au toucher suivant. Une
 * frappe dans un champ de saisie (pseudo au clavier du téléphone) ne compte pas.
 */
export class TouchMode {
  active = false;

  constructor(
    target: Window = window,
    private readonly onChange: (active: boolean) => void = () => undefined,
  ) {
    target.addEventListener('pointerdown', (e) => {
      if ((e as PointerEvent).pointerType === 'touch') this.set(true);
    });
    target.addEventListener('keydown', (e) => {
      const k = e as KeyboardEvent;
      // 229 : touche « en cours de composition » des claviers virtuels Android.
      if (isEditable(k.target) || k.keyCode === 229) return;
      this.set(false);
    });
  }

  private set(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.onChange(active);
  }
}
