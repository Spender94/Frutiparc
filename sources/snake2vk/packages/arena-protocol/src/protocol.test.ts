import type { ArenaEvent } from '@frutiback/arena-core';
import { describe, expect, it } from 'vitest';
import {
  type ClientMessage,
  decodeClient,
  decodeServer,
  encodeClient,
  encodeServer,
  ProtocolError,
  type ServerMessage,
  type Snapshot,
} from './index';

const events: ArenaEvent[] = [
  { type: 'eat', snake: 3, kind: 12, x: 10.5, y: 20.25, points: 60 },
  { type: 'eat', snake: 3, kind: 300, x: 1, y: 2, points: 10000 },
  { type: 'death', snake: 3, killer: null, length: 14, x: 1, y: 2 },
  { type: 'death', snake: 4, killer: 3, length: 9, x: 1, y: 2 },
  { type: 'bonus', snake: 3, bonusId: 19, x: 5, y: 6 },
  { type: 'explosion', x: 7, y: 8, black: true },
  { type: 'blackBombReady', snake: 3 },
  { type: 'blackBombPlaced', snake: 3, x: 9, y: 10 },
  { type: 'spawn', snake: 5 },
  { type: 'fruitHop', uid: 77, fromX: 1, fromY: 2, x: 3, y: 4, delay: 6, blast: false },
  { type: 'thunder' },
];

const snapshot: Snapshot = {
  t: 'snapshot',
  tick: 123456,
  ack: 4321,
  self: {
    x: 1000.123456789,
    y: 2000.987654321,
    ang: 1.234567891,
    len: 42,
    growth: 0.3333333333,
    travel: 2.7182818,
    boostTicks: 5,
    boosting: true,
    kills: 2,
    blackBomb: true,
    bombProgress: 1,
    effects: [{ id: 7, remaining: 300 }],
  },
  enter: [
    {
      id: 9,
      name: 'Kiwi 2',
      isBot: false,
      colorIndex: 4,
      skin: 'squelette',
      x: 100.5,
      y: 200.5,
      ang: 0.5,
      len: 12,
      boosting: false,
      effects: [],
      body: [
        { x: 1.5, y: 2.5 },
        { x: 3.5, y: 4.5 },
      ],
    },
  ],
  update: [{ id: 10, x: 1, y: 2, ang: -0.25, len: 30, boosting: true, effects: [{ id: 9, remaining: 12 }] }],
  leave: [11, 12],
  fruitsAdd: [{ uid: 5, kind: 300, x: 1.5, y: 2.5, value: 0.5, giant: true, dropped: false, owner: 0 },
      { uid: 6, kind: 7, x: 3, y: 4, value: 0.25, giant: false, dropped: true, owner: 12 }],
  fruitsRemove: [6],
  fruitsMove: [{ uid: 7, x: 8.5, y: 9.5 }],
  bonusesAdd: [{ uid: 8, id: 28, x: 1, y: 2 }],
  bonusesRemove: [9],
  bombsAdd: [{ uid: 10, owner: 3, x: 1, y: 2, black: true, remaining: 119 }],
  bombsRemove: [11],
  events,
};

describe('arena-protocol', () => {
  it('messages du client : aller-retour', () => {
    const all: ClientMessage[] = [
      { t: 'hello', version: 1, pseudo: 'Élodie_42' },
      { t: 'input', seq: 4000000000, turn: -1, boost: true, drop: false },
      { t: 'input', seq: 1, turn: 1, boost: false, drop: true },
      { t: 'respawn' },
    ];
    for (const m of all) expect(decodeClient(encodeClient(m))).toEqual(m);
  });

  it('messages du serveur : aller-retour', () => {
    const all: ServerMessage[] = [
      { t: 'welcome', playerId: 9, tick: 400, width: 6000, height: 6000 },
      snapshot,
      { t: 'snapshot', tick: 1, ack: 0, self: null, enter: [], update: [], leave: [], fruitsAdd: [], fruitsRemove: [], fruitsMove: [], bonusesAdd: [], bonusesRemove: [], bombsAdd: [], bombsRemove: [], events: [] },
      {
        t: 'board',
        board: {
          top: [{ id: 1, name: 'kiwi', len: 30, score: 1234567, colorIndex: 2, isBot: true }],
          me: { rank: 14, entry: { id: 9, name: 'moi', len: 10, score: 0, colorIndex: 4, isBot: false } },
          humans: 3,
          bots: 17,
        },
        heat: Uint8Array.from({ length: 576 }, (_, i) => i % 256),
      },
      { t: 'board', board: { top: [], me: null, humans: 0, bots: 0 }, heat: new Uint8Array(0) },
      { t: 'error', code: 'rate_limited' },
    ];
    for (const m of all) expect(decodeServer(encodeServer(m))).toEqual(m);
  });

  it('un très long serpent (1 500 points de corps) passe intact', () => {
    const body = Array.from({ length: 1500 }, (_, i) => ({ x: i + 0.5, y: 3000 - i }));
    const big: Snapshot = { ...snapshot, enter: [{ ...snapshot.enter[0]!, body }] };
    const back = decodeServer(encodeServer(big)) as Snapshot;
    expect(back.enter[0]!.body).toEqual(body);
  });

  it('un input tient dans un message client et reste petit', () => {
    expect(encodeClient({ t: 'input', seq: 7, turn: 0, boost: false, drop: false }).length).toBeLessThanOrEqual(8);
  });

  it('rejette un message tronqué, inconnu, trop long ou mal encodé', () => {
    const ok = encodeClient({ t: 'hello', version: 1, pseudo: 'kiwi' });
    expect(() => decodeClient(ok.subarray(0, ok.length - 1))).toThrow(ProtocolError);
    expect(() => decodeClient(Uint8Array.of(99))).toThrow(ProtocolError);
    expect(() => decodeClient(Uint8Array.of(...ok, 0))).toThrow(ProtocolError);
    expect(() => decodeClient(Uint8Array.of(1, 1, 0, 2, 0xff, 0xfe))).toThrow(ProtocolError);
    expect(() => decodeClient(new Uint8Array(0))).toThrow(ProtocolError);
    expect(() => decodeServer(Uint8Array.of(11, 1))).toThrow(ProtocolError);
  });
});
