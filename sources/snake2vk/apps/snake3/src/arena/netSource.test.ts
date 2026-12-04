import type { ServerMessage, Snapshot } from '@frutiback/arena-protocol';
import { describe, expect, it } from 'vitest';
import { NetArenaSource } from './netSource';

function snap(over: Partial<Snapshot> = {}): Snapshot {
  return { t: 'snapshot', tick: 10, ack: 0, self: null, enter: [], update: [], leave: [], fruitsAdd: [], fruitsRemove: [], fruitsMove: [], bonusesAdd: [], bonusesRemove: [], bombsAdd: [], bombsRemove: [], events: [], ...over };
}

describe('NetArenaSource', () => {
  it('une réapparition (nouveau welcome) oublie tout ce qui avait été reçu', () => {
    const src = new NetArenaSource('ws://exemple.invalid');
    const receive = (m: ServerMessage) => (src as unknown as { receive(m: ServerMessage): void }).receive(m);
    receive({ t: 'welcome', playerId: 1, tick: 0, width: 6000, height: 6000 });
    receive(snap({ fruitsAdd: [{ uid: 7, kind: 1, x: 10, y: 10, value: 1, giant: false, dropped: false, owner: 0 }], bonusesAdd: [{ uid: 8, id: 5, x: 1, y: 1 }] }));
    src.update(0, () => ({ turn: 0, boost: false }), () => undefined);
    expect(src.fruits).toHaveLength(1);
    receive({ t: 'welcome', playerId: 2, tick: 50, width: 6000, height: 6000 });
    src.update(0, () => ({ turn: 0, boost: false }), () => undefined);
    expect(src.fruits).toHaveLength(0);
    expect(src.bonuses).toHaveLength(0);
    src.close();
  });

  it('sa propre mort reste reconnaissable par ArenaMode : le joueur est oublié pendant update', () => {
    const src = new NetArenaSource('ws://exemple.invalid');
    const receive = (m: ServerMessage) => (src as unknown as { receive(m: ServerMessage): void }).receive(m);
    receive({ t: 'welcome', playerId: 1, tick: 0, width: 6000, height: 6000 });
    receive(snap({ events: [{ type: 'death', snake: 1, killer: null, length: 12, x: 5, y: 5 }] }));
    // ArenaMode lit le joueur avant update, puis compare les morts reçues à cet identifiant.
    expect(src.playerId).toBe(1);
    const events = src.update(0, () => ({ turn: 0, boost: false }), () => undefined);
    expect(events).toContainEqual({ type: 'death', snake: 1, killer: null, length: 12, x: 5, y: 5 });
    expect(src.playerId).toBeNull();
    src.close();
  });
});
