import { isEmbedded } from '../game/embed';
import type { EventHelp } from '../game/events';

/** Une section du panneau d'aide : un titre puis une puce par ligne. */
export interface HelpSection {
  title: string;
  items: string[];
}

/** Contenu d'un panneau d'aide à deux colonnes. */
export interface HelpPage {
  intro: string;
  left: HelpSection[];
  right: HelpSection[];
}

/** Mentions de la page (masquées sous le jeu sur téléphone), reprises dans l'aide tactile. */
export const CREDITS_LINE = '© 2026 Frutisnake 3, par Kobbs · Projet amateur, sans lien avec Motion Twin';
export const CREDITS = [
  '© 2026 Frutisnake 3, par Kobbs.',
  'Projet amateur, sans lien avec Motion Twin, reprenant Frutisnake 2, jeu de Frutiparc, à partir du code source publié par ses développeurs après la fermeture du site.',
  'Code source : github.com/jeromelagny/Frutisnake-3',
];

const STICK = 'Joystick : posez le pouce, montrez la direction, le serpent y tourne.';
const HANDED = 'Gaucher ? « Inverser les commandes », dans la pause.';

/** Aide des commandes tactiles du Challenge (bouton « ? » des menus, au toucher). */
export function touchHelp(): HelpPage {
  return {
    intro: 'Frutisnake 3 se joue au doigt : joystick d’un côté, boutons de l’autre.',
    left: [
      {
        title: 'Commandes',
        items: [
          STICK,
          'Lièvre (maintenu) : accélérer.',
          '✦ : utiliser le bonus actif (ciseaux, langue, bombe…).',
          '⇅ : faire demi-tour, quand vous avez l’Inverseur.',
          '‖ : pause.',
          HANDED,
        ],
      },
    ],
    // Hébergé par une plateforme : aucune mention.
    right: isEmbedded() ? [] : [{ title: 'À propos', items: CREDITS }],
  };
}

/**
 * Aide du mode Arène (bouton « ? » en pause ou en fin de partie). Pendant un événement, ce qu'il
 * change dans l'arène (`help.arena` dans event.json) s'ajoute en dernière section.
 */
export function arenaHelp(event: { name: string; help: EventHelp | null } | null, online = false, touch = false): HelpPage {
  const bonus: HelpSection[] = [
    {
      title: 'Bonus',
      items: [
        'Coffre : une pluie de fruits autour de vous.',
        'Canne : un fruit géant juste devant vous.',
        'Pilule : plus rapide pendant 8 s.',
        'Potion bleue : intouchable pendant 5 s.',
        'Poupée : attire les fruits proches (10 s).',
        'Bombe : explose en 3 s, tue les têtes proches.',
        'Inverseur : inverse les virages proches (8 s).',
        'Potion verte : ralentit les proches (8 s).',
        'Potion violette : points ×2 (8 s).',
        "Dynamite : vous perdez un bout de queue.",
      ],
    },
  ];
  // Colonne de droite : les règles (longues), puis ce que l'événement change dans l'arène.
  const right: HelpSection[] = [];
  const extra = event?.help?.arena;
  return {
    intro: 'Tous contre tous dans une grande arène : marquez le plus de points avec les fruits !',
    left: [
      {
        title: 'Commandes',
        items: touch
          ? [
              'Joystick : montrez la direction. Lièvre (maintenu) : accélérer.',
              online ? '‖ : menu de la partie (en ligne, elle continue).' : '‖ : pause.',
            ]
          : [
              '← → : tourner. ↑ (maintenu) : accélérer, au prix d’un peu de longueur.',
              online
                ? 'Échap : menu de la partie (en ligne, elle continue). Q : retour au menu.'
                : 'Échap : pause. Depuis la pause, Q : retour au menu.',
            ],
      },
      ...bonus,
    ],
    right: [
      {
        title: 'Règles',
        items: [
          'Chaque fruit rapporte des points : plus il est gros et rare, plus il vaut cher. Sauf ceux que vous lâchez en accélérant.',
          'Si votre tête touche un mur ou le corps d’un autre serpent, vous explosez en fruits.',
          'Faites-vous percuter par les autres pour les éliminer, puis mangez leurs restes.',
          'La mini-carte montre où il y a beaucoup à manger.',
        ],
      },
      ...(event && extra && extra.length > 0 ? [{ title: event.name, items: extra }] : right),
    ],
  };
}
