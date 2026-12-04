import {
  type ActiveEffect,
  type ArenaSnake,
  BLACK_BOMB_KILLS,
  DEBUFF,
  BOARD_SIZE,
  type BoardEntry,
  type BoardSummary,
  BONUS,
  HEAT_CELLS,
  STEP,
  TICKS_PER_SECOND,
} from '@frutiback/arena-core';
import { BitmapText, Container, Graphics, type Sprite, Text, type TextStyleOptions } from 'pixi.js';
import type { Library } from '../game/assets';
import { HEIGHT, WIDTH } from '../game/const';
import type { HudPlacement } from './hudPlacement';
import { FONT } from '../game/context';
import { drawPerson } from './arenaViews';
import { ARENA_PALETTE } from './palette';
import { type RankMove, rankMoves } from './ranking';

const BOARD_WIDTH = 170;
const ROW_HEIGHT = 13;
/** Opacité des lignes des autres serpents : un peu en retrait de la ligne du joueur, mais lisibles. */
const ROW_ALPHA = 0.85;
/** Fond sombre du classement : le texte blanc reste lisible sur les terrains clairs. */
const BACKDROP_COLOR = 0x1f4a00;
const BACKDROP_ALPHA = 0.45;
const BACKDROP_PAD = 4;
/** Durée de la flèche ▲▼ d'un changement de place, en images. */
const ARROW_FRAMES = 70;
const ME_COLOR = 0xfff8b0;
const UP_COLOR = 0x2ecc40;
const DOWN_COLOR = 0xff4136;

/** Diamètre de la mini-carte ronde. L'arène (un carré) y tient en entier : ses coins touchent le cercle. */
const MAP_SIZE = 110;
const MAP_SIDE = MAP_SIZE / Math.SQRT2;
const MAP_PAD = (MAP_SIZE - MAP_SIDE) / 2;
/** Nom affiché au plus, en caractères, avant « … » (pour ne pas mordre sur les longueurs). */
const NAME_MAX = 12;
const HEAT_COLOR = 0xaaff3c;
/** Mini-serpent du joueur sur la carte : son vrai tracé, grossi (la carte réduit plus de 60 fois). */
const ICON_SCALE = 0.055;
/** Longueur de tracé reprise au plus (px dans l'arène), pour que l'icône reste petite. */
const ICON_MAX_PATH = 350;

function style(size: number, stroke = 3): TextStyleOptions {
  return { fontFamily: FONT, fontWeight: 'bold', fontSize: size, fill: 0xffffff, stroke: { color: 0x1f4a00, width: stroke } };
}

/** Hauteur du fond du classement : ses lignes, la ligne du joueur sorti du top, « N joueurs · M bots » en ligne. */
export function boardBackdropHeight(rows: number, extra: boolean, online: boolean): number {
  if (rows === 0) return 0;
  let h = rows * ROW_HEIGHT;
  if (extra) h += ROW_HEIGHT * 1.6 + 3;
  if (online) h += 3 + 4 + ROW_HEIGHT;
  return h + BACKDROP_PAD * 2;
}

function shorten(name: string, max = NAME_MAX): string {
  const chars = [...name];
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : name;
}

/** « 3 joueurs · 17 bots » sous le classement (en ligne seulement). */
export function playersLabel(humans: number, bots: number): string {
  const p = `${humans} joueur${humans > 1 ? 's' : ''}`;
  return bots > 0 ? `${p} · ${bots} bot${bots > 1 ? 's' : ''}` : p;
}

function setText(t: Text | BitmapText, s: string): void {
  if (t.text !== s) t.text = s;
}

/**
 * Une ligne du classement : elle glisse vers sa place, avec une flèche ▲▼ quand elle en change.
 *
 * Textes en police bitmap : leurs lettres sont dessinées une fois pour toutes les lignes. En
 * `Text`, chacune des 40 étiquettes du classement était mesurée et dessinée à part à l'ouverture
 * de l'Arène, puis envoyée à la carte graphique : une part de l'à-coup du démarrage.
 */
class BoardRow {
  readonly view = new Container();
  private readonly arrow = new BitmapText({ text: '', style: style(9, 2) });
  private readonly dot = new Graphics();
  private readonly rank = new BitmapText({ text: '', style: style(10, 2) });
  private readonly label = new BitmapText({ text: '', style: style(10, 2) });
  private readonly len = new BitmapText({ text: '', style: style(10, 2) });
  private y = -1;
  private targetY = 0;
  private arrowT = 0;

  constructor(
    color: number,
    isMe: boolean,
    /** Vrai joueur (en ligne) : pictogramme devant le nom, nom raccourci d'autant. */
    private readonly human = false,
  ) {
    this.arrow.position.set(-BOARD_WIDTH, 1);
    this.dot.circle(-BOARD_WIDTH + 42, ROW_HEIGHT / 2, 3.5).fill(color);
    this.label.position.set(-BOARD_WIDTH + (human ? 59 : 50), 0);
    if (human) this.view.addChild(drawPerson(new Graphics(), -BOARD_WIDTH + 53, ROW_HEIGHT / 2, 0.75));
    this.len.anchor.set(1, 0);
    if (isMe) {
      this.label.style.fill = ME_COLOR;
      this.len.style.fill = ME_COLOR;
      this.rank.style.fill = ME_COLOR;
    } else this.view.alpha = ROW_ALPHA;
    // Numéro aligné à droite : « 9. » comme « 18. » s'arrête au même endroit, avant la pastille.
    this.rank.anchor.set(1, 0);
    this.rank.position.set(-BOARD_WIDTH + 35, 0);
    this.view.addChild(this.arrow, this.rank, this.dot, this.label, this.len);
  }

  set(rank: number, e: BoardEntry, slot: number): void {
    setText(this.rank, `${rank}.`);
    setText(this.label, shorten(e.name, this.human ? NAME_MAX - 2 : NAME_MAX));
    setText(this.len, String(e.score));
    this.targetY = slot * ROW_HEIGHT;
    // Première apparition : directement à sa place.
    if (this.y < 0) this.y = this.targetY;
  }

  mark(move: RankMove): void {
    this.arrowT = ARROW_FRAMES;
    this.arrow.text = move === 'up' ? '▲' : '▼';
    this.arrow.style.fill = move === 'up' ? UP_COLOR : DOWN_COLOR;
  }

  animate(): void {
    this.y += (this.targetY - this.y) * 0.25;
    this.view.y = this.y;
    if (this.arrowT > 0) this.arrowT--;
    const k = this.arrowT / ARROW_FRAMES;
    this.arrow.alpha = Math.min(1, k * 2);
  }
}

/** Ce que le HUD affiche, fourni par la source de l'arène (locale ou serveur). */
export interface HudData {
  me: ArenaSnake | undefined;
  /** Nouvel objet quand le classement change (le HUD rejoue alors les glissements). */
  board: BoardSummary | null;
  /** HEAT_CELLS × HEAT_CELLS octets (0..255), nouvel objet quand la carte change. */
  heat: Uint8Array | null;
  width: number;
  height: number;
  online: boolean;
}

/** Longueur et éliminations du joueur, classement animé, carte de chaleur des fruits et effets de bonus en cours. */
/** Icône d'un effet : les effets subis (zone d'un adversaire) empruntent celle du bonus qui les cause. */
function effectIcon(id: number): number {
  if (id === DEBUFF.INVERSE) return BONUS.INVERSEUR;
  if (id === DEBUFF.LENT) return BONUS.MELASSE;
  return id;
}

export class ArenaHud {
  readonly container = new Container();
  /** Longueur, éliminations et bonus : même coin que les boutons d'aide et de son. */
  private readonly left = new Container();
  private readonly length = new Text({ text: '', style: style(18) });
  private readonly kills = new Text({ text: '', style: style(13) });
  private lastKills = 0;
  /** Bombe noire : icône (pâle tant qu'elle n'est pas gagnée) et progression ou consigne. */
  private readonly bombRow = new Container();
  private readonly bombIcon: Sprite;
  private readonly bombText = new Text({ text: '', style: style(12) });
  private pulse = 0;
  private bombReady: boolean | null = null;
  /** Grossissement du compteur d'éliminations, qui retombe à 1 après une élimination. */
  private killPulse = 1;
  private readonly board = new Container();
  private readonly backdrop = new Graphics();
  private readonly separator = new Graphics();
  /** « N joueurs · M bots » sous le classement, en ligne. */
  private readonly players = new Text({ text: '', style: style(10, 2) });
  private online = false;
  private readonly rows = new Map<number, BoardRow>();
  private order: number[] = [];
  private lastBoard: BoardSummary | null = null;
  private readonly map = new Container();
  private readonly heat = new Graphics();
  private readonly marks = new Graphics();
  private lastHeatData: Uint8Array | null = null;
  private readonly effects = new Container();
  private readonly icons = new Map<number, { icon: Sprite; time: Text }>();

  constructor(private readonly lib: Library) {
    this.length.position.set(12, 8);
    this.board.position.set(WIDTH - 12, 8);
    this.separator.moveTo(-BOARD_WIDTH, 0).lineTo(0, 0).stroke({ width: 1, color: 0xffffff, alpha: 0.35 });
    this.separator.visible = false;
    this.players.anchor.set(1, 0);
    this.players.alpha = 0.8;
    this.board.addChild(this.backdrop, this.separator, this.players);
    const frame = new Graphics()
      .circle(MAP_SIZE / 2, MAP_SIZE / 2, MAP_SIZE / 2)
      .fill({ color: 0x000000, alpha: 0.6 })
      .stroke({ width: 2, color: 0xffffff, alpha: 0.7 });
    // Les taches de chaleur et le serpent ne dépassent pas du cercle.
    const clip = new Graphics().circle(MAP_SIZE / 2, MAP_SIZE / 2, MAP_SIZE / 2).fill(0xffffff);
    this.heat.mask = clip;
    this.marks.mask = clip;
    this.map.addChild(frame, clip, this.heat, this.marks);
    this.map.position.set(WIDTH - MAP_SIZE - 12, HEIGHT - MAP_SIZE - 12);
    this.kills.anchor.set(0, 0.5);
    this.kills.position.set(12, 41);
    this.bombIcon = lib.sprite('bonus_type', BONUS.BOMBE);
    this.bombIcon.scale.set(0.42);
    this.bombIcon.position.set(9, 0);
    this.bombText.anchor.set(0, 0.5);
    this.bombText.position.set(22, 0);
    this.bombRow.addChild(this.bombIcon, this.bombText);
    this.bombRow.position.set(12, 61);
    this.effects.position.set(12, 74);
    this.left.addChild(this.length, this.kills, this.bombRow, this.effects);
    this.container.addChild(this.left, this.board, this.map);
  }

  /** Commandes tactiles : la consigne de la bombe noire montre le bouton ✦ au lieu d'Espace. */
  touch = false;

  /** Coins de l'écran (toute la zone visible sur téléphone) ; à appeler à chaque image. */
  place(p: HudPlacement): void {
    this.left.position.set(p.leftX, p.top);
    this.board.position.set(p.rightX - 12, p.top + 8);
    if (p.mapTop) this.map.position.set(p.rightX - 12 - BOARD_WIDTH - 12 - MAP_SIZE, p.top + 8);
    else this.map.position.set(p.rightX - MAP_SIZE - 12, p.bottom - MAP_SIZE - 12);
  }

  /** Hors partie (pause, fin), la colonne de gauche s'efface devant les boutons, comme en solo. À appeler à chaque image. */
  fadeLeft(playing: boolean): void {
    this.left.alpha = Math.min(1, Math.max(0, this.left.alpha + (playing ? 0.15 : -0.15)));
  }

  update(d: HudData): void {
    const me = d.me;
    this.online = d.online;
    this.players.visible = d.online;
    setText(this.length, me ? `Score : ${d.board?.me?.entry.score ?? me.score}` : '');
    this.drawKills(me);
    this.drawBomb(me);
    if (d.board && d.board !== this.lastBoard) {
      this.lastBoard = d.board;
      this.rank(d.board, me?.id ?? null);
    }
    for (const r of this.rows.values()) r.animate();
    if (d.heat && d.heat !== this.lastHeatData) {
      this.lastHeatData = d.heat;
      this.drawHeat(d.heat);
    }
    this.drawMarks(me, d.width, d.height);
    this.drawEffects(me?.effects ?? []);
  }

  /** Top 10, plus la place du joueur sous un séparateur s'il en est sorti. */
  private rank(board: BoardSummary, playerId: number | null): void {
    const extra = board.me && board.me.rank > BOARD_SIZE ? board.me : null;
    const order = [...board.top.map((e) => e.id), ...(extra ? [extra.entry.id] : [])];
    const moves = rankMoves(this.order, order);
    this.order = order;
    const keep = new Set(order);
    for (const [id, row] of this.rows) {
      if (!keep.has(id)) {
        row.view.destroy({ children: true });
        this.rows.delete(id);
      }
    }
    const place = (e: BoardEntry, rank: number, slot: number) => {
      let row = this.rows.get(e.id);
      if (!row) {
        row = new BoardRow(ARENA_PALETTE[e.colorIndex]?.color ?? ARENA_PALETTE[0]!.color, e.id === playerId, this.online && !e.isBot);
        this.board.addChild(row.view);
        this.rows.set(e.id, row);
      }
      row.set(rank, e, slot);
      const m = moves.get(e.id);
      if (m) row.mark(m);
    };
    board.top.forEach((e, i) => place(e, i + 1, i));
    this.separator.visible = extra !== null;
    this.separator.y = BOARD_SIZE * ROW_HEIGHT + 3;
    if (extra) place(extra.entry, extra.rank, BOARD_SIZE + 0.6);
    const h = boardBackdropHeight(board.top.length, extra !== null, this.online);
    this.backdrop.clear();
    if (h > 0) {
      this.backdrop
        .roundRect(-BOARD_WIDTH - 6, -BACKDROP_PAD, BOARD_WIDTH + 10, h, 8)
        .fill({ color: BACKDROP_COLOR, alpha: BACKDROP_ALPHA });
    }
    setText(this.players, playersLabel(board.humans, board.bots));
    this.players.y = BOARD_SIZE * ROW_HEIGHT + 3 + (extra ? ROW_HEIGHT * 1.6 : 0) + 4;
  }

  /** Adversaires éliminés : le compteur grossit un instant à chaque nouvelle élimination. */
  private drawKills(me: ArenaSnake | undefined): void {
    const n = me?.kills ?? 0;
    if (n > this.lastKills) this.killPulse = 1.6;
    this.lastKills = n;
    this.killPulse += (1 - this.killPulse) * 0.12;
    this.kills.scale.set(this.killPulse);
    setText(this.kills, me ? `Éliminés : ${n}` : '');
  }

  /** Bombe noire : prête (icône vive qui pulse, « Espace : poser ») ou éliminations restantes. */
  private drawBomb(me: ArenaSnake | undefined): void {
    this.bombRow.visible = false;
    if (!me) return;
    if (me.blackBomb !== this.bombReady) {
      this.bombReady = me.blackBomb;
      this.bombIcon.alpha = me.blackBomb ? 1 : 0.35;
      this.bombIcon.scale.set(0.42);
      this.bombText.style.fill = me.blackBomb ? ME_COLOR : 0xffffff;
    }
    if (me.blackBomb) {
      this.pulse += 0.12;
      this.bombIcon.scale.set(0.42 * (1 + 0.12 * Math.sin(this.pulse)));
      setText(this.bombText, this.touch ? '✦ : poser la bombe' : 'Espace : poser la bombe');
    } else {
      // Compte à rebours en éliminations : « 1/3 » se lisait comme « 1 bombe sur 3 ».
      const n = BLACK_BOMB_KILLS - me.bombProgress;
      setText(this.bombText, `Bombe noire : encore ${n} élimination${n > 1 ? 's' : ''}`);
    }
  }

  /** Carte de chaleur : plus une case est vive, plus il y a de fruits à y manger. */
  private drawHeat(levels: Uint8Array): void {
    const cell = MAP_SIDE / HEAT_CELLS;
    const g = this.heat.clear();
    // Taches rondes qui débordent un peu de leur case : les zones riches font des nappes.
    for (let i = 0; i < levels.length; i++) {
      const v = levels[i]! / 255;
      if (v <= 0) continue;
      const x = MAP_PAD + ((i % HEAT_CELLS) + 0.5) * cell;
      const y = MAP_PAD + (Math.floor(i / HEAT_CELLS) + 0.5) * cell;
      g.circle(x, y, cell * (0.9 + v * 0.8)).fill({ color: HEAT_COLOR, alpha: 0.25 + v * 0.65 });
    }
  }

  /** Le joueur en mini-serpent. */
  private drawMarks(me: ArenaSnake | undefined, width: number, height: number): void {
    const k = MAP_SIDE / Math.max(width, height);
    const g = this.marks.clear();
    if (me) this.drawMe(g, me, MAP_PAD + me.x * k, MAP_PAD + me.y * k);
  }

  /** Le serpent du joueur en petit, orienté comme lui : corps à sa couleur, tête, deux yeux. */
  private drawMe(g: Graphics, me: ArenaSnake, hx: number, hy: number): void {
    const q = me.queue;
    const pts: number[] = [hx, hy];
    const end = Math.max(0, q.length - 1 - Math.min(me.len * STEP, ICON_MAX_PATH / STEP));
    for (let i = q.length - 1; i >= end; i -= 4) {
      pts.push(hx + (q[i]!.x - me.x) * ICON_SCALE, hy + (q[i]!.y - me.y) * ICON_SCALE);
    }
    g.poly(pts, false).stroke({ width: 6, color: 0xffffff, cap: 'round', join: 'round' });
    g.poly(pts, false).stroke({ width: 3.5, color: me.color, cap: 'round', join: 'round' });
    g.circle(hx, hy, 4).fill(me.color).stroke({ width: 1.5, color: 0xffffff });
    const ex = Math.cos(me.ang);
    const ey = Math.sin(me.ang);
    for (const side of [-1, 1]) {
      g.circle(hx + ex * 1.5 - ey * side * 1.8, hy + ey * 1.5 + ex * side * 1.8, 0.9).fill(0x000000);
    }
  }

  private drawEffects(effects: readonly ActiveEffect[]): void {
    for (const [id, e] of this.icons) {
      if (!effects.some((x) => x.id === id)) {
        e.icon.destroy();
        e.time.destroy();
        this.icons.delete(id);
      }
    }
    effects.forEach((e, i) => {
      let ic = this.icons.get(e.id);
      if (!ic) {
        const icon = this.lib.sprite('bonus_type', effectIcon(e.id));
        icon.scale.set(0.6);
        const time = new Text({ text: '', style: style(12) });
        time.anchor.set(0, 0.5);
        this.effects.addChild(icon, time);
        ic = { icon, time };
        this.icons.set(e.id, ic);
      }
      ic.icon.position.set(14, 14 + i * 30);
      ic.time.position.set(32, 14 + i * 30);
      setText(ic.time, `${Math.ceil(e.remaining / TICKS_PER_SECOND)} s`);
    });
  }
}
