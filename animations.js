'use strict';
/*
 * LE PLANNING DES ANIMATIONS — ce qui se joue en ce moment au parc, et ce qui
 * vient, tel que l'équipe l'annonce dans le forum « Animations officielles ».
 *
 * POURQUOI LE FORUM. L'animation publie déjà chaque animation dans ce forum
 * (seuls les animateurs et les modérateurs y écrivent : server.js,
 * STAFF_POST_ONLY_FORUM_BOARDS). Tenir une seconde liste à côté, c'était la
 * promesse de deux vérités qui divergent au premier oubli. Un sujet de ce forum
 * peut donc porter, en plus, des DATES — facultatives : un début (un jour, et
 * une heure s'il y en a une, pour une soirée), une fin (pour ce qui dure
 * plusieurs jours). Le sujet qui en porte entre de lui-même au planning, en
 * sort de lui-même une fois fini ; son titre donne le nom de l'animation, le
 * début de son premier message le résumé, et le panneau mène au sujet.
 *
 * L'HEURE EST CELLE DE PARIS — celle du parc, des quêtes et du Challenge. Un
 * jour sans heure commence à minuit ; une fin court jusqu'au soir de son jour,
 * minuit compris ; un début sans fin, c'est ce jour-là seulement.
 *
 * Ici, le pur, sans base ni réseau : lire et vérifier ce que l'animateur tape
 * (lireDates), situer une animation (bornes, etat), la dire (quand, resume),
 * et ranger le tout (planning). server.js lit les sujets, db.js les range.
 */

const ANIMATIONS_FORUM = 'Animations officielles';
const DUREE_MAX_JOURS = 92;      // une animation dure trois mois au plus
const ECART_MAX_JOURS = 366;     // et se place à un an au plus d'aujourd'hui
const A_VENIR_MAX = 6;           // le panneau en annonce six au plus
const RESUME_MAX = 140;          // le résumé tient en deux lignes de panneau

// ── Les jours et les heures de Paris ─────────────────────────────────────────
// L'écart entre l'heure de Paris et l'UTC, à un instant donné (heure d'été comprise).
function decalageParis(t) {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(t));
  const g = (k) => Number(p.find((x) => x.type === k).value);
  return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - t;
}
/** L'instant (ms) d'une heure de Paris : `jour` 'AAAA-MM-JJ', `h` et `mn`. Sans heure, minuit. */
function instantParis(jour, h = 0, mn = 0) {
  const [y, m, d] = String(jour).split('-').map(Number);
  const base = Date.UTC(y, m - 1, d, h, mn);
  let t = base;
  for (let i = 0; i < 3; i++) t = base - decalageParis(t);
  return t;
}
/** Le jour de Paris d'un instant, 'AAAA-MM-JJ'. */
function jourDeParis(t = Date.now()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
}
function jourPlus(jour, n) {
  const d = new Date(String(jour) + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const ecartJours = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
// Un vrai jour du calendrier (le 30 février n'en est pas un).
const estJour = (j) => /^\d{4}-\d{2}-\d{2}$/.test(j) && jourPlus(j, 0) === j;

/*
 * L'HEURE TAPÉE, dans les formes qu'on écrit vraiment : « 21:00 », « 21h »,
 * « 21 h 30 », « 9h05 ». Rend 'HH:MM', '' pour rien, ou null si c'est
 * illisible.
 */
function lireHeure(brut) {
  const t = String(brut == null ? '' : brut).trim().toLowerCase();
  if (!t) return '';
  const m = /^(\d{1,2})\s*(?:[:h]\s*(\d{2})?)?\s*$/.exec(t);
  if (!m) return null;
  const h = Number(m[1]), mn = Number(m[2] || 0);
  if (h > 23 || mn > 59) return null;
  return String(h).padStart(2, '0') + ':' + String(mn).padStart(2, '0');
}

/*
 * CE QUE L'ANIMATEUR A TAPÉ — { debut, heure, fin } — vérifié face au jour de
 * Paris `aujourdhui`. Rend { ok: true, debut, heure, fin } (fin vide : un seul
 * jour), { ok: true, vide: true } quand le début est vide (le sujet n'a pas
 * de dates, ou on les lui retire), ou le premier refus { ok: false, champ,
 * code, message } — le message en français, le code pour que le forum le
 * dise dans la langue du lecteur.
 */
function lireDates(brut, aujourdhui) {
  const b = brut || {};
  const refus = (champ, code, message) => ({ ok: false, champ, code, message });
  const debut = String(b.debut == null ? '' : b.debut).trim();
  const fin = String(b.fin == null ? '' : b.fin).trim();
  if (!debut) {
    if (fin || String(b.heure || '').trim()) return refus('debut', 'debut', 'Choisis d’abord le jour où l’animation commence.');
    return { ok: true, vide: true };
  }
  if (!estJour(debut)) return refus('debut', 'debut', 'Choisis d’abord le jour où l’animation commence.');
  const heure = lireHeure(b.heure);
  if (heure === null) return refus('heure', 'heure', 'Une heure comme « 21:00 » ou « 21 h 30 » (ou rien).');
  if (fin && !estJour(fin)) return refus('fin', 'fin', 'Choisis le jour où elle se termine (ou rien, pour un seul jour).');
  if (fin && fin < debut) return refus('fin', 'finAvant', 'La fin ne peut pas venir avant le début.');
  if (fin && ecartJours(debut, fin) > DUREE_MAX_JOURS) return refus('fin', 'duree', 'Trois mois au plus, du début à la fin.');
  const auj = aujourdhui || jourDeParis();
  if (Math.abs(ecartJours(auj, debut)) > ECART_MAX_JOURS) return refus('debut', 'loin', 'À un an au plus d’aujourd’hui.');
  return { ok: true, debut, heure, fin: fin && fin !== debut ? fin : '' };
}

/** Où commence et où finit une animation (ms) : minuit (ou son heure) le premier jour, minuit le soir du dernier. */
function bornes(x) {
  const [h, mn] = x.heure ? x.heure.split(':').map(Number) : [0, 0];
  return { debutA: instantParis(x.debut, h, mn), finA: instantParis(jourPlus(x.fin || x.debut, 1)) };
}
/** 'avenir', 'cours' ou 'fini', à l'instant `now`. */
function etat(x, now = Date.now()) {
  const b = bornes(x);
  return now < b.debutA ? 'avenir' : now < b.finA ? 'cours' : 'fini';
}

/*
 * LA PHRASE DES DATES, comme on l'écrit au salon : « du 08/12 au 21/12 »,
 * « le 31/12, à partir de 21 h », « le 24/12 ». En anglais : « Dec 8 to
 * Dec 21 », « Dec 31, from 21:00 », « Dec 24 ».
 */
function quand(x, lang) {
  const en = lang && lang !== 'fr';
  const j = (jour) => (en
    ? new Date(jour + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
    : jour.slice(8, 10) + '/' + jour.slice(5, 7));
  const h = (heure) => {
    if (en) return heure;
    const [hh, mm] = heure.split(':');
    return Number(hh) + ' h' + (mm === '00' ? '' : ' ' + mm);
  };
  if (x.fin) {
    if (en) return `${j(x.debut)}${x.heure ? ' (' + h(x.heure) + ')' : ''} to ${j(x.fin)}`;
    return `du ${j(x.debut)}${x.heure ? ' (' + h(x.heure) + ')' : ''} au ${j(x.fin)}`;
  }
  if (en) return j(x.debut) + (x.heure ? ', from ' + h(x.heure) : '');
  return 'le ' + j(x.debut) + (x.heure ? ', à partir de ' + h(x.heure) : '');
}

/*
 * LE RÉSUMÉ : le début du premier message du sujet, en texte simple — sans
 * citation, image, picto ni balise, les liens réduits à leur libellé, coupé
 * sur un mot.
 */
function resume(contenu) {
  let t = String(contenu || '');
  t = t.replace(/\[quote[^\]]*\][\s\S]*?\[\/quote\]/gi, ' ')
    .replace(/\[spoil(?:er)?\][\s\S]*\[\/spoil(?:er)?\]/gi, ' ')
    .replace(/\[(img|youtube|video)[^\]]*\][\s\S]*?\[\/\1\]/gi, ' ')
    .replace(/\[url=[^\]]*\]([\s\S]*?)\[\/url\]/gi, '$1')
    .replace(/\[url\][\s\S]*?\[\/url\]/gi, ' ')
    .replace(/\[picto=[^\]]*\]/gi, ' ')
    .replace(/\[\/?[a-z*]+(=[^\]]*)?\]/gi, '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length <= RESUME_MAX) return t;
  const coupe = t.slice(0, RESUME_MAX);
  const espace = coupe.lastIndexOf(' ');
  return (espace > RESUME_MAX * 0.6 ? coupe.slice(0, espace) : coupe).replace(/[\s,;:.–—-]+$/, '') + '…';
}

/*
 * LE PLANNING : les sujets datés du forum — { id, titre, debut, heure, fin,
 * premier } — rangés à l'instant `now`. En cours : celles qui finissent le
 * plus tôt d'abord (c'est là qu'il faut se dépêcher). À venir : la plus
 * proche d'abord, six au plus. Ce qui est fini n'y est plus.
 */
function planning(sujets, now = Date.now(), lang) {
  const enCours = [], aVenir = [];
  for (const s of sujets || []) {
    if (!s || !estJour(s.debut)) continue;
    const x = { debut: s.debut, heure: lireHeure(s.heure) || '', fin: estJour(s.fin) && s.fin > s.debut ? s.fin : '' };
    const b = bornes(x), e = etat(x, now);
    if (e === 'fini') continue;
    const item = { id: s.id, titre: String(s.titre || ''), resume: resume(s.premier), quand: quand(x, lang),
      debut: x.debut, heure: x.heure, fin: x.fin, debutA: b.debutA, finA: b.finA, etat: e };
    (e === 'cours' ? enCours : aVenir).push(item);
  }
  enCours.sort((a, b) => a.finA - b.finA || a.debutA - b.debutA);
  aVenir.sort((a, b) => a.debutA - b.debutA);
  return { enCours, aVenir: aVenir.slice(0, A_VENIR_MAX) };
}

module.exports = {
  ANIMATIONS_FORUM, DUREE_MAX_JOURS, ECART_MAX_JOURS, A_VENIR_MAX, RESUME_MAX,
  instantParis, jourDeParis, jourPlus, lireHeure, lireDates, bornes, etat, quand, resume, planning,
};
