import {
  ARENA_COLORS,
  arenaConfig,
  type ArenaEvent,
  type ArenaFruit,
  type ArenaInput,
  ArenaSnake,
  type BoardSummary,
  BONUS,
  DOUBLE_MUL,
  fruitScore,
  type SnakeState,
} from '@frutiback/arena-core';
import { type ClientMessage, decodeServer, encodeClient, PROTOCOL_VERSION, type ServerMessage } from '@frutiback/arena-protocol';
import { EatPrediction } from './eatPrediction';
import { FixedStep } from './fixedStep';
import { InterpClock } from './interpClock';
import { NetWorld, TELEPORT } from './netWorld';
import { Prediction } from './prediction';
import { wakeServer } from './serverUrl';
import type { ArenaSource } from './source';

export type NetStatus = 'connecting' | 'online' | 'lost' | 'outdated';
/** Pendant que le serveur se réveille, on retente la connexion toutes les 2 s. */
const RETRY_MS = 2000;

/**
 * L'arène en ligne : touches envoyées au serveur, états reçus, autres serpents interpolés, et son
 * propre serpent anticipé (Prediction) puis recalé sur le serveur.
 */
export class NetArenaSource implements ArenaSource {
  readonly online = true;
  readonly alpha = 1;
  readonly width: number;
  readonly height: number;
  status: NetStatus = 'connecting';
  /** Instant (ms, performance.now) du dernier changement de statut : sert aux écrans d'attente. */
  statusSince = performance.now();
  playerId: number | null = null;
  board: BoardSummary | null = null;
  heat: Uint8Array | null = null;
  private readonly cfg = arenaConfig({ colors: ARENA_COLORS });
  private readonly world = new NetWorld(this.cfg);
  private readonly fixed = new FixedStep();
  private ws: WebSocket | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private events: ArenaEvent[] = [];
  /** Instant d'affichage des autres serpents, adapté aux à-coups de livraison. */
  private readonly interp = new InterpClock();
  private pseudo = '';
  private self: SnakeState | null = null;
  private fruitList: ArenaFruit[] = [];
  private prediction: Prediction | null = null;
  private readonly eat = new EatPrediction();
  /** Appel de /health toutes les 5 min en partie : Render ne compte peut-être pas le trafic WebSocket. */
  private keepAwake: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly url: string) {
    this.width = this.cfg.width;
    this.height = this.cfg.height;
  }

  get snakes() {
    return this.world.snakes;
  }

  get fruits() {
    return this.fruitList;
  }

  get bonuses() {
    return [...this.world.bonuses.values()];
  }

  get bombs() {
    return [...this.world.bombs.values()];
  }

  join(pseudo: string): void {
    if (this.ws && this.status === 'online' && pseudo === this.pseudo) {
      this.send({ t: 'respawn' });
      return;
    }
    this.pseudo = pseudo;
    this.reconnect();
  }

  /** (Re)connexion : nouveau hello, tout l'état sera renvoyé. */
  reconnect(): void {
    this.closeSocket();
    this.setStatus('connecting');
    this.world.clear();
    this.interp.reset();
    this.playerId = null;
    this.open();
  }

  private open(): void {
    const ws = new WebSocket(this.url);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => this.send({ t: 'hello', version: PROTOCOL_VERSION, pseudo: this.pseudo });
    ws.onmessage = (ev) => this.receive(decodeServer(new Uint8Array(ev.data as ArrayBuffer)));
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.status === 'online') this.setStatus('lost');
      // Serveur pas encore réveillé : on retente jusqu'à ce que l'écran d'attente abandonne.
      else if (this.status === 'connecting') this.retry = setTimeout(() => this.open(), RETRY_MS);
    };
    this.ws = ws;
  }

  private send(m: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(encodeClient(m));
  }

  private setStatus(s: NetStatus): void {
    if (this.status !== s) this.statusSince = performance.now();
    this.status = s;
    if (s === 'online' && this.keepAwake === null) this.keepAwake = setInterval(() => wakeServer(this.url), 5 * 60_000);
    if (s !== 'online' && this.keepAwake !== null) {
      clearInterval(this.keepAwake);
      this.keepAwake = null;
    }
  }

  private receive(m: ServerMessage): void {
    switch (m.t) {
      case 'welcome':
        // (Ré)apparition : le serveur renvoie tout comme neuf, on oublie ce qu'on avait reçu.
        this.world.clear();
        this.eat.reset();
        this.interp.reset();
        this.playerId = m.playerId;
        this.prediction = null;
        this.setStatus('online');
        break;
      case 'snapshot':
        this.world.apply(m);
        this.interp.onSnapshot(m.tick, performance.now());
        this.self = m.self;
        for (const uid of m.fruitsRemove) this.eat.confirm(uid);
        if (m.self && this.playerId !== null) {
          if (!this.prediction) {
            const own = this.world.snakes.get(this.playerId);
            if (own) {
              const ghost = new ArenaSnake(this.cfg, {
                id: own.id,
                name: own.name,
                isBot: false,
                colorIndex: own.colorIndex,
                pos: { x: own.x, y: own.y },
                ang: own.ang,
              });
              ghost.setBody(own.bodySamples());
              ghost.restore(m.self);
              this.prediction = new Prediction(ghost);
            }
          } else this.prediction.reconcile(m.self, m.ack);
        } else if (!m.self) this.prediction = null;
        for (const e of m.events) {
          // Sa propre mort : le joueur n'est oublié que dans update(), pour qu'ArenaMode, qui le lit
          // avant, reconnaisse l'événement comme le sien (écran de fin).
          if (e.type === 'death' && e.snake === this.playerId) this.prediction = null;
          // « glurps » déjà joué d'avance par la prédiction.
          if (e.type === 'eat' && e.snake === this.playerId && this.eat.takeSound()) continue;
          this.events.push(e);
        }
        break;
      case 'board':
        this.board = m.board;
        this.heat = m.heat;
        break;
      case 'error':
        this.setStatus(m.code === 'outdated' ? 'outdated' : 'lost');
        this.closeSocket();
        break;
    }
  }

  update(deltaT: number, input: () => ArenaInput, beforeStep: () => void): ArenaEvent[] {
    const out = this.events;
    this.events = [];
    for (const e of out) if (e.type === 'death' && e.snake === this.playerId) this.playerId = null;
    const steps = this.fixed.advance(deltaT);
    for (let i = 0; i < steps; i++) {
      beforeStep();
      const inp = input();
      if (this.status === 'online' && this.playerId !== null) {
        const sent = this.prediction ? this.prediction.step(inp) : { ...inp, drop: inp.drop ?? false, seq: 0 };
        this.send({ t: 'input', seq: sent.seq, turn: sent.turn, boost: sent.boost, drop: sent.drop ?? false });
      }
      this.world.tickBombs();
    }
    const now = performance.now();
    const meId = this.playerId;
    if (this.prediction && meId !== null) {
      const g = this.prediction.ghost;
      for (const f of this.eat.check(g, g.headWidth, this.world.fruits.values(), now)) {
        out.push({ type: 'eat', snake: meId, kind: f.kind, x: f.x, y: f.y, points: fruitScore(f, meId) * (g.hasEffect(BONUS.DOUBLE) ? DOUBLE_MUL : 1) });
      }
    }
    this.eat.expire(now);
    const renderTick = this.interp.renderTick(now);
    this.world.render(renderTick, this.prediction ? meId : null);
    if (this.prediction && meId !== null) {
      const vis = this.world.snakes.get(meId);
      const g = this.prediction.ghost;
      if (vis) {
        const d = this.prediction.display(deltaT * 40, now);
        vis.len = g.len;
        vis.ang = g.ang;
        vis.boosting = g.boosting;
        vis.effects = g.effects;
        // Grand saut (recalage d'un coup) : la tête est déplacée sans tracer de corps à travers.
        if (Math.hypot(d.x - vis.x, d.y - vis.y) > TELEPORT) {
          vis.x = d.x;
          vis.y = d.y;
        } else vis.followTo(d.x, d.y);
      }
    }
    this.applySelf();
    this.fruitList = this.listFruits();
    return out;
  }

  /** Compteurs du HUD (éliminations, bombe noire) recopiés de l'état complet reçu. */
  private applySelf(): void {
    const me = this.playerId !== null ? this.world.snakes.get(this.playerId) : undefined;
    if (!me || !this.self) return;
    me.kills = this.self.kills;
    me.blackBomb = this.self.blackBomb;
    me.bombProgress = this.self.bombProgress;
  }

  private listFruits(): ArenaFruit[] {
    return [...this.world.fruits.values()].filter((f) => !this.eat.isHidden(f.uid));
  }

  rumble(): void {}

  close(): void {
    this.setStatus('lost');
    this.closeSocket();
  }

  private closeSocket(): void {
    if (this.retry !== null) clearTimeout(this.retry);
    this.retry = null;
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}
