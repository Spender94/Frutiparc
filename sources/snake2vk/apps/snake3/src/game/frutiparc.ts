/**
 * Liaison avec la plateforme qui héberge le jeu (compte du joueur et classement du jour).
 *
 * La page reçoit `?sid=<session>`. Sans `sid`, ou avec un `sid` que la plateforme ne reconnaît pas,
 * le jeu reste hors ligne : aucun appel de score, aucune erreur affichée.
 */
export const FRUTIPARC_GAME_ID = 'snakev2';

/** Délai maximal d'attente de la plateforme à l'envoi du score. */
const SUBMIT_TIMEOUT_MS = 8000;

/** Records de l'Arène que la plateforme classe (clé = paramètre `stat` de /api/saveScore). */
export type ArenaStat = 'score' | 'kills' | 'survie';
export type ArenaRecords = Record<ArenaStat, number>;

export type SubmitResult =
  | { ok: true; newScore: number; newPos: number | null; oldPos: number | null; updated: boolean }
  | { ok: false; error: string };

export function readSid(search: string): string | null {
  return new URLSearchParams(search).get('sid') || null;
}

/**
 * Le sid relevé par index.html avant le premier rendu : il a déjà été effacé de l'adresse (une
 * capture d'écran ne doit pas le montrer), et il survit au F5 par le stockage de l'onglet.
 */
export function pageSid(scope: { FPSid?: { sid?: unknown } } = globalThis as never): string | null {
  const sid = scope.FPSid?.sid;
  return typeof sid === 'string' && sid ? sid : null;
}

export class FrutiparcSession {
  constructor(
    private readonly sid: string,
    readonly username: string,
    private readonly fetchFn: typeof fetch = (...a) => fetch(...a),
    private readonly apiBase = '',
    /** false : aucun score n'est envoyé (build Frutiparc sans classement, VITE_NO_SCORES). */
    readonly scores = true,
  ) {}

  /** Vérifie le compte ; renvoie null (jeu hors ligne) si la plateforme ne le reconnaît pas ou ne répond pas. */
  static async open(sid: string, fetchFn?: typeof fetch, apiBase = '', scores = true): Promise<FrutiparcSession | null> {
    const f = fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
    try {
      const r = await f(`${apiBase}/api/features?sid=${encodeURIComponent(sid)}`);
      if (!r.ok) return null;
      const j = (await r.json()) as { username?: string | null };
      return j.username ? new FrutiparcSession(sid, j.username, fetchFn, apiBase, scores) : null;
    } catch {
      return null;
    }
  }

  /** Envoie les records d'une partie d'Arène (ceux qui valent plus de 0), un classement chacun. Ne lève jamais. */
  async submitArena(records: ArenaRecords): Promise<void> {
    if (!this.scores) return;
    const stats = Object.keys(records) as ArenaStat[];
    await Promise.all(stats.filter((k) => Math.round(records[k]) > 0).map((k) => this.submitScore(records[k], k)));
  }

  /** Envoie le score au classement du jour, ou (avec `stat`) un record de l'Arène. Ne lève jamais. */
  async submitScore(score: number, stat?: ArenaStat): Promise<SubmitResult> {
    if (!this.scores) return { ok: false, error: 'desactive' };
    if (!Number.isFinite(score) || Math.round(score) <= 0) return { ok: false, error: 'score_invalide' };
    const url =
      `${this.apiBase}/api/saveScore?sid=${encodeURIComponent(this.sid)}` +
      `&game=${FRUTIPARC_GAME_ID}&${stat ? `stat=${stat}` : 'm=0'}&score=${Math.round(score)}`;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), SUBMIT_TIMEOUT_MS);
    try {
      const r = await this.fetchFn(url, { signal: ctl.signal });
      const j = (await r.json()) as Record<string, unknown>;
      if (j.ok !== true) return { ok: false, error: typeof j.error === 'string' ? j.error : 'refuse' };
      return {
        ok: true,
        updated: j.updated === true,
        newScore: Number(j.newScore ?? score),
        newPos: typeof j.newPos === 'number' ? j.newPos : null,
        oldPos: typeof j.oldPos === 'number' ? j.oldPos : null,
      };
    } catch {
      return { ok: false, error: ctl.signal.aborted ? 'delai' : 'reseau' };
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Ligne ajoutée au panneau de fin de partie. */
export function rankingLine(r: SubmitResult, score = 1): string {
  // Une partie à 0 point n'a rien à classer : le refus du serveur n'a rien d'une panne à signaler.
  if (!r.ok && score <= 0) return 'Score 0 : non classé';
  if (!r.ok) return `Score non enregistré (${r.error})`;
  return r.newPos !== null ? `Classement du jour : n° ${r.newPos}` : 'Score enregistré';
}
