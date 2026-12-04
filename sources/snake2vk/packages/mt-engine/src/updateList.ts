/**
 * `asml.UpdateList` : fonctions appelées à chaque image, retirables pendant l'itération.
 * Le code d'origine enregistre des couples (objet, fonction) ; ici une fonction suffit.
 */
export type Update = () => void;

export class UpdateList {
  private items: Update[] = [];

  push(fn: Update): void {
    this.items.push(fn);
  }

  remove(fn: Update): void {
    this.items = this.items.filter((f) => f !== fn);
  }

  main(): void {
    for (const fn of [...this.items]) fn();
  }

  clear(): void {
    this.items = [];
  }
}
