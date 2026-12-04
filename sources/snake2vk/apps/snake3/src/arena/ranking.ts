export type RankMove = 'up' | 'down';

/**
 * Qui a gagné ou perdu des places entre deux classements (listes d'ids, du premier au dernier).
 * Un serpent absent de l'un des deux (arrivée, mort) n'est pas marqué.
 */
export function rankMoves(prev: readonly number[], next: readonly number[]): Map<number, RankMove> {
  const moves = new Map<number, RankMove>();
  next.forEach((id, i) => {
    const before = prev.indexOf(id);
    if (before < 0) return;
    if (i < before) moves.set(id, 'up');
    else if (i > before) moves.set(id, 'down');
  });
  return moves;
}
