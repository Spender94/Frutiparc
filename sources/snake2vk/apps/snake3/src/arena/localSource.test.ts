import { describe, expect, it } from 'vitest';
import { LocalArenaSource } from './localSource';

describe('LocalArenaSource', () => {
  it('fait avancer l’arène à 40 pas/s avec les touches du joueur', () => {
    const src = new LocalArenaSource(1);
    src.join('Moi', null);
    const id = src.playerId!;
    const x0 = src.snakes.get(id)!.x;
    let reads = 0;
    let befores = 0;
    src.update(0.1, () => (reads++, { turn: 0, boost: false }), () => befores++);
    expect(reads).toBe(4);
    expect(befores).toBe(4);
    expect(src.snakes.get(id)!.x).not.toBe(x0);
    expect(src.board?.me?.entry.id).toBe(id);
    expect(src.heat).toHaveLength(24 * 24);
  });

  it('oublie le joueur à sa mort', () => {
    const src = new LocalArenaSource(1);
    src.join('Moi', null);
    const id = src.playerId!;
    (src as unknown as { arena: { leave(id: number): void } }).arena.leave(id);
    const events = src.update(0.025, () => ({ turn: 0, boost: false }), () => undefined);
    expect(events.some((e) => e.type === 'death' && e.snake === id)).toBe(true);
    expect(src.playerId).toBeNull();
  });
});
