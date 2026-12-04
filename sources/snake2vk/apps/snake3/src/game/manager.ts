import { normalizePseudo } from '@frutiback/arena-core';
import { ArenaMode } from '../arena/arenaMode';
import { makeArenaMenuView } from '../arena/arenaMenuView';
import { accountPseudo } from '../arena/accountPseudo';
import { launchNotice } from './testNotice';
import { OfflineNotice } from '../arena/offlineNotice';
import { PseudoScreen } from '../arena/pseudoScreen';
import { arenaServerUrl } from '../arena/serverUrl';
import type { GameContext, Mode } from './context';
import { DifficultyChoice } from './difficulty';
import { Game } from './game';
import { KeyChoice } from './keyChoice';
import { Menu } from './menu';
import { MenuEncyclo } from './menuEncyclo';
import { MenuOptions } from './menuOptions';
import { writeSave } from './save';
import { newKey } from './seedMap';
import { Transition } from './transition';
import type { ControlState } from '../touch/steer';

/** Identifiants d'écrans de Manager.nextMode. */
/** Build sans classement (Frutiparc, snake2vk) : chaque lancement de partie rappelle la version test. */
const NO_SCORES = Boolean(import.meta.env.VITE_NO_SCORES);

export const Screen = { MainMenu: 0, Options: 3, Encyclo: 4, Game: 97, Arena: 98, ArenaOffline: 99 } as const;

/** Entrées du menu principal = frames du clip « menu » ; ARENA est un ajout Frutiback. */
const MENU = { CHALLENGE: 1, BATTLE: 2, OPTIONS: 3, ENCYCLO: 4, TRAINING: 9, ARENA: 10 } as const;

/**
 * Port de snake3/Manager.as : un écran actif (`mode`) et des transitions entre écrans.
 * Hors-ligne, il n'y a pas d'écran « connexion au serveur » : on part directement du menu.
 */
export class Manager {
  private mode: Mode | null = null;
  /** La prochaine partie est un entraînement (même jeu que le Challenge, sans classement). */
  private practice = false;
  /** Clé imposée à la prochaine partie (Entraînement, « Rejouer cette partie ») ; null : une clé neuve. */
  private key: string | null = null;
  private pending = -1;

  constructor(private readonly ctx: GameContext) {
    this.mode = this.nextMode(Screen.MainMenu);
  }

  /** Vrai quand l'écran en cours est le mode Arène (l'aide « ? » explique alors ce mode). */
  get inArena(): boolean {
    return this.mode instanceof ArenaMode;
  }

  /** Vrai pendant qu'une partie se joue (voir Game.playing). */
  get playing(): boolean {
    return (this.mode instanceof Game || this.mode instanceof ArenaMode) && this.mode.playing;
  }

  /** Une partie (Challenge ou Arène) est à l'écran, en pause comprise. */
  get inGame(): boolean {
    return this.mode instanceof Game || this.mode instanceof ArenaMode;
  }

  /** État de pilotage tactile de la partie en cours ; null hors partie. */
  control(): ControlState | null {
    return this.mode instanceof Game || this.mode instanceof ArenaMode ? this.mode.control() : null;
  }

  main(): void {
    this.ctx.updates.main();
    this.mode?.main();
  }

  private nextMode(n: number): Mode | null {
    // L'Arène occupe toute la fenêtre ; les autres écrans, le terrain seul (voir main.ts).
    this.ctx.screen.full = n === Screen.Arena || n === Screen.ArenaOffline;
    this.ctx.relayout();
    switch (n) {
      case Screen.MainMenu: {
        const menu: Menu = new Menu(
          this.ctx,
          [
            { id: MENU.CHALLENGE },
            { id: MENU.TRAINING },
            // Mode Arène (en cours de développement) : visible seulement avec VITE_ARENA.
            ...(import.meta.env.VITE_ARENA ? [{ id: MENU.ARENA, makeView: () => makeArenaMenuView(this.ctx) }] : []),
            { id: MENU.BATTLE, disabled: true },
            { id: MENU.OPTIONS },
            { id: MENU.ENCYCLO },
          ],
          (id) => this.runMainMenu(id, menu),
        );
        return menu;
      }
      case Screen.Game:
        // Chaque partie a sa clé, sauf de nuit (le mode Difficile change les options possibles).
        return new Game(
          this.ctx,
          () => {
            // Manager.returnMenu
            this.ctx.play('sound_retmenu');
            this.setNextMode(Screen.MainMenu);
          },
          this.practice,
          this.ctx.nightMode ? null : (this.key ?? newKey()),
          (key) => {
            // Une partie rejouée ne compte pas au classement : sa carte est connue d'avance.
            this.practice = true;
            this.key = key;
            this.setNextMode(Screen.Game);
          },
        );
      case Screen.Options:
        return new MenuOptions(this.ctx, () => this.setNextMode(Screen.MainMenu));
      case Screen.Encyclo:
        return new MenuEncyclo(this.ctx, () => this.setNextMode(Screen.MainMenu));
      case Screen.Arena:
      case Screen.ArenaOffline: {
        // En ligne si un serveur est configuré ; hors ligne en secours (ou sans serveur).
        const online = n === Screen.Arena;
        return new ArenaMode(
          this.ctx,
          this.savedPseudo() ?? 'Joueur',
          () => {
            this.ctx.play('sound_retmenu');
            this.setNextMode(Screen.MainMenu);
          },
          { online, onFallback: () => this.setNextMode(Screen.ArenaOffline) },
        );
      }
      default:
        return null;
    }
  }

  private runMainMenu(id: number, menu: Menu): void {
    if (id === MENU.ARENA) {
      const start = () => {
        if (this.savedPseudo()) {
          this.setNextMode(Screen.Arena);
          return;
        }
        menu.openOverlay(
          new PseudoScreen(
            this.ctx,
            '',
            (pseudo) => {
              this.ctx.save.pseudo = pseudo;
              writeSave(this.ctx.save);
              this.setNextMode(Screen.Arena);
              menu.closeOverlay();
            },
            () => menu.closeOverlay(),
          ),
        );
      };
      // Sans serveur d'Arène, seul le mode hors ligne (contre des bots) existe : on le dit avant de lancer
      // (et, dans un build sans scores, que c'est une version test).
      this.withNotice(menu, launchNotice('arena', NO_SCORES, arenaServerUrl() === null), start);
      return;
    }
    if (id === MENU.OPTIONS) {
      this.setNextMode(Screen.Options);
      return;
    }
    if (id === MENU.ENCYCLO) {
      this.setNextMode(Screen.Encyclo);
      return;
    }
    if (id !== MENU.CHALLENGE && id !== MENU.TRAINING) return;
    this.practice = id === MENU.TRAINING;
    this.key = null;
    const notice = launchNotice('game', NO_SCORES, false);
    if (id === MENU.CHALLENGE) {
      this.withNotice(menu, notice, () => this.startGame(menu));
      return;
    }
    menu.openOverlay(
      new KeyChoice(
        this.ctx,
        () => {
          menu.closeOverlay();
          this.withNotice(menu, notice, () => this.startGame(menu));
        },
        (key) => {
          menu.closeOverlay();
          this.key = key;
          // La clé fixe la partie : pas de choix de difficulté, toujours de jour.
          this.ctx.nightMode = false;
          this.withNotice(menu, notice, () => this.setNextMode(Screen.Game));
        },
        () => menu.closeOverlay(),
      ),
    );
  }

  /** Ouvre `text` dans un panneau avec « Valider » sur le menu, puis `next` ; sans texte, `next` directement. */
  private withNotice(menu: Menu, text: string | null, next: () => void): void {
    if (text === null) {
      next();
      return;
    }
    menu.openOverlay(
      new OfflineNotice(
        this.ctx,
        () => {
          menu.closeOverlay();
          next();
        },
        undefined,
        text,
        // Le message de version test est long : texte compact pour qu'il tienne avec son bouton.
        NO_SCORES,
      ),
    );
  }

  /** Lance Challenge ou Entraînement (`this.practice`), après le choix de difficulté d'un événement. */
  private startGame(menu: Menu): void {
    const event = this.ctx.event;
    if (!event?.difficulty) {
      this.setNextMode(Screen.Game);
      return;
    }
    // Événement : Facile / Difficile (mode nuit), choisi dans un panneau porté par le menu.
    // Le menu peut encore être dans sa transition d'ouverture : on ne s'appuie pas sur this.mode.
    menu.openOverlay(
      new DifficultyChoice(
        this.ctx,
        event.name,
        event.intro,
        event.hardScore,
        (night) => {
          this.ctx.nightMode = night;
          this.setNextMode(Screen.Game);
        },
        () => menu.closeOverlay(),
      ),
    );
  }

  /**
   * Pseudo de l'Arène. Connecté à la plateforme, c'est le nom du compte (jamais demandé, jamais modifiable) ;
   * sinon le pseudo enregistré, revalidé (la sauvegarde a pu être modifiée à la main).
   */
  private savedPseudo(): string | null {
    const account = accountPseudo(this.ctx.frutiparc?.username);
    if (account) return account;
    return this.ctx.save.pseudo ? normalizePseudo(this.ctx.save.pseudo) : null;
  }

    /** Manager.setNextMode / forceNextMode. */
  setNextMode(n: number): void {
    if (this.pending === -1) {
      this.pending = n;
      this.mode = new Transition(
        this.ctx,
        this.mode,
        () => this.nextMode(this.pending),
        (m) => this.switchMode(m),
        // Le menu n'a besoin que de ce qui est chargé avant lui ; les autres écrans, de tout.
        () => this.pending === Screen.MainMenu || this.ctx.lib.loaded,
      );
    } else if (this.mode instanceof Transition) {
      this.mode.restart();
      this.pending = n;
    }
  }

  private switchMode(m: Mode | null): void {
    this.mode?.close();
    this.pending = -1;
    this.mode = m;
  }
}
