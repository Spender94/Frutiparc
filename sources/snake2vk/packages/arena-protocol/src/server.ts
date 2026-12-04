import type { ActiveEffect, ArenaEvent, BoardEntry, SnakeState } from '@frutiback/arena-core';
import { ByteReader, ByteWriter, ProtocolError } from './bytes';
import { CODE, ERROR_CODES, type NetSnakeEnter, type NetSnakeHead, type ServerMessage, type Snapshot } from './messages';

const EVENT_CODE = {
  eat: 1,
  death: 2,
  bonus: 3,
  explosion: 4,
  blackBombReady: 5,
  blackBombPlaced: 6,
  spawn: 7,
  fruitHop: 8,
  thunder: 9,
} as const;

function writeEffects(w: ByteWriter, effects: readonly ActiveEffect[]): void {
  w.list(effects, (e) => {
    w.u8(e.id);
    w.u16(e.remaining);
  });
}

function readEffects(r: ByteReader): ActiveEffect[] {
  return r.list(() => ({ id: r.u8(), remaining: r.u16() }));
}

function writeHead(w: ByteWriter, s: NetSnakeHead): void {
  w.u32(s.id);
  w.f32(s.x);
  w.f32(s.y);
  w.f32(s.ang);
  w.u16(s.len);
  w.bool(s.boosting);
  writeEffects(w, s.effects);
}

function readHead(r: ByteReader): NetSnakeHead {
  return { id: r.u32(), x: r.f32(), y: r.f32(), ang: r.f32(), len: r.u16(), boosting: r.bool(), effects: readEffects(r) };
}

function writeEnter(w: ByteWriter, s: NetSnakeEnter): void {
  writeHead(w, s);
  w.str(s.name);
  w.bool(s.isBot);
  w.u8(s.colorIndex);
  w.str(s.skin ?? '');
  w.list(s.body, (p) => {
    w.f32(p.x);
    w.f32(p.y);
  });
}

function readEnter(r: ByteReader): NetSnakeEnter {
  const head = readHead(r);
  const name = r.str();
  const isBot = r.bool();
  const colorIndex = r.u8();
  const skin = r.str();
  const body = r.list(() => ({ x: r.f32(), y: r.f32() }));
  return { ...head, name, isBot, colorIndex, skin: skin === '' ? null : skin, body };
}

/** État complet de son propre serpent : en float64, pour que la prédiction retombe exactement. */
function writeSelf(w: ByteWriter, s: SnakeState): void {
  w.f64(s.x);
  w.f64(s.y);
  w.f64(s.ang);
  w.u16(s.len);
  w.f64(s.growth);
  w.f64(s.travel);
  w.u16(s.boostTicks);
  w.bool(s.boosting);
  w.u16(s.kills);
  w.bool(s.blackBomb);
  w.u8(s.bombProgress);
  writeEffects(w, s.effects);
}

function readSelf(r: ByteReader): SnakeState {
  return {
    x: r.f64(),
    y: r.f64(),
    ang: r.f64(),
    len: r.u16(),
    growth: r.f64(),
    travel: r.f64(),
    boostTicks: r.u16(),
    boosting: r.bool(),
    kills: r.u16(),
    blackBomb: r.bool(),
    bombProgress: r.u8(),
    effects: readEffects(r),
  };
}

function writeEvent(w: ByteWriter, e: ArenaEvent): void {
  w.u8(EVENT_CODE[e.type]);
  switch (e.type) {
    case 'eat':
      w.u32(e.snake);
      w.u16(e.kind);
      w.f32(e.x);
      w.f32(e.y);
      w.u16(e.points);
      break;
    case 'death':
      w.u32(e.snake);
      // 0 : pas de tueur (les ids commencent à 1).
      w.u32(e.killer ?? 0);
      w.u16(e.length);
      w.f32(e.x);
      w.f32(e.y);
      break;
    case 'bonus':
      w.u32(e.snake);
      w.u8(e.bonusId);
      w.f32(e.x);
      w.f32(e.y);
      break;
    case 'explosion':
      w.f32(e.x);
      w.f32(e.y);
      w.bool(e.black);
      break;
    case 'blackBombReady':
      w.u32(e.snake);
      break;
    case 'blackBombPlaced':
      w.u32(e.snake);
      w.f32(e.x);
      w.f32(e.y);
      break;
    case 'spawn':
      w.u32(e.snake);
      break;
    case 'fruitHop':
      w.u32(e.uid);
      w.f32(e.fromX);
      w.f32(e.fromY);
      w.f32(e.x);
      w.f32(e.y);
      w.u8(e.delay);
      w.bool(e.blast);
      break;
    case 'thunder':
      break;
  }
}

function readEvent(r: ByteReader): ArenaEvent {
  const code = r.u8();
  switch (code) {
    case EVENT_CODE.eat:
      return { type: 'eat', snake: r.u32(), kind: r.u16(), x: r.f32(), y: r.f32(), points: r.u16() };
    case EVENT_CODE.death: {
      const snake = r.u32();
      const killer = r.u32();
      return { type: 'death', snake, killer: killer === 0 ? null : killer, length: r.u16(), x: r.f32(), y: r.f32() };
    }
    case EVENT_CODE.bonus:
      return { type: 'bonus', snake: r.u32(), bonusId: r.u8(), x: r.f32(), y: r.f32() };
    case EVENT_CODE.explosion:
      return { type: 'explosion', x: r.f32(), y: r.f32(), black: r.bool() };
    case EVENT_CODE.blackBombReady:
      return { type: 'blackBombReady', snake: r.u32() };
    case EVENT_CODE.blackBombPlaced:
      return { type: 'blackBombPlaced', snake: r.u32(), x: r.f32(), y: r.f32() };
    case EVENT_CODE.spawn:
      return { type: 'spawn', snake: r.u32() };
    case EVENT_CODE.fruitHop:
      return { type: 'fruitHop', uid: r.u32(), fromX: r.f32(), fromY: r.f32(), x: r.f32(), y: r.f32(), delay: r.u8(), blast: r.bool() };
    case EVENT_CODE.thunder:
      return { type: 'thunder' };
    default:
      throw new ProtocolError('événement inconnu');
  }
}

function writeSnapshot(w: ByteWriter, s: Snapshot): void {
  w.u32(s.tick);
  w.u32(s.ack);
  w.bool(s.self !== null);
  if (s.self) writeSelf(w, s.self);
  w.list(s.enter, (e) => writeEnter(w, e));
  w.list(s.update, (u) => writeHead(w, u));
  w.list(s.leave, (id) => w.u32(id));
  w.list(s.fruitsAdd, (f) => {
    w.u32(f.uid);
    w.u16(f.kind);
    w.f32(f.x);
    w.f32(f.y);
    w.f32(f.value);
    w.u8((f.giant ? 1 : 0) + (f.dropped ? 2 : 0) + (f.owner !== 0 ? 4 : 0));
    if (f.owner !== 0) w.u32(f.owner);
  });
  w.list(s.fruitsRemove, (uid) => w.u32(uid));
  w.list(s.fruitsMove, (m) => {
    w.u32(m.uid);
    w.f32(m.x);
    w.f32(m.y);
  });
  w.list(s.bonusesAdd, (b) => {
    w.u32(b.uid);
    w.u8(b.id);
    w.f32(b.x);
    w.f32(b.y);
  });
  w.list(s.bonusesRemove, (uid) => w.u32(uid));
  w.list(s.bombsAdd, (b) => {
    w.u32(b.uid);
    w.u32(b.owner);
    w.f32(b.x);
    w.f32(b.y);
    w.bool(b.black);
    w.u16(b.remaining);
  });
  w.list(s.bombsRemove, (uid) => w.u32(uid));
  w.list(s.events, (e) => writeEvent(w, e));
}

function readSnapshot(r: ByteReader): Snapshot {
  const tick = r.u32();
  const ack = r.u32();
  const self = r.bool() ? readSelf(r) : null;
  return {
    t: 'snapshot',
    tick,
    ack,
    self,
    enter: r.list(() => readEnter(r)),
    update: r.list(() => readHead(r)),
    leave: r.list(() => r.u32()),
    fruitsAdd: r.list(() => {
      const uid = r.u32();
      const kind = r.u16();
      const x = r.f32();
      const y = r.f32();
      const value = r.f32();
      const flags = r.u8();
      const owner = (flags & 4) !== 0 ? r.u32() : 0;
      return { uid, kind, x, y, value, giant: (flags & 1) !== 0, dropped: (flags & 2) !== 0, owner };
    }),
    fruitsRemove: r.list(() => r.u32()),
    fruitsMove: r.list(() => ({ uid: r.u32(), x: r.f32(), y: r.f32() })),
    bonusesAdd: r.list(() => ({ uid: r.u32(), id: r.u8(), x: r.f32(), y: r.f32() })),
    bonusesRemove: r.list(() => r.u32()),
    bombsAdd: r.list(() => ({ uid: r.u32(), owner: r.u32(), x: r.f32(), y: r.f32(), black: r.bool(), remaining: r.u16() })),
    bombsRemove: r.list(() => r.u32()),
    events: r.list(() => readEvent(r)),
  };
}

function writeEntry(w: ByteWriter, e: BoardEntry): void {
  w.u32(e.id);
  w.str(e.name);
  w.u16(e.len);
  w.u32(e.score);
  w.u8(e.colorIndex);
  w.bool(e.isBot);
}

function readEntry(r: ByteReader): BoardEntry {
  return { id: r.u32(), name: r.str(), len: r.u16(), score: r.u32(), colorIndex: r.u8(), isBot: r.bool() };
}

export function encodeServer(m: ServerMessage): Uint8Array<ArrayBuffer> {
  const w = new ByteWriter();
  switch (m.t) {
    case 'welcome':
      w.u8(CODE.WELCOME);
      w.u32(m.playerId);
      w.u32(m.tick);
      w.u16(m.width);
      w.u16(m.height);
      break;
    case 'snapshot':
      w.u8(CODE.SNAPSHOT);
      writeSnapshot(w, m);
      break;
    case 'board':
      w.u8(CODE.BOARD);
      w.list(m.board.top, (e) => writeEntry(w, e));
      // 0 : pas de place (le joueur n'a pas de serpent).
      w.u16(m.board.me?.rank ?? 0);
      if (m.board.me) writeEntry(w, m.board.me.entry);
      w.u16(m.board.humans);
      w.u16(m.board.bots);
      w.list([...m.heat], (v) => w.u8(v));
      break;
    case 'error':
      w.u8(CODE.ERROR);
      w.u8(ERROR_CODES.indexOf(m.code));
      break;
  }
  return w.bytes();
}

export function decodeServer(b: Uint8Array): ServerMessage {
  const r = new ByteReader(b);
  let m: ServerMessage;
  switch (r.u8()) {
    case CODE.WELCOME:
      m = { t: 'welcome', playerId: r.u32(), tick: r.u32(), width: r.u16(), height: r.u16() };
      break;
    case CODE.SNAPSHOT:
      m = readSnapshot(r);
      break;
    case CODE.BOARD: {
      const top = r.list(() => readEntry(r));
      const rank = r.u16();
      const me = rank === 0 ? null : { rank, entry: readEntry(r) };
      const humans = r.u16();
      const bots = r.u16();
      const heat = Uint8Array.from(r.list(() => r.u8()));
      m = { t: 'board', board: { top, me, humans, bots }, heat };
      break;
    }
    case CODE.ERROR: {
      const code = ERROR_CODES[r.u8()];
      if (!code) throw new ProtocolError('erreur inconnue');
      m = { t: 'error', code };
      break;
    }
    default:
      throw new ProtocolError('type inconnu');
  }
  r.end();
  return m;
}
