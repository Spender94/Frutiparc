'use strict';
/*
 * /question — LA QUESTION D'UN ANIMATEUR, AVEC SA RÉPONSE.
 *
 * L'animateur remplit une petite fenêtre (light.html, « LA FENÊTRE /question ») :
 * le numéro, la question, la réponse, les points. La question part dans le salon des
 * animations ; la réponse ne quitte jamais le serveur, qui guette la première
 * ligne qui la contient.
 *
 * Ici, le pur, sans réseau : lire ce que la fenêtre envoie, et juger une ligne.
 */
const QUESTION_MAX = 300;
const REPONSE_MAX = 120;
const NUMERO_MAX = 999;

// Majuscules, accents et ponctuation ne comptent pas, comme chez MikeHorny.
function normaliser(s) {
  return String(s == null ? '' : s).toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const propre = (s, max) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);

// { id, num, question, reponses: [{ texte, points }] } ou
// { erreur: 'question' | 'reponse' | 'reponse2' | 'points' }. `r2` et `pts2` ne
// viennent que case « deuxième réponse » cochée : chaque réponse a ses points
// et son gagnant.
function lire(brut, pointsMax) {
  const b = brut || {};
  const question = propre(b.q, QUESTION_MAX);
  if (!question) return { erreur: 'question' };
  const reponses = [{ texte: propre(b.r, REPONSE_MAX), points: Number(b.pts) }];
  if (b.r2 != null) reponses.push({ texte: propre(b.r2, REPONSE_MAX), points: Number(b.pts2) });
  const vide = reponses.findIndex((r) => !normaliser(r.texte));
  if (vide >= 0) return { erreur: vide ? 'reponse2' : 'reponse' };
  if (reponses.some((r) => !Number.isInteger(r.points) || r.points < 1 || r.points > pointsMax)) return { erreur: 'points' };
  // Le numéro est facultatif : case vidée, la question part sans.
  const n = Number(b.num), num = Number.isInteger(n) && n >= 1 && n <= NUMERO_MAX ? n : null;
  return { id: String(b.id || '').replace(/[^a-z0-9]/gi, '').slice(0, 24), num, question, reponses };
}

// La réponse peut être au milieu d'une phrase, mais en mots entiers :
// « c'est Rome ! » vaut « rome », « romelette » non.
function estBonne(reponse, ligne) {
  const r = normaliser(reponse);
  return !!r && (' ' + normaliser(ligne) + ' ').includes(' ' + r + ' ');
}

module.exports = { lire, estBonne, normaliser, QUESTION_MAX, REPONSE_MAX };
