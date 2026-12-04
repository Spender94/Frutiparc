/**
 * Port de snake3/Const.as et des constantes de Level.as.
 * Les valeurs « par image » sont calibrées pour 40 fps (voir Clock dans mt-engine).
 */
export const WIDTH = 700;
export const HEIGHT = 480;

// Level.as
export const BARRE_UP = 60;
export const BARRE_DOWN = 10;
export const BORDER = 10;
export const FRUTIBARRE_SIZE = 15;

export const FRUIT_MAX = 300;
export const FRUIT_POURRIS_MAX = 22;
/** Nombre de fruits d'une espèce à ramasser pour la débloquer. */
export const FRUIT_DEBLOK = 20;
/** Nombre de fruits d'une espèce ramassés avant que l'Encyclopéfruit n'en révèle le nom. */
export const FRUIT_NAME_LEARN = 10;

export const FRUITS_FREQ = 375;
export const FRUIT_BASE = 60;
export const FBARRE_MAX = 150;
export const FBARRE_PERMANENT_LOOSE = 0.004;
export const FBARRE_EAT_FRUIT = 0.7;
export const FBARRE_FRUIT_TIMEOUT = -1;

export const COLOR_SNAKE_DEFAULT = 0x009900;
export const COLOR_SNAKE_BORDER_DEFAULT = 0x006c00;
export const COLOR_GAMEOVER = 0xade76b;
export const COLOR_FRUIT_OMBRE = 0x82d823;

export const SNAKE_DEFAULT_SPEED = 3.3;
export const SNAKE_DEFAULT_TURN = 0.125;
export const SNAKE_DEFAULT_LENGTH = 3;

export const CHALLENGE_SPEED_COEF = 3;
export const CHALLENGE_FRICTION = 0.97;

/** Gauche, droite, accélérer (joueur 1) : keyCode historiques. */
export const DEFAULT_KEYS = [37, 39, 38] as const;

export const BONUS_FREQ = 600;
/** Au plus 10 bonus en jeu (posés + cases du bandeau). */
export const BONUS_MAX = 10;

/** Poids de tirage des 37 bonus (id = index + 1), Const.PROBABILITIES. */
export const PROBABILITIES: readonly number[] = [
  340, // 1 petit ciseau
  150, // 2 moyen ciseau
  40, // 3 grand ciseau
  50, // 4 langue
  100, // 5 coffre
  4, // 6 potion rouge
  60, // 7 pilule (stéroïdes)
  10, // 8 bague
  15, // 9 potion bleue
  7, // 10 potion rose
  5, // 11 potion violette
  10, // 12 ressort
  50, // 13 rondelle psychique
  7, // 14 inverseur
  2, // 15 potion noire
  7, // 16 baguette magique (canne)
  200, // 17 molécule
  70, // 18 double molécule
  5, // 19 bombe
  6, // 20 potion verte
  4, // 21 plume
  2, // 22 cyclope (mauvais œil)
  20, // 23 flèche bleue
  10, // 24 flèche rouge
  40, // 25 potion orange
  3, // 26 potion jaune
  400, // 27 dynamite
  3, // 28 poupée
  30, // 29 auréole
  10, // 30 croix
  12, // 31 sonnette
  3, // 32 cloche
  9, // 33 pentacle
  40, // 34 sabre
  15, // 35 coffre à options
  50, // 36 pieu
  5, // 37 potion fuca
];

/** Bonus qu'on ne peut obtenir qu'une fois par partie (Game.is_unique_bonus). */
export const UNIQUE_BONUSES: readonly number[] = [8, 12, 14, 21, 28, 31, 33];

export const COLOR_SNAKE_INVINCIBLE = 0x89a6b5;
export const COLOR_SNAKE_BORDER_INVINCIBLE = 0x61869a;
export const COLOR_CISEAUX = 0xff0000;

export const FLECHE_ROTATION_SPEED = 10;
export const FLECHE_ROUGE_GENSPEED = 45;
export const FLECHE_BLEUE_GENSPEED = 25;
export const CROIX_GENSPEED = 45;

// Durées en secondes.
export const TIME_POTIONROUGE = 30;
export const TIME_STEROIDS = 12.5;
export const TIME_POTIONBLEUE = 25;
export const TIME_POTIONROSE = 30;
export const TIME_POTIONVIOLETTE = 37.5;
export const TIME_RONDELLE = 6.3;
/** 80 + random(80) : tiré une fois au chargement dans l'original, à chaque potion ici. */
export const TIME_POTIONVERTE_BASE = 80;
export const TIME_POTIONORANGE = 30;
export const TIME_POTIONJAUNE = 30;
export const TIME_POTIONFUCA = 60;
export const TIME_PIEU = 30;
export const TIME_BOMBE = 5;

/** Potion rouge : seuls ces fruits apparaissent. */
export const FRUITS_ROUGES: readonly number[] = [
  2, 3, 11, 13, 27, 37, 45, 50, 51, 53, 57, 74, 79, 80, 82, 83, 93, 98, 103, 107, 116, 119, 124, 131, 140, 143, 149,
  156, 159, 167, 182, 186, 199, 200, 201, 203, 214, 220, 226, 230, 235, 240, 251, 258, 262, 263, 266, 267, 269, 272,
  281, 296,
];

// Textes (Const.as)
export const TXT_CONNECTING_MESSAGE = 'Merci de patienter quelques instants.';
export const TXT_SCORE_SAVING = 'Sauvegarde en cours...';
export const TXT_SCORE_BATTU = 'Bravo ! vous avez battu votre record !';
export const TXT_VOTRE_SCORE = (s: number) => `Votre score : ${s}`;
export const TXT_VOTRE_RECORD = (s: number) => `Votre record personnel : ${s}`;
