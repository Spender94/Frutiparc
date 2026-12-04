/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Événement saisonnier actif (dossier de public/assets/events/), vide = jeu normal. Voir .env. */
  readonly VITE_EVENT?: string;
  /** Affiche l'entrée « Arène » au menu (mode en cours de développement). */
  readonly VITE_ARENA?: string;
  /** Build sans classement : aucun score n'est envoyé à la plateforme (Frutiparc, snake2vk). */
  readonly VITE_NO_SCORES?: string;
  /** Version des ressources de public/ (vite.config.ts), « dev » hors build. */
  readonly VITE_ASSET_VERSION: string;
}
