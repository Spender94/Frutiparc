/**
 * Grille spatiale : retrouve vite les objets proches d'un point (tronçons, fruits) sans tout
 * parcourir. Elle est reconstruite à chaque pas : les objets bougent tous. Les cellules déjà vues
 * sont gardées (vides) : leur nombre est borné par la taille de l'arène.
 */
export class SpatialGrid<T> {
  private readonly cells = new Map<number, T[]>();

  constructor(private readonly cell: number) {}

  /** Vide les cellules en gardant leurs tableaux : rien à réallouer au pas suivant (moins de ramasse-miettes). */
  clear(): void {
    for (const list of this.cells.values()) list.length = 0;
  }

  insert(x: number, y: number, item: T): void {
    const k = this.key(Math.floor(x / this.cell), Math.floor(y / this.cell));
    const list = this.cells.get(k);
    if (list) list.push(item);
    else this.cells.set(k, [item]);
  }

  /** Objets des cellules qui touchent le carré [x ± r, y ± r] : à filtrer ensuite par distance. */
  near(x: number, y: number, r: number): T[] {
    const out: T[] = [];
    const c = this.cell;
    for (let cx = Math.floor((x - r) / c); cx <= Math.floor((x + r) / c); cx++) {
      for (let cy = Math.floor((y - r) / c); cy <= Math.floor((y + r) / c); cy++) {
        const list = this.cells.get(this.key(cx, cy));
        if (list) out.push(...list);
      }
    }
    return out;
  }

  private key(cx: number, cy: number): number {
    return (cx + 32768) * 65536 + (cy + 32768);
  }
}
