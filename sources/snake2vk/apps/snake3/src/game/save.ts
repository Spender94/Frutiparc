/**
 * Remplace FrutiCard / FrutiScore en mode hors-ligne (équivalent du STANDALONE de SnakeClient.as).
 *
 * L'original stockait deux « slots » côté serveur :
 * - slot 0 : `$fruits` (compteur par espèce de fruit) et `$record` ;
 * - slot 1 : préférences (musique, sons, touches).
 *
 * Hors-ligne, on se comporte comme un disque blanc : tout est débloqué
 * et on affiche le record personnel au lieu d'un classement.
 */
const KEY = 'frutiback.snake3.v1';

export interface SaveData {
  fruits: Record<number, number>;
  record: number;
  games: number;
  /** Son coupé par le joueur (ajout Frutiback, slot 1 « préférences » de l'original). */
  muted: boolean;
  /** Volume général 0..1 réglé au curseur (ajout Frutiback). */
  volume: number;
  /** Pseudo du mode Arène (ajout Frutiback), absent tant qu'il n'a pas été choisi. */
  pseudo?: string;
  /** Commandes tactiles inversées (joystick à droite), pour les gauchers (ajout Frutiback). */
  leftHanded: boolean;
  /** Musique activée (MenuOptions, `$music` de l'original). */
  music: boolean;
  /** Effets sonores activés (MenuOptions, `$sounds` de l'original). */
  effects: boolean;
  /** Touches gauche, droite, accélérer choisies dans les Options (keyCode), absentes = ← → ↑. */
  keys?: number[];
  /**
   * Meilleur score par clé de partie (ajout Frutiparc), de la plus ancienne à la plus récente. Une liste
   * plutôt qu'un objet : une clé toute en chiffres (« 234567 ») serait rangée en tête d'un objet.
   */
  keyRecords?: [string, number][];
}

function empty(): SaveData {
  return { fruits: {}, record: 0, games: 0, muted: false, volume: 1, leftHanded: false, music: true, effects: true };
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    return { ...empty(), ...(JSON.parse(raw) as Partial<SaveData>) };
  } catch {
    return empty();
  }
}

export function writeSave(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Stockage indisponible (navigation privée…) : la partie reste jouable.
  }
}

export interface ScoreResult {
  score: number;
  oldRecord: number;
  record: number;
}

/** SnakeClient.onSaveScore + Manager.scoreSaved, version locale. */
export function saveScore(data: SaveData, score: number): ScoreResult {
  const oldRecord = data.record;
  data.record = Math.max(score, oldRecord);
  data.games++;
  writeSave(data);
  return { score, oldRecord, record: data.record };
}

/**
 * Fruit mangé : un de plus pour son espèce dans l'Encyclopéfruit. `enabled` faux (build de version test,
 * VITE_NO_SCORES) : la partie ne rapporte aucun fruit.
 */
export function recordFruit(data: SaveData, id: number, enabled: boolean): void {
  if (!enabled) return;
  data.fruits[id] = (data.fruits[id] ?? 0) + 1;
}

/** Clés retenues au plus : au-delà, les plus anciennes sont oubliées. */
export const KEY_RECORDS_MAX = 200;

/** Score d'une partie à clé : record de cette clé, mis à jour et enregistré. */
export function saveKeyRecord(data: SaveData, key: string, score: number): ScoreResult {
  const list = Array.isArray(data.keyRecords) ? data.keyRecords : [];
  const oldRecord = list.find(([k]) => k === key)?.[1] ?? 0;
  const record = Math.max(score, oldRecord);
  // La clé jouée passe en dernier : c'est la plus récente.
  data.keyRecords = [...list.filter(([k]) => k !== key), [key, record] as [string, number]].slice(-KEY_RECORDS_MAX);
  writeSave(data);
  return { score, oldRecord, record };
}
