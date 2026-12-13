/*
 * UTOPIZ — l'écran (public/utopiz/index.html).
 *
 * L'écran ne décide de rien. Les règles sont dans engine.js : il résout une
 * manche et rend la liste de ses ÉVÉNEMENTS (pose, tir, chute, manche, fin),
 * dans l'ordre où ils se jouent. Ici, on les joue : un bloc qui monte sur son
 * plateau, un rayon d'une tour à l'autre, un mur qui rougeoie, un bloc qui se
 * défait et ce qu'il portait qui retombe.
 *
 * TROIS FAÇONS DE JOUER, UN SEUL ÉCRAN :
 *   · contre le ROBOT, la partie vit dans la page — le moteur et le robot
 *     (bot.js) sont les mêmes fichiers qu'au serveur ;
 *   · contre un JOUEUR, le serveur la tient (server/net.js, balise <uz>) :
 *     on lui confie son plan, il dévoile les deux quand chacun est prêt, et
 *     l'écran REJOUE la manche avec le même moteur (rien n'y est tiré au
 *     sort : mêmes plans, même manche). L'état que le serveur annonce sert
 *     de vérification — s'il diffère, c'est lui qui a raison ;
 *   · le DÉFI DU JOUR, contre l'Architecte, compte au Challenge : le serveur
 *     tient la partie ET le robot (/api/utopiz/defi/…), pour qu'aucune page
 *     ne puisse lire le plan du robot avant de jouer le sien. Même échange
 *     qu'en ligne, par de simples requêtes : mon plan part, les deux
 *     reviennent, l'écran rejoue. Les points, c'est le serveur qui les compte.
 *
 * QUI EST OÙ. Le joueur se voit toujours À GAUCHE, en orange ; son adversaire
 * à droite, en bleu. Le moteur, lui, numérote les joueurs 0 et 1 : `P.moi`
 * dit lequel on est, `cote(j)` traduit (0 la gauche, 1 la droite).
 *
 * LE PLAN. Tant qu'on n'a pas dit PRÊT, les blocs prévus paraissent en
 * transparence à leur place future (une pose à la base soulève déjà la tour,
 * pour qu'on voie où iront les étages) ; un clic sur l'un d'eux le retire.
 * Les POINTILLÉS montrent où tirera chaque canon chargé si personne ne bouge.
 */
(function () {
'use strict';

const E = window.Utopiz.engine;
const Bot = window.Utopiz.bot;
const T = window.T || ((cle, fr, p) => String(fr).replace(/\{(\w+)\}/g, (m, k) => (p && p[k] != null ? p[k] : m)));
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
// Un poste local (bancs d'essai, développement) a une poignée d'essai.
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const sid = (window.FPSid && window.FPSid.sid) || params.get('sid') || '';
if (window.FPI18n) window.FPI18n.appliquer(document);

// ── La géométrie de la scène (voir la feuille de style) ─────────────────────
const PAS = 38;                    // d'un étage au suivant, dans le dessin
const ECHELLE = 0.85;              // les tours dans le monde
const TOUR_X = [247, 454];         // le centre de chaque tour
const BASE_Y = 441;                // le centre du premier bloc
const DEMI_BLOC = 56;              // du centre d'un bloc à sa paroi
const yEtage = (n) => BASE_Y - n * PAS * ECHELLE;

// Les trois robots : leur finesse (bot.js) et leur nom.
const NIVEAUX = [0.12, 0.5, 0.92];
const BOUILLE_DEFAUT = '000000010000000000000000';
// Le temps laissé pour préparer son coup, en ligne (le serveur dit le sien).
const jeu = $('jeu');

// ── La partie en cours ──────────────────────────────────────────────────────
const P = {
  mode: null,            // 'robot' | 'ligne' | 'defi'
  phase: 'menu',         // 'menu' | 'plan' | 'resolution' | 'fin'
  etat: null,            // l'état du moteur
  moi: 0,                // mon numéro de joueur dans le moteur
  plan: [],              // mes poses prévues : { t, bas }
  pose: 'haut',          // où va la prochaine : 'haut' | 'bas'
  prets: [false, false], // par joueur du moteur
  noms: ['', ''], bouilles: ['', ''],
  niveau: 1,
  planRobot: null,
  defi: null,            // le défi du jour en cours : { g, fin } (fin : ce que le serveur a compté)
  echeance: 0, duree: 0, // l'horloge de la manche (en ligne) : fin, et durée entière
  gen: 0,                // une partie = une génération ; ce qui traîne d'une autre s'arrête
  apres: null,           // pendant qu'une manche se joue à l'écran : l'état qu'elle laissera
  jetonsVus: [0, 0],     // ce que les cadres affichent (ils suivent l'animation, pas l'état)
};
// Qui je suis (dit par le serveur ; un visiteur n'a ni compte ni salon), et
// où en est mon défi du jour : { classe, record, retour, enCours }.
const moiMeme = { connu: false, user: '', nom: '', bouille: '', defi: null };
let vitesse = 1;
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms * vitesse));
const cote = (j) => (j === P.moi ? 0 : 1);
const joueurDuCote = (c) => (c === 0 ? P.moi : 1 - P.moi);

// ── La mise à l'échelle : deux planches à taille fixe ───────────────────────
function cadrer() {
  const l = window.innerWidth, h = window.innerHeight;
  const portrait = l / h < 0.86;
  jeu.dataset.format = portrait ? 'portrait' : 'paysage';
  const L = portrait ? 400 : 700, H = portrait ? 756 : 628;
  jeu.style.setProperty('--k', String(Math.min(l / L, h / H)));
  if (P.etat) viser();
}
window.addEventListener('resize', cadrer);
cadrer();

// ── Les tours à l'écran : tours[côté] = les blocs, de la base au sommet ─────
const tours = [[], []];
function creerBloc(t, pv, n) {
  const el = document.createElement('div');
  el.className = 'bloc';
  el.dataset.t = t;
  el.dataset.pv = pv;
  placer(el, n);
  el.innerHTML = '<i class="peau"></i>';
  return el;
}
function placer(el, n) {
  el.style.setProperty('--n', n);
  el.style.zIndex = String(10 + n);      // un bloc cache le haut de celui qu'il coiffe
}
// Ma tour telle qu'elle sera si mon plan se joue : les blocs prévus y sont
// marqués du rang de leur pose (pour les retirer d'un clic).
function projeter(tour, plan) {
  const out = tour.map((b) => ({ t: b.t, pv: b.pv }));
  plan.forEach((p, i) => {
    const b = { t: p.t, pv: E.BLOCS[p.t].pv, prevu: i };
    if (p.bas) out.unshift(b); else out.push(b);
  });
  return out;
}
function dessinerTours() {
  for (const c of [0, 1]) {
    const hote = $('blocs-' + c);
    hote.textContent = '';
    let tour = P.etat.tours[joueurDuCote(c)];
    if (c === 0 && P.phase === 'plan') tour = projeter(tour, P.plan);
    tours[c] = tour.map((b, n) => {
      const el = creerBloc(b.t, b.pv, n);
      if (b.prevu !== undefined) { el.classList.add('fantome'); el.dataset.i = b.prevu; }
      hote.appendChild(el);
      return el;
    });
  }
  viser();
}

// ── Les viseurs : où tire chaque canon CHARGÉ, si personne ne bouge ─────────
function viser() {
  const hote = $('viseurs');
  hote.textContent = '';
  if (!P.etat || P.phase !== 'plan') return;
  const vues = [0, 1].map((c) => {
    const tour = P.etat.tours[joueurDuCote(c)];
    return c === 0 ? projeter(tour, P.plan) : tour.map((b) => ({ t: b.t, pv: b.pv }));
  });
  const x0 = TOUR_X[0] + DEMI_BLOC, x1 = TOUR_X[1] - DEMI_BLOC;
  for (const c of [0, 1]) {
    vues[c].forEach((b, n) => {
      if (b.t !== 'A' || b.prevu !== undefined) return;     // un canon prévu se charge : il ne tire pas
      const cible = !!vues[1 - c][n];
      const v = document.createElement('i');
      v.className = 'viseur c' + c + (cible ? ' touche' : ' vide');
      v.style.left = x0 + 'px';
      v.style.width = (x1 - x0) + 'px';
      // Deux canons face à face : chacun son trait, l'un au-dessus de l'autre.
      v.style.top = (yEtage(n) + (c === 0 ? -4 : 4)) + 'px';
      hote.appendChild(v);
    });
  }
}

// ── Les cadres, la barre, les voyants ───────────────────────────────────────
function coutDuPlan() { return P.plan.reduce((s, p) => s + E.BLOCS[p.t].cout, 0); }
function actionsRestantes() { return E.actionsDe(P.etat, P.moi) - P.plan.length; }
function jetonsRestants() { return P.etat.jetons[P.moi] - coutDuPlan(); }
function peutPoser(t) {
  return P.phase === 'plan' && !P.prets[P.moi] && actionsRestantes() > 0 && jetonsRestants() >= E.BLOCS[t].cout
    && P.etat.tours[P.moi].length + P.plan.length < E.REGLES.hauteurMax;
}
function majCadres() {
  if (!P.etat) return;
  const enPlan = P.phase === 'plan';
  for (const c of [0, 1]) {
    const j = joueurDuCote(c), cadre = $('cadre-' + c);
    cadre.querySelector('.hauteur').textContent = String(tours[c].filter((el) => !el.classList.contains('fantome')).length);
    // Pendant qu'on prépare son coup, MES chiffres sont ce qu'il me RESTE.
    const actions = (enPlan && c === 0) ? actionsRestantes() : E.actionsDe(P.etat, j);
    const jetons = (enPlan && c === 0) ? jetonsRestants() : P.jetonsVus[j];
    cadre.querySelector('.actions').textContent = String(actions);
    cadre.querySelector('.jetons').textContent = String(jetons);
    cadre.querySelector('.pret').classList.toggle('oui', !!P.prets[j]);
  }
  $('cadre-0').querySelector('.pret').disabled = !(enPlan && !P.prets[P.moi]);
}
function majBarre() {
  const enPlan = P.phase === 'plan' && !P.prets[P.moi];
  document.querySelectorAll('.carte').forEach((b) => { b.disabled = !P.etat || !peutPoser(b.dataset.t); });
  $('b-annuler').disabled = !(enPlan && P.plan.length);
  $('b-pret').disabled = !enPlan;
  document.querySelectorAll('#ou button').forEach((b) => b.classList.toggle('choisi', b.dataset.pose === P.pose));
  jeu.classList.toggle('verrou', P.phase !== 'plan' || !!P.prets[P.moi]);
  $('bourse').textContent = (P.etat && P.phase === 'plan')
    ? T('utopiz.bourse', 'Actions : {a} · Jetons : {j}', { a: actionsRestantes(), j: jetonsRestants() }) : '';
}
function majVoyants() {
  const n = P.etat ? P.etat.manche : 0;
  document.querySelectorAll('#voyants i').forEach((v, i) => {
    v.className = !P.etat ? '' : (P.etat.finie || i + 1 < n) ? 'fait' : (i + 1 === n ? 'cours' : '');
  });
}
function annoncer(texte, presse) {
  const a = $('annonce');
  a.textContent = texte || '';
  a.classList.toggle('presse', !!presse);
}
function annonceDuPlan() {
  if (P.prets[P.moi]) return annoncer(T('utopiz.attente', 'En attente de l’adversaire…'));
  annoncer(T('utopiz.manche', 'Manche {n} sur {max} — préparez votre coup', { n: P.etat.manche, max: E.REGLES.manches }));
}
function majTout() { majCadres(); majBarre(); majVoyants(); }

// Le visage d'un joueur dans son cadre : sa bouille, ou le portrait du robot.
function poserVisages() {
  for (const c of [0, 1]) {
    const j = joueurDuCote(c), hote = $('cadre-' + c).querySelector('.visage');
    const fb = P.bouilles[j];
    $('nom-' + c).textContent = P.noms[j] || '';
    if (fb === 'robot') { hote.innerHTML = '<img src="assets/robot.jpg" alt="">'; continue; }
    if (window.FPBouilleVignette) {
      hote.innerHTML = window.FPBouilleVignette.html(fb && fb.length >= 15 ? fb : BOUILLE_DEFAUT);
      window.FPBouilleVignette.brancher(hote);
    } else hote.textContent = '';
  }
}

// ── L'horloge de la manche (en ligne) : l'orbe de chaque cadre se vide ──────
let horloge = null;
function lancerHorloge(ms) {
  arreterHorloge();
  if (!ms || ms <= 0) { remplirOrbes(1); return; }
  P.duree = ms;
  P.echeance = performance.now() + ms;
  horloge = setInterval(battreHorloge, 250);
  battreHorloge();
}
function arreterHorloge() {
  if (horloge) { clearInterval(horloge); horloge = null; }
  P.echeance = 0;
}
function remplirOrbes(part) {
  document.querySelectorAll('.orbe').forEach((o) => o.style.setProperty('--plein', Math.round(part * 100) + '%'));
}
function battreHorloge() {
  if (!P.echeance) return;
  const reste = P.echeance - performance.now();
  remplirOrbes(Math.max(0, reste / P.duree));
  if (P.phase !== 'plan' || P.prets[P.moi]) return;
  if (reste <= 0) {
    // Le temps est écoulé : ce qui est prévu part tel quel.
    arreterHorloge();
    direPret();
  } else if (reste <= 10000) {
    annoncer(T('utopiz.presse', 'Plus que {s} s…', { s: Math.ceil(reste / 1000) }), true);
  }
}

// ── Préparer son coup ───────────────────────────────────────────────────────
function ouvrirPlan(dureeMs) {
  P.phase = 'plan';
  P.plan = [];
  P.pose = 'haut';
  P.prets = [false, false];
  P.jetonsVus = P.etat.jetons.slice();
  dessinerTours();
  majTout();
  annonceDuPlan();
  if (P.mode === 'defi') {
    // Le robot du défi a déjà arrêté son plan, chez le serveur : il est prêt
    // (on le montre un instant plus tard, comme à la maison).
    remplirOrbes(1);
    const gen = P.gen, manche = P.etat.manche;
    setTimeout(() => {
      if (gen !== P.gen || P.phase !== 'plan' || P.etat.manche !== manche) return;
      P.prets[1 - P.moi] = true; majCadres();
    }, 700 + Math.random() * 1600);
  } else if (P.mode === 'robot') {
    remplirOrbes(1);
    // Le robot choisit AVANT de rien voir du coup du joueur — et pendant que
    // celui-ci réfléchit, pour que son PRÊT ne fige pas l'écran.
    const gen = P.gen, manche = P.etat.manche;
    P.planRobot = null;
    setTimeout(() => {
      if (gen !== P.gen || P.phase !== 'plan' || P.etat.manche !== manche || P.planRobot) return;
      P.planRobot = Bot.choisir(P.etat, 1 - P.moi, NIVEAUX[P.niveau]);
      // Il se dit prêt un peu plus tard, comme quelqu'un qui a fini.
      setTimeout(() => {
        if (gen !== P.gen || P.phase !== 'plan' || P.etat.manche !== manche) return;
        P.prets[1 - P.moi] = true; majCadres();
      }, 900 + Math.random() * 2600);
    }, 120);
  } else lancerHorloge(dureeMs);
}
function ajouter(t) {
  if (!peutPoser(t)) return;
  P.plan.push({ t, bas: P.pose === 'bas' });
  apresPlan();
}
function retirer(i) {
  if (P.phase !== 'plan' || P.prets[P.moi] || i < 0 || i >= P.plan.length) return;
  P.plan.splice(i, 1);
  apresPlan();
}
function apresPlan() { dessinerTours(); majTout(); }
function choisirPose(ou) { if (P.phase === 'plan' && !P.prets[P.moi]) { P.pose = ou; majBarre(); } }

function direPret() {
  if (P.phase !== 'plan' || P.prets[P.moi]) return;
  P.prets[P.moi] = true;
  majTout();
  annonceDuPlan();
  if (P.mode === 'robot') {
    if (!P.planRobot) P.planRobot = Bot.choisir(P.etat, 1 - P.moi, NIVEAUX[P.niveau]);
    P.prets[1 - P.moi] = true;
    const plans = [];
    plans[P.moi] = P.plan.slice();
    plans[1 - P.moi] = P.planRobot;
    jouerManche(plans, null);
  } else if (P.mode === 'defi') {
    envoyerPlanDefi();
  } else if (reseau) {
    reseau.sb({ a: 'plan', n: String(P.etat.manche), p: E.planEnTexte(P.plan) });
  }
}

// ── Jouer une manche : les événements du moteur, l'un après l'autre ─────────
// `attendu` (en ligne) : l'état que le serveur annonce après la manche.
async function jouerManche(plans, attendu, dureeSuivante) {
  const gen = P.gen;
  arreterHorloge();
  const r = E.resoudre(P.etat, plans);
  // L'état d'après : celui du moteur — ou celui du serveur s'ils diffèrent.
  const apres = (attendu && E.etatEnTexte(attendu) !== E.etatEnTexte(r.etat)) ? attendu : r.etat;
  P.apres = apres;
  P.phase = 'resolution';
  P.prets = [true, true];
  // Les jetons dépensés quittent la caisse dès le dévoilement.
  for (const j of [0, 1]) {
    const v = E.validerPlan(P.etat, j, plans[j] || []);
    P.jetonsVus[j] = P.etat.jetons[j] - (v.ok ? v.cout : 0);
  }
  $('tirs').textContent = '';         // (un film coupé net peut avoir laissé un rayon)
  dessinerTours();                    // les tours d'avant, sans rien de prévu
  majTout();
  await animer(r.evenements, gen);
  if (gen !== P.gen) return;
  P.etat = apres;
  P.apres = null;
  P.jetonsVus = P.etat.jetons.slice();
  if (P.etat.finie) {
    const fin = r.evenements.filter((e) => e.e === 'fin')[0] || { gagnant: P.etat.gagnant, raison: 'hauteur' };
    return finir(fin.gagnant, fin.raison);
  }
  ouvrirPlan(dureeSuivante);
}

async function animer(evenements, gen) {
  const T0 = E.TEMPS;
  // Les poses vont par RANG : la première de chacun ensemble, puis la deuxième…
  const rangs = [], vus = [0, 0];
  evenements.forEach((e) => { if (e.e === 'pose') { const k = vus[e.j]++; (rangs[k] = rangs[k] || []).push(e); } });
  const soulever = evenements.some((e) => e.e === 'pose' && e.bas);
  for (const rang of rangs) {
    annoncer(T('utopiz.construction', 'Construction…'));
    await Promise.all(rang.map((e) => poser(e, soulever)));
    if (gen !== P.gen) return;
  }
  const tirs = evenements.filter((e) => e.e === 'tir');
  const chutes = evenements.filter((e) => e.e === 'chute');
  if (tirs.length) {
    annoncer(T('utopiz.feu', 'Feu !'));
    tirs.forEach(tirer);
    await attendre(T0.tirs * 0.36);
    if (gen !== P.gen) return;
    tirs.forEach(encaisser);
    await attendre(T0.tirs * 0.64);
    if (gen !== P.gen) return;
    $('tirs').textContent = '';
  }
  if (chutes.length) {
    for (const c of chutes) {
      const k = cote(c.j);
      c.etages.forEach((n) => { if (tours[k][n]) { tours[k][n].remove(); tours[k][n] = null; } });
      tours[k] = tours[k].filter(Boolean);
      tours[k].forEach(placer);
    }
    majCadres();
    await attendre(T0.chutes);
    if (gen !== P.gen) return;
  }
  const manche = evenements.filter((e) => e.e === 'manche')[0];
  if (manche) {
    // Le revenu de la manche qui s'ouvre s'envole de la pastille des jetons.
    for (const j of [0, 1]) {
      P.jetonsVus[j] = manche.jetons[j];
      const cadre = $('cadre-' + cote(j)), pastille = cadre.querySelector('.jetons');
      const g = document.createElement('span');
      g.className = 'gain';
      g.textContent = '+' + manche.revenus[j];
      g.style.left = pastille.offsetLeft - 8 + 'px';
      g.style.top = pastille.offsetTop - 22 + 'px';
      cadre.appendChild(g);
      setTimeout(() => g.remove(), 1400 * vitesse);
    }
    majCadres();
  }
  await attendre(T0.souffle);
}

// Une pose : à la base, la tour se soulève d'abord ; puis le plateau monte,
// l'hologramme s'allume, et le bloc paraît.
async function poser(e, soulever) {
  const T0 = E.TEMPS, k = cote(e.j), hote = $('blocs-' + k);
  if (e.bas) { tours[k].forEach((el, n) => placer(el, n + 1)); }
  if (soulever) await attendre(T0.soulevement);
  const el = creerBloc(e.t, E.BLOCS[e.t].pv, e.bas ? 0 : tours[k].length);
  el.classList.add('chantier');
  el.insertAdjacentHTML('beforeend', '<i class="plateau"></i>');
  hote.appendChild(el);
  if (e.bas) tours[k].unshift(el); else tours[k].push(el);
  await attendre(T0.pose * 0.72);
  el.classList.add('pose');
  majCadres();
  await attendre(T0.pose * 0.28);
  el.classList.remove('chantier', 'pose');
  const p = el.querySelector('.plateau');
  if (p) p.remove();
}
// Un tir : le rayon part de la paroi du canon vers la tour d'en face ; sans
// rien en face, il file au-dessus d'elle et se perd.
function tirer(e) {
  const k = cote(e.j), y = yEtage(e.etage);
  const depart = TOUR_X[k] + (k === 0 ? DEMI_BLOC : -DEMI_BLOC);
  const arrivee = e.cible ? TOUR_X[1 - k] + (k === 0 ? -DEMI_BLOC + 8 : DEMI_BLOC - 8) : (k === 0 ? 720 : -20);
  const r = document.createElement('i');
  r.className = 'rayon c' + k + (e.cible ? '' : ' perdu');
  r.style.left = Math.min(depart, arrivee) + 'px';
  r.style.width = Math.abs(arrivee - depart) + 'px';
  r.style.top = y + 'px';
  $('tirs').appendChild(r);
}
function encaisser(e) {
  if (!e.cible) return;
  const k = cote(e.j), cible = tours[1 - k][e.etage];
  if (!cible) return;
  const eclat = document.createElement('i');
  eclat.className = 'eclat c' + k;
  eclat.style.left = (TOUR_X[1 - k] + (k === 0 ? -DEMI_BLOC + 6 : DEMI_BLOC - 6)) + 'px';
  eclat.style.top = yEtage(e.etage) + 'px';
  $('tirs').appendChild(eclat);
  if (e.pv > 0) {
    cible.dataset.pv = e.pv;
    cible.classList.add('touche');
  } else {
    cible.classList.add('detruit');
    cible.insertAdjacentHTML('beforeend', '<i class="ruine"></i>');
  }
}

// ── La fin ──────────────────────────────────────────────────────────────────
function finir(gagnant, raison) {
  P.phase = 'fin';
  arreterHorloge();
  dessinerTours();
  majTout();
  annoncer('');
  const moi = gagnant === P.moi, nul = gagnant === -1 || gagnant === null;
  $('fin-titre').textContent = nul ? T('utopiz.fin.nulle', 'Partie nulle') : moi ? T('utopiz.fin.victoire', 'Victoire !') : T('utopiz.fin.defaite', 'Défaite');
  for (const c of [0, 1]) {
    const j = joueurDuCote(c);
    $('fin-nom-' + c).textContent = P.noms[j];
    $('fin-h-' + c).textContent = String(P.etat.tours[j].length);
  }
  const R = {
    hauteur: moi ? T('utopiz.fin.hauteur.moi', 'Votre tour est la plus haute.') : T('utopiz.fin.hauteur.lui', 'Sa tour est la plus haute.'),
    solidite: moi ? T('utopiz.fin.solidite.moi', 'Hauteurs égales — votre tour est la plus solide.') : T('utopiz.fin.solidite.lui', 'Hauteurs égales — sa tour est la plus solide.'),
    jetons: moi ? T('utopiz.fin.jetons.moi', 'Tours égales — il vous reste plus de jetons.') : T('utopiz.fin.jetons.lui', 'Tours égales — il lui reste plus de jetons.'),
    nulle: T('utopiz.fin.egalite', 'Deux tours égales en tout point.'),
    abandon: moi ? T('utopiz.fin.abandon.lui', 'Votre adversaire a abandonné.') : T('utopiz.fin.abandon.moi', 'Vous avez abandonné.'),
    deconnexion: moi ? T('utopiz.fin.deconnexion.lui', 'Votre adversaire n’est pas revenu.') : T('utopiz.fin.deconnexion.moi', 'Vous étiez parti trop longtemps.'),
  };
  $('fin-raison').textContent = R[raison] || '';
  $('fin-defi').textContent = P.mode === 'defi' ? phraseDuDefi(P.defi && P.defi.fin) : '';
  $('b-rejouer').textContent = P.mode === 'ligne' ? T('utopiz.salon.retour', 'Retour au salon') : T('utopiz.rejouer', 'Rejouer');
  $('fin').hidden = false;
}

// ── Contre le robot ─────────────────────────────────────────────────────────
function partieRobot(niveau) {
  P.gen++;
  P.mode = 'robot';
  P.niveau = niveau;
  P.moi = 0;
  P.etat = E.nouvellePartie();
  P.noms = [moiMeme.nom || T('utopiz.vous', 'Vous'), T('utopiz.robot.' + niveau, ['Robot apprenti', 'Robot bâtisseur', 'Robot architecte'][niveau])];
  P.bouilles = [moiMeme.bouille || BOUILLE_DEFAUT, 'robot'];
  fermerVoiles();
  poserVisages();
  ouvrirPlan(0);
}

// ── Le défi du jour : la partie que tient le serveur ────────────────────────
// Le serveur, avec un délai : une réponse qui tarde ne fige pas l'écran.
function demander(chemin, corps) {
  const attente = new Promise((ok) => setTimeout(() => ok({ ok: false, error: 'reseau' }), 15000));
  const envoi = fetch(chemin, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ sid }, corps)) })
    .then((r) => r.json().catch(() => null).then((j) => (j && typeof j === 'object' ? j : { ok: false, error: 'reseau' })))
    .catch(() => ({ ok: false, error: 'reseau' }));
  return Promise.race([envoi, attente]);
}
const nombre = (n) => ((window.T && window.T.nombre) ? window.T.nombre(n) : String(n));
const leJour = (iso) => {
  const d = new Date(iso + 'T12:00:00');
  return (window.T && window.T.date) ? window.T.date(d) : d.toLocaleDateString();
};
// La ligne du menu sous le bouton du défi.
function noteDuDefi() {
  const d = moiMeme.defi;
  $('defi').hidden = !moiMeme.connu || !d;
  if (!d) return;
  const repos = !d.classe;
  $('b-defi').disabled = repos;
  $('defi-note').textContent = repos
    ? (d.retour ? T('utopiz.defi.reposRetour', 'Utopiz se repose du Challenge : retour le {date}.', { date: leJour(d.retour) })
      : T('utopiz.defi.repos', 'Utopiz n’est pas au Challenge en ce moment.'))
    : (d.record ? T('utopiz.defi.record', 'Au Challenge : seule une victoire marque. Votre meilleur aujourd’hui : {points} points.', { points: nombre(d.record) })
      : T('utopiz.defi.note', 'Au Challenge : une victoire marque 100 points par étage d’avance, et 10 par point de vie de votre tour.'));
}
// Ce que la fin dit du défi (le serveur a compté).
function phraseDuDefi(fin) {
  if (!fin) return '';
  if (fin.horsJour) return T('utopiz.defi.fin.jour', 'Défi du jour : la partie a passé minuit, elle ne compte pas.');
  if (fin.repos) return T('utopiz.defi.fin.repos', 'Défi du jour : Utopiz n’est plus au Challenge, la partie ne compte pas.');
  if (!(fin.score > 0)) return T('utopiz.defi.fin.rien', 'Défi du jour : seule une victoire marque des points.');
  const points = nombre(fin.score);
  if (fin.classe && fin.rang) return T('utopiz.defi.fin.classe', 'Défi du jour : {points} points — rang {rang} au classement du jour !', { points, rang: fin.rang });
  if (fin.record > fin.score) return T('utopiz.defi.fin.moins', 'Défi du jour : {points} points. Votre meilleur aujourd’hui reste {record}.', { points, record: nombre(fin.record) });
  return T('utopiz.defi.fin.points', 'Défi du jour : {points} points.', { points });
}
// Un refus du serveur, dit dans le menu.
function refusDuDefi(r) {
  P.defi = null;                      // (pas de relecture de l'état : elle effacerait la phrase)
  versMenu();
  $('defi-note').textContent = r.error === 'repos' ? T('utopiz.defi.repos', 'Utopiz n’est pas au Challenge en ce moment.')
    : r.error === 'rate_limited' ? T('utopiz.defi.trop', 'Beaucoup de parties d’un coup : soufflez une minute.')
    : r.error === 'partie' ? T('utopiz.defi.perdue', 'Cette partie n’est plus en cours (commencée ailleurs, ou laissée trop longtemps).')
    : r.error === 'ferme' ? T('utopiz.ferme', 'Utopiz est fermé pour le moment.')
    : T('utopiz.defi.reseau', 'Le serveur ne répond pas. Réessayez dans un instant.');
}
async function partieDefi(reprendre) {
  if (!moiMeme.connu || !sid || $('b-defi').disabled && P.phase === 'menu') return;
  // (le temps que le serveur réponde, on ne relance pas deux fois)
  $('b-defi').disabled = $('b-rejouer').disabled = true;
  const r = await demander('/api/utopiz/defi/partie', reprendre ? { reprendre: 1 } : {});
  $('b-defi').disabled = $('b-rejouer').disabled = false;
  if (r.etat) { moiMeme.defi = Object.assign({}, r.etat); }
  if (!r.ok) { noteDuDefi(); return refusDuDefi(r); }
  P.gen++;
  P.mode = 'defi';
  P.moi = 0;
  P.defi = { g: r.g, fin: null };
  P.apres = null;
  P.etat = E.etatDepuisTexte(r.st);
  P.noms = [moiMeme.nom || T('utopiz.vous', 'Vous'), T('utopiz.robot.2', 'Robot architecte')];
  P.bouilles = [moiMeme.bouille || BOUILLE_DEFAUT, 'robot'];
  fermerVoiles();
  poserVisages();
  ouvrirPlan(0);
}
// PRÊT, au défi : le plan part, les deux plans reviennent, l'écran rejoue.
async function envoyerPlanDefi() {
  const gen = P.gen, manche = P.etat.manche;
  const r = await demander('/api/utopiz/defi/plan', { g: P.defi.g, n: manche, p: E.planEnTexte(P.plan) });
  if (gen !== P.gen || P.mode !== 'defi') return;
  if (r.ok) {
    if (r.fin) P.defi.fin = r.fin;
    return jouerManche([E.planDepuisTexte(r.p0 || ''), E.planDepuisTexte(r.p1 || '')], E.etatDepuisTexte(r.st), 0);
  }
  if (r.error === 'manche' && r.st) {
    // La page était en retard d'une manche (une réponse perdue en route) :
    // le serveur rend l'état, on reprend de là.
    P.etat = E.etatDepuisTexte(r.st);
    return ouvrirPlan(0);
  }
  if (r.error === 'reseau') {
    // Rien n'est perdu : le plan reste, on peut redire PRÊT.
    P.prets[P.moi] = false;
    majTout();
    annoncer(T('utopiz.defi.reseau', 'Le serveur ne répond pas. Réessayez dans un instant.'));
    return;
  }
  refusDuDefi(r);
}

// ── Contre un joueur : le fil avec le serveur (balise <uz>) ─────────────────
let reseau = null;
const salon = { joueurs: [], cherche: false, etat: '' };
function ouvrirSalon() {
  if (!moiMeme.connu || !sid || !window.ReseauJeu) return;
  $('menu').hidden = true;
  $('salon').hidden = false;
  if (!reseau) {
    reseau = new window.ReseauJeu.Reseau({
      balise: 'uz', salon: 'lobby', sid, pseudo: moiMeme.user, nom: moiMeme.nom, bouille: moiMeme.bouille,
      surEtat: (t) => { salon.etat = t; rendreSalon(); },
      surEvenement: evenementReseau,
    });
    reseau.connecter();
  } else reseau.sb({ a: 'list' });
  rendreSalon();
}
function fermerSalon() {
  if (reseau) { reseau.sb({ a: 'cancel' }); reseau.fermer(); reseau = null; }
  salon.joueurs = []; salon.cherche = false;
  $('salon').hidden = true;
  $('menu').hidden = false;
}
function rendreSalon() {
  $('salon-etat').textContent = salon.etat || '';
  const liste = $('salon-liste');
  liste.textContent = '';
  const autres = salon.joueurs.filter((j) => j.u !== moiMeme.user);
  if (!autres.length) {
    const v = document.createElement('div');
    v.className = 'vide';
    v.textContent = T('utopiz.salon.vide', 'Personne d’autre pour l’instant. Lancez une recherche : la partie part dès qu’un joueur arrive.');
    liste.appendChild(v);
  }
  autres.forEach((j) => {
    const l = document.createElement('div');
    l.className = 'joueur';
    const nom = document.createElement('b'); nom.textContent = j.n;
    const st = document.createElement('span');
    st.textContent = j.s === 'playing' ? T('utopiz.salon.enPartie', 'en partie') : j.s === 'waiting' ? T('utopiz.salon.cherche', 'cherche un adversaire') : '';
    const b = document.createElement('button');
    b.className = 'bouton'; b.type = 'button';
    b.textContent = T('utopiz.salon.defier', 'Défier');
    b.disabled = j.s === 'playing';
    b.addEventListener('click', () => reseau && reseau.sb({ a: 'challenge', u: j.u }));
    l.append(nom, st, b);
    liste.appendChild(l);
  });
  $('b-chercher').textContent = salon.cherche ? T('utopiz.salon.annuler', 'Annuler la recherche') : T('utopiz.salon.chercher', 'Chercher un adversaire');
}
function evenementReseau(e, el) {
  const a = (n) => el.getAttribute(n);
  if (e === 'lobby') {
    salon.joueurs = [...el.getElementsByTagName('pl')].map((n) => ({ u: n.getAttribute('u'), n: n.getAttribute('n') || n.getAttribute('u'), s: n.getAttribute('s') }));
    const moi = salon.joueurs.filter((j) => j.u === moiMeme.user)[0];
    salon.cherche = !!(moi && moi.s === 'waiting');
    rendreSalon();
  } else if (e === 'start') {
    // Le départ, ou la reprise après une coupure : l'état entier.
    P.gen++;
    P.apres = null;
    P.mode = 'ligne';
    P.moi = Number(a('me')) || 0;
    P.etat = E.etatDepuisTexte(a('st'));
    const js = [...el.getElementsByTagName('p')];
    P.noms = js.map((n) => n.getAttribute('n') || n.getAttribute('u'));
    P.bouilles = js.map((n) => n.getAttribute('f') || '');
    fermerVoiles();
    poserVisages();
    ouvrirPlan(Number(a('d')) || 0);
    // (reprise) ce qui était déjà dit avant la coupure
    if (a('r0') === '1') P.prets[0] = true;
    if (a('r1') === '1') P.prets[1] = true;
    if (P.prets[P.moi]) { P.plan = E.planDepuisTexte(a('p') || ''); dessinerTours(); }
    majTout();
    annonceDuPlan();
  } else if (e === 'pret') {
    if (P.mode !== 'ligne' || P.phase !== 'plan') return;
    P.prets[Number(a('j')) || 0] = true;
    majTout();
    annonceDuPlan();
  } else if (e === 'manche') {
    if (P.mode !== 'ligne') return;
    // Une manche qui arrive alors que la précédente se joue encore à l'écran
    // (un onglet resté en arrière-plan tourne au ralenti ; le serveur, lui, n'a
    // pas attendu) : on coupe le film en cours, on prend l'état qu'il devait
    // laisser, et on joue celle-ci — sans quoi les deux films se marcheraient
    // dessus et l'écran garderait une tour qui n'existe plus.
    if (P.phase === 'resolution' && P.apres) { P.gen++; P.etat = P.apres; P.apres = null; }
    const plans = [E.planDepuisTexte(a('p0') || ''), E.planDepuisTexte(a('p1') || '')];
    jouerManche(plans, E.etatDepuisTexte(a('st')), Number(a('d')) || 0);
  } else if (e === 'end') {
    if (P.mode !== 'ligne') return;
    // Une fin hors manche (abandon, absence) : la partie s'arrête où elle est.
    const r = a('r') || '';
    if (r === 'abandon' || r === 'deconnexion') {
      P.gen++;
      P.etat = E.etatDepuisTexte(a('st'));
      P.jetonsVus = P.etat.jetons.slice();
      finir(Number(a('w')), r);
    }
  } else if (e === 'err') {
    const m = a('m') || '';
    salon.etat = m === 'target-busy' ? T('utopiz.salon.occupe', 'Ce joueur est déjà en partie.')
      : m === 'unknown-player' ? T('utopiz.salon.parti', 'Ce joueur vient de partir.')
      : m === 'ferme' ? T('utopiz.ferme', 'Utopiz est fermé pour le moment.') : salon.etat;
    rendreSalon();
  }
}

// ── Les voiles et les boutons ───────────────────────────────────────────────
function fermerVoiles() { for (const id of ['menu', 'salon', 'regles', 'fin']) $(id).hidden = true; }
function versMenu() {
  P.gen++;
  arreterHorloge();
  P.phase = 'menu';
  P.mode = null;
  fermerVoiles();
  $('menu').hidden = false;
  annoncer('');
  majBarre();
  if (P.defi) { P.defi = null; chargerEtat(); }
}
function quitter() {
  if (P.phase === 'menu') return;
  if (P.phase !== 'fin' && !window.confirm(T('utopiz.quitter.confirmer', 'Abandonner la partie ?'))) return;
  if (P.mode === 'ligne') {
    if (P.phase !== 'fin' && reseau) reseau.sb({ a: 'part' });
    else { fermerVoiles(); $('salon').hidden = false; P.phase = 'menu'; if (reseau) reseau.sb({ a: 'list' }); }
    return;
  }
  versMenu();
}

document.querySelectorAll('.carte').forEach((b) => b.addEventListener('click', () => ajouter(b.dataset.t)));
document.querySelectorAll('#ou button').forEach((b) => b.addEventListener('click', () => choisirPose(b.dataset.pose)));
$('b-annuler').addEventListener('click', () => retirer(P.plan.length - 1));
$('b-pret').addEventListener('click', direPret);
$('cadre-0').querySelector('.pret').addEventListener('click', direPret);
$('blocs-0').addEventListener('click', (ev) => {
  const el = ev.target.closest && ev.target.closest('.bloc.fantome');
  if (el) retirer(Number(el.dataset.i));
});
document.querySelectorAll('[data-niveau]').forEach((b) => b.addEventListener('click', () => partieRobot(Number(b.dataset.niveau))));
$('b-salon').addEventListener('click', ouvrirSalon);
$('b-defi').addEventListener('click', () => partieDefi(false));
$('b-salon-retour').addEventListener('click', fermerSalon);
$('b-chercher').addEventListener('click', () => { if (reseau) reseau.sb({ a: salon.cherche ? 'cancel' : 'seek' }); });
$('b-regles').addEventListener('click', () => { $('regles').hidden = false; });
$('b-aide').addEventListener('click', () => { $('regles').hidden = false; });
$('b-regles-fermer').addEventListener('click', () => { $('regles').hidden = true; });
$('b-quitter').addEventListener('click', quitter);
$('b-rejouer').addEventListener('click', () => {
  if (P.mode === 'robot') return partieRobot(P.niveau);
  if (P.mode === 'defi') return partieDefi(false);
  fermerVoiles(); $('salon').hidden = false; P.phase = 'menu';
  if (reseau) reseau.sb({ a: 'list' });
});
$('b-fin-menu').addEventListener('click', () => { if (P.mode === 'ligne') fermerSalon(); versMenu(); });

// Le clavier : 1 à 4 pour les blocs, B pour la base, S pour le sommet,
// Retour arrière pour retirer, Entrée pour PRÊT.
document.addEventListener('keydown', (ev) => {
  if (P.phase !== 'plan' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (!$('regles').hidden) { if (ev.key === 'Escape' || ev.key === 'Enter') $('regles').hidden = true; return; }
  const i = '1234'.indexOf(ev.key);
  if (i >= 0) ajouter(E.TYPES[i]);
  else if (ev.key === 'b' || ev.key === 'B') choisirPose('bas');
  else if (ev.key === 's' || ev.key === 'S') choisirPose('haut');
  else if (ev.key === 'Backspace') { ev.preventDefault(); retirer(P.plan.length - 1); }
  else if (ev.key === 'Enter') { ev.preventDefault(); direPret(); }
});

// ── Qui suis-je ? (le salon n'existe que pour un membre connecté) ───────────
function noteDuMenu() {
  $('b-salon').disabled = !moiMeme.connu;
  $('menu-note').textContent = moiMeme.connu ? '' : T('utopiz.menu.invite', 'Le défi du jour et le salon sont ouverts aux membres connectés ; le robot, à tout le monde.');
  noteDuDefi();
}
noteDuMenu();
// `premier` : à l'ouverture de la page — une partie qui attendait reprend.
function chargerEtat(premier) {
  if (!sid) return;
  fetch('/api/utopiz/etat?sid=' + encodeURIComponent(sid), { cache: 'no-store' })
    .then((r) => r.json())
    .then((d) => {
      if (!d || !d.ok || !d.user) return;
      moiMeme.connu = true; moiMeme.user = d.user; moiMeme.nom = d.nom || d.user; moiMeme.bouille = d.bouille || '';
      moiMeme.defi = d.defi || null;
      noteDuMenu();
      if (!premier || P.phase !== 'menu') return;
      // Une partie en ligne nous attend (la page a été rechargée, l'onglet
      // fermé par mégarde) : on rouvre le salon, le serveur rend l'état entier.
      if (d.enPartie) ouvrirSalon();
      // De même pour un défi du jour commencé : il reprend où il en était.
      else if (d.defi && d.defi.enCours) partieDefi(true);
    })
    .catch(() => { /* sans réponse : on reste un visiteur */ });
}
chargerEtat(true);

// La poignée d'essai (postes locaux seulement) : les bancs y accélèrent le
// temps et lisent la partie. Rien n'y donne d'avantage — contre le robot, la
// page est seule juge ; en ligne et au défi, le serveur ne croit que les plans.
if (LOCAL) {
  window.UTOPIZ_ESSAI = {
    P, E,
    vitesse(v) { vitesse = v; jeu.style.setProperty('--v', String(v)); },
    tours: () => tours.map((t) => t.map((el) => el.dataset.t + el.dataset.pv + (el.classList.contains('fantome') ? '?' : ''))),
    // Reposer l'écran sur l'état (après l'avoir changé à la main dans un banc).
    rafraichir() { dessinerTours(); majTout(); if (P.phase === 'plan') annonceDuPlan(); },
  };
  if (params.get('vite')) window.UTOPIZ_ESSAI.vitesse(Number(params.get('vite')) || 0.05);
}
})();
