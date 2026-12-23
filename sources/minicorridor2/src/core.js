// Mini Corridor 2 — cœur du jeu (règles, physique, replay)
//
// Ce fichier est LA seule définition des règles : le navigateur (src/game.js) et le serveur
// (tools/replay.js, tools/verify.js) chargent ce même fichier. Il n'y a donc rien à recopier.
//
// Tout est déterministe : uniquement + − × ÷, pas de Math.pow / Math.exp / Math.cos (dont le dernier
// chiffre peut varier d'un navigateur à l'autre). Une partie rejouée donne donc exactement le même
// résultat sur le serveur, quel que soit le navigateur du joueur.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Corridor2Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- règles ----------
  const R = {
    GAME: 'mini-corridor-2',
    RULES: 30,             // version des règles : à incrémenter à chaque changement de gameplay
    W: 400, H: 200,        // terrain (unités logiques, comme l'original Flash)
    GAP: 120,              // écart horizontal entre deux points du tunnel
    LEVEL: 30,             // variation verticale maximale d'un point au suivant
    BORD: 5,               // marge entre le tunnel et le bord du terrain
    START_WIDTH: 130,      // largeur de départ (100 dans Mini Corridor 1)
    SHRINK: 0.01,          // rétrécissement continu, par image Flash (1/24 s)
    SPEED0: 10,            // vitesse de défilement de départ
    SPEED_GAIN: 0.001,     // gain de vitesse par image Flash
    SQ_EVERY: 1000,        // un resserrement après 1000 points gagnés tunnel ouvert…
    SQ_LEN: 182,           // …pendant 182 points la première fois (4 s : le compteur avance alors de SQ_RATE par image)…
    SQ_RATE: 1.9,          // pendant un resserrement, le compteur avance tout seul, au rythme d'un vaisseau à pleine vitesse
                           // (1,9 point par image Flash) : 400 points ≈ 8,8 s, que le joueur accélère ou non
    SQ_GROW: 91,           // …puis 91 points (2 s) de plus à chaque nouvel événement (4 s, 6 s, 8 s…)
    COUNTDOWN: 72,         // compte à rebours de départ, en images Flash (3 s) : tunnel droit, on peut déjà accélérer
    SQ_FACTOR: 0.75,       // largeur pendant le resserrement = 75 % de la largeur normale…
    SQ_MIN: 34,            // …sans descendre sous 34 (tant que la largeur normale est au-dessus)
    SQ_TRANS: 24,          // durée de la transition, en images Flash (1 s)
    SQ_WARN: 100,          // alerte visuelle 100 points avant (affichage seulement)
    HIT_LOSS: 0.2,         // un contact retire 20 % du score (arrondi à l'entier)
    MAX_HITS: 2,           // contacts permis ; le suivant détruit le vaisseau (sans retirer de points)
    // Mode Classique : un tunnel qui rétrécit, rien d'autre (ni événements, ni ligne, ni bouclier, ni malus d'immobilité).
    // Chaque contact retire CL_HIT_LOSS points. Le joueur VALIDE sa partie d'une touche (bit 8) :
    // le score du moment est son score final. Si un contact fait tomber le score à 0 avant, la partie est perdue.
    CL_HIT_LOSS: 100,      // Classique : points retirés par contact, comme le Corridor du site (score -= 100 ; perdu quand le score n'est plus positif)
    CL_START_WIDTH: 100,   // Classique : largeur de départ et rétrécissement du Corridor du site Frutiparc (public/corridor : largeur = 200/2, −0,01 par image)
    CL_SHRINK: 0.01,
    IDLE_DIST: 1,          // malus d'immobilité : si le vaisseau ne bouge pas de plus de 1 px en hauteur…
    IDLE_TIME: 36,         // …pendant 36 images Flash (1,5 s)…
    IDLE_MULT: 0.5,        // …les points gagnés sont multipliés par 0,5 jusqu'à ce qu'il bouge
    IDLE_UNTIL: 3000,      // le malus ne s'applique que tant que le score est sous 3000, et jamais pendant un resserrement
    // Bifurcation : une fois sur FORK_EVERY, le tunnel ne se resserre pas : il s'élargit, puis un îlot central le divise en deux.
    FORK_EVERY: 2,         // 1 resserrement, 1 bifurcation, et ainsi de suite
    FORK_LANE: 0.85,       // largeur de chaque voie : 85 % de la largeur normale du tunnel…
    FORK_LANE_MIN: 60,     // …sans descendre sous 60 px
    FORK_ISLAND: 20,       // épaisseur minimale de l'îlot (il ondule : chaque face s'écarte plus ou moins du centre)
    FORK_WAVE: 260,        // longueur des ondulations de l'îlot, en px parcourus
    FORK_NARROW: 0.7,      // au plus étroit, une voie garde 70 % de la largeur normale du tunnel…
    FORK_NARROW_MIN: 52,   // …et au moins 52 px
    FORK_MAX: 230,         // largeur maximale du tunnel élargi : plus haut que l'écran normal, d'où le dézoom
    FORK_ZOOM: 0.65,       // dézoom de l'affichage pendant une bifurcation (1 = normal) : on voit 308 px de haut au lieu de 200
    FORK_PAD: 48,          // hauteur en plus, en haut et en bas, que le tunnel élargi peut occuper grâce au dézoom
    FORK_TRANS: 36,        // durée de l'élargissement et du retour à la normale, en images Flash (1,5 s)
    FORK_RAMP: 400,        // longueur des pointes de l'îlot, en px parcourus
    FORK_SPEED: 1.5,       // pendant une bifurcation, le défilement est multiplié par 1,5 (le score, lui, ne change pas)
    FORK_AHEAD: 240,       // l'îlot naît 240 px après le bord droit de l'écran normal (hors de la vue dézoomée)
    // Elle n'apparaît et ne compte que pendant que le joueur accélère.
    // Ligne de trajectoire parfaite : par moments, une ligne suit le centre du tunnel ; dessus, les points sont multipliés (×2, puis +1 à chaque jauge remplie).
    LINE_START: 2100,      // distance parcourue (px) avant la 1re ligne (≈ 3 s à pleine vitesse)
    LINE_EVERY: 9800,      // une ligne tous les 9800 px parcourus (≈ 14 s à pleine vitesse)…
    LINE_LEN: 2800,        // …longue de 2800 px (≈ 4 s)
    LINE_TOL: 10,          // on est « sur la ligne » à moins de 10 px du centre du tunnel
    LINE_MULT0: 1,         // multiplicateur de points au départ : il s'applique en permanence…
    LINE_STEP: 1,          // …et gagne +1 à chaque fois que la jauge de ligne est pleine (×2, ×3…), pour toute la partie
    LINE_FILL: 48,         // temps passé sur la ligne pour remplir la jauge, en images Flash (2 s)
    SHIELD: 120,           // bouclier : 120 images Flash (5 s) sans aucun contact compté ; une seule fois par partie (bit 16 des commandes)
    INVULN: 24,            // protection après un contact, en images Flash (1 s)
    SHIP_HALF: 6,          // demi-hauteur du vaisseau
  };
  const LN_FRICTION = -0.05129329438755058; // ln(0,95) : friction par image Flash
  const LN_EXIT_X = 0.029558802241544403, LN_EXIT_Y = -0.35667494393873245; // ln(1,03) et ln(0,7) : sortie du vaisseau après validation (comme le Corridor du site)

  // exp(x) déterministe : réduction par moitiés (exactes) puis série de Taylor, puis élévations au carré
  function dexp(x) {
    let k = 0;
    while (x > 0.5 || x < -0.5) { x /= 2; k++; }
    let term = 1, sum = 1;
    for (let i = 1; i <= 12; i++) { term *= x / i; sum += term; }
    while (k-- > 0) sum *= sum;
    return sum;
  }

  // ---------- graine : même tunnel pour tous les joueurs ----------
  function hashSeed(s) {
    s = String(s); let h = 1779033703 ^ s.length;
    for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    return h >>> 0;
  }
  function makeRandom(seed) { // mulberry32
    let a = hashSeed(seed);
    return () => {
      a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- état ----------
  function create(seed, mode) {
    const h = R.H / 2;
    return {
      seed, random: makeRandom(seed), h0: hashSeed(seed) | 0,
      mode: mode === 'classique' ? 'classique' : 'challenge', classic: mode === 'classique',
      best: 0,               // plus haut score atteint pendant la partie (information)
      ship: { x: 5, y: h, rot: 0, alive: true, flamme: false },
      tunnel: [h, h, h, h, h, h, h, h], scMod: 0, // 8 points : assez loin devant pour la vue dézoomée
      base: mode === 'classique' ? R.CL_START_WIDTH : R.START_WIDTH,   // largeur normale (rétrécit en continu)
      q: 0, sqTarget: 0,     // resserrement : 0 = largeur normale, 1 = resserré
      scrollSpeed: R.SPEED0, vitx: 0, vity: 0, score: 0,
      // Compteur de resserrement : points GAGNÉS (sans les retraits des contacts) depuis le début de la phase en cours.
      // Tunnel ouvert : il monte jusqu'à SQ_EVERY, puis le resserrement commence. Resserré : il monte jusqu'à sqLen(S).
      // Resserré, il avance tout seul à SQ_RATE : la durée d'un resserrement ne dépend ni du multiplicateur ni de l'accélération.
      cyc: 0, sqOn: false, sqCount: 0,   // sqCount : nombre de resserrements commencés
      fork: false, isl0: 0, isl1: 0, islOpen: false, islMax: 0, islId: 0, // bifurcation en cours ; îlot : début/fin (distance), encore ouvert ?, demi-épaisseur maximale, numéro
      wq: 0,                             // élargissement pour bifurcation : 0 = largeur normale, 1 = élargi
      idleY: 100, idle: 0,               // hauteur de référence et temps passé sans s'en écarter (malus d'immobilité)
      lineMult: R.LINE_MULT0, lineFill: 0, // multiplicateur de points (permanent) et remplissage de sa jauge (temps passé sur la ligne)
      side: 0,                           // voie occupée pendant une bifurcation : -1 haut, 1 bas, 0 hors îlot
      shield: 0, shieldUsed: false,      // bouclier : temps restant, déjà utilisé ?
      dist: 0,                           // distance parcourue depuis le départ, en px (place les lignes de trajectoire)
      count: R.COUNTDOWN,                // compte à rebours de départ restant
      gameover: false, inv: 0, hits: 0,
      done: null, finalScore: null,   // done : 'fin' une fois le vaisseau détruit ; le score final est le score à ce moment-là
      frames: 0, sumTm: 0, ev: [],
    };
  }

  // Hauteur du centre du tunnel en x (courbe lissée entre les points)
  function centerY(S, x) {
    const t = S.tunnel, n = t.length - 1;
    let p = (x - S.scMod) / R.GAP; if (p < 0) p = 0; else if (p > n) p = n;
    const i = Math.floor(p), c = p - i, a = t[i], b = t[i < n ? i + 1 : n];
    return a + (b - a) * (c * c * (3 - 2 * c));
  }
  // Durée (en points gagnés) du resserrement en cours : 400, puis 600, 800…
  function sqLen(S) { return R.SQ_LEN + R.SQ_GROW * Math.max(S.sqCount - 1, 0); }
  // Largeur actuelle du tunnel (resserrement compris)
  function width(S) {
    const b = S.base, n = narrow(S), e = S.q * S.q * (3 - 2 * S.q), f = S.wq * S.wq * (3 - 2 * S.wq);
    return b - (b - n) * e + (wide(S) - b) * f;
  }
  // Hasard déterministe à accès direct (entiers 32 bits) : même résultat partout, sans toucher à la suite S.random du tunnel
  function h01(a, b) {
    let t = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35);
    t ^= t >>> 15; t = Math.imul(t, 0x2c1b3c6d); t ^= t >>> 12; t = Math.imul(t, 0x297a2d39); t ^= t >>> 15;
    return (t >>> 0) / 4294967296;
  }
  // Demi-épaisseur de l'îlot à l'abscisse x de l'écran, côté haut (side = -1) ou bas (side = 1) ; 0 = pas d'îlot.
  // Les deux faces ondulent indépendamment : les deux voies ont des tracés différents, sans jamais se chevaucher.
  function island(S, x, side) {
    const wx = S.dist + x; if (wx <= S.isl0 || (!S.islOpen && wx >= S.isl1)) return 0;
    let t = (wx - S.isl0) / R.FORK_RAMP; if (!S.islOpen) { const b = (S.isl1 - wx) / R.FORK_RAMP; if (b < t) t = b; }
    if (t > 1) t = 1;
    const p = (wx - S.isl0) / R.FORK_WAVE, i = Math.floor(p), c = p - i, k = S.h0 + S.islId * 7919 + (side > 0 ? 104729 : 0);
    const a = h01(k, i), b = h01(k, i + 1), n = a + (b - a) * (c * c * (3 - 2 * c));
    return (R.FORK_ISLAND / 2 + (S.islMax - R.FORK_ISLAND / 2) * n) * (t * t * (3 - 2 * t));
  }
  // Largeur du tunnel élargi pour une bifurcation : deux voies + l'îlot
  function wide(S) { const w = 2 * Math.max(S.base * R.FORK_LANE, R.FORK_LANE_MIN) + R.FORK_ISLAND; return Math.max(S.base, Math.min(w, R.FORK_MAX)); }
  // Le prochain événement sera-t-il une bifurcation ?
  function forkNext(S) { return (S.sqCount + 1) % R.FORK_EVERY === 0; }
  // Le tunnel doit-il être élargi ? Dès l'annonce d'une bifurcation, pendant, et jusqu'à ce que la queue de l'îlot soit sortie de l'écran.
  function wideNow(S) {
    return S.fork || S.islOpen || S.isl1 > S.dist || (!S.sqOn && forkNext(S) && R.SQ_EVERY - S.cyc <= R.SQ_WARN);
  }
  // Y a-t-il une ligne de trajectoire à l'abscisse x de l'écran ?
  function lineAt(S, x) {
    if (S.classic) return false; // pas de ligne en mode Classique
    const w = S.dist + x - R.LINE_START; if (w < 0 || island(S, x, 1) > 0) return false; // pas de ligne dans l'îlot
    return w - Math.floor(w / R.LINE_EVERY) * R.LINE_EVERY < R.LINE_LEN;
  }
  // Vrai si le vaisseau est sur la ligne (points multipliés)
  function onLine(S) {
    if (S.gameover || S.count > 0 || !S.ship.flamme || !lineAt(S, S.ship.x)) return false; // la ligne n'existe que quand on accélère
    const d = S.ship.y - centerY(S, S.ship.x); return d <= R.LINE_TOL && d >= -R.LINE_TOL;
  }
  // Vrai si le malus d'immobilité s'applique
  function idle(S) { return !S.classic && S.idle >= R.IDLE_TIME && !S.sqOn && S.score < R.IDLE_UNTIL; }
  // Largeur qu'aura le tunnel pendant un resserrement
  function narrow(S) { const b = S.base; return Math.min(b, Math.max(b * R.SQ_FACTOR, R.SQ_MIN)); }
  // Pour l'affichage : où en est-on par rapport au prochain resserrement ?
  function phase(S) {
    if (S.classic) return { squeezed: false, fork: false, warn: false, gauge: 0 };
    if (S.sqOn) return { squeezed: true, fork: S.fork, warn: false, gauge: 1 - S.cyc / sqLen(S) };
    return { squeezed: false, fork: forkNext(S), warn: R.SQ_EVERY - S.cyc <= R.SQ_WARN, gauge: S.cyc / R.SQ_EVERY }; // fork : le prochain événement est une bifurcation
  }

  // ---------- une image de jeu ----------
  // tmInt : temps écoulé en 1/10 000 d'image Flash (entier) ; inp : bits 1 haut, 2 bas, 4 accélérer, 8 valider (mode Classique seulement), 16 bouclier.
  // Les événements de l'image sont dans S.ev : 'valide' puis 'exit' (Classique : validation, puis vaisseau sorti de l'écran), 'hit', 'dead', 'squeeze_on', 'squeeze_off', 'fork_on', 'fork_off', 'line_up'.
  function step(S, tmInt, inp) {
    const tm = tmInt / 1e4, sh = S.ship;
    S.ev.length = 0; S.frames++; S.sumTm += tmInt;
    if (S.count > 0) { // compte à rebours : tunnel droit, pas de score ; on peut accélérer pour partir lancé
      S.count -= tm; if (S.count <= 0) { S.count = 0; S.ev.push('go'); }
      if (inp & 4) { S.vitx += tm; sh.flamme = true; } else sh.flamme = false;
      S.vitx *= dexp(LN_FRICTION * tm); sh.x = S.scrollSpeed + S.vitx * 4;
      S.scMod -= (S.scrollSpeed + S.vitx) * tm;
      while (S.scMod < -R.GAP) { S.scMod += R.GAP; S.tunnel.push(S.tunnel[S.tunnel.length - 1]); S.tunnel.shift(); }
      return;
    }
    const playing = !S.gameover;

    S.base -= (S.classic ? R.CL_SHRINK : R.SHRINK) * tm; S.scrollSpeed += R.SPEED_GAIN * tm;
    if (playing) {
      const on = onLine(S), gain = (S.vitx / 10) * tm; S.score += gain * S.lineMult * (idle(S) ? R.IDLE_MULT : 1); // le multiplicateur s'applique en permanence
      if (S.score > S.best) S.best = S.score;
      if (on) { S.lineFill += tm; if (S.lineFill >= R.LINE_FILL) { S.lineFill -= R.LINE_FILL; S.lineMult += R.LINE_STEP; S.ev.push('line_up'); } } // jauge de ligne
      if (!S.classic) S.cyc += S.sqOn ? R.SQ_RATE * tm : gain; // (mode Classique : le compteur reste à 0, il n'y a jamais d'événement) resserré : le compteur avance comme si le joueur accélérait à fond
      if (!S.sqOn && S.cyc >= R.SQ_EVERY) { // début d'un resserrement, ou d'une bifurcation une fois sur FORK_EVERY
        S.sqOn = true; S.sqCount++; S.cyc = 0;
        if (S.sqCount % R.FORK_EVERY === 0) {
          S.fork = true; S.islOpen = true; S.islId = S.sqCount;
          S.islMax = Math.max(wide(S) / 2 - Math.max(S.base * R.FORK_NARROW, R.FORK_NARROW_MIN), R.FORK_ISLAND / 2); S.isl0 = S.dist + R.W + R.FORK_AHEAD; S.ev.push('fork_on');
        }
      }
      else if (S.sqOn && S.cyc >= sqLen(S)) { // fin : le compteur repart de 0 ; l'îlot se referme en pointe
        S.sqOn = false; S.cyc = 0;
        if (S.fork) { S.fork = false; S.islOpen = false; S.isl1 = S.dist + R.W + R.FORK_AHEAD + R.FORK_RAMP; S.ev.push('fork_off'); }
      }
    }
    else if (sh.alive) {
      if (S.done === 'valide') { // partie validée : le vaisseau accélère vers la sortie en se recentrant dans le tunnel ; « exit » quand il a quitté l'écran
        const k = dexp(LN_EXIT_Y * tm); sh.x *= dexp(LN_EXIT_X * tm); sh.y = sh.y * k + centerY(S, sh.x) * (1 - k); sh.rot = 0; sh.flamme = true;
        if (sh.x > R.W + 20) { sh.alive = false; S.ev.push('exit'); }
      }
      else { sh.x -= (S.scrollSpeed + S.vitx) * tm; if (sh.x < 0) sh.alive = false; }
    }

    // défilement et génération du tunnel
    // (bifurcation : défilement accéléré, progressivement, en même temps que le tunnel s'élargit ; les points gagnés ne changent pas)
    const adv = (S.scrollSpeed + S.vitx) * (1 + (R.FORK_SPEED - 1) * (S.wq * S.wq * (3 - 2 * S.wq))) * tm;
    S.scMod -= adv; S.dist += adv;
    while (S.scMod < -R.GAP) {
      S.scMod += R.GAP;
      const old = S.tunnel[S.tunnel.length - 1], m = Math.max(S.base, width(S), wideNow(S) ? wide(S) : 0, 0) / 2 + R.BORD - (wideNow(S) ? R.FORK_PAD : 0); // élargi, il peut déborder de FORK_PAD (vue dézoomée)
      S.tunnel.push(Math.min(R.H - m, Math.max(m, old + Math.floor(S.random() * (R.LEVEL * 2 + 1)) - R.LEVEL)));
      S.tunnel.shift();
    }

    // resserrement : transition progressive vers la largeur visée
    const target = playing && S.sqOn && !S.fork ? 1 : 0, d = tm / R.SQ_TRANS; // pas de resserrement pendant une bifurcation
    if (target !== S.sqTarget) { S.sqTarget = target; S.ev.push(target ? 'squeeze_on' : 'squeeze_off'); }
    if (S.q < target) S.q = Math.min(target, S.q + d); else if (S.q > target) S.q = Math.max(target, S.q - d);
    // bifurcation : le tunnel s'élargit dès l'annonce, puis revient à la normale une fois l'îlot passé
    const wt = playing && wideNow(S) ? 1 : 0, wd = tm / R.FORK_TRANS;
    if (S.wq < wt) S.wq = Math.min(wt, S.wq + wd); else if (S.wq > wt) S.wq = Math.max(wt, S.wq - wd);

    if (playing && S.classic && (inp & 8)) { // Classique : validation, le score est pris en l'état
      S.gameover = true; sh.flamme = true; S.done = 'valide'; S.finalScore = Math.round(S.score); S.ev.push('valide'); return;
    }
    if (playing) {
      // commandes
      if (inp & 4) { S.vitx += tm; sh.flamme = true; } else sh.flamme = false;
      if (inp & 1) S.vity -= tm;
      if (inp & 2) S.vity += tm;
      // déplacement
      const f = dexp(LN_FRICTION * tm); S.vitx *= f; S.vity *= f;
      sh.x = S.scrollSpeed + S.vitx * 4; sh.y += S.vity * tm; sh.rot = S.vity * 2;
      if (sh.y - S.idleY > R.IDLE_DIST || S.idleY - sh.y > R.IDLE_DIST) { S.idleY = sh.y; S.idle = 0; } else S.idle += tm;
      // contact avec une paroi : rebond, et pénalité une seule fois par choc
      if (S.inv > 0) S.inv -= tm;
      if (S.shield > 0) { S.shield -= tm; if (S.shield <= 0) { S.shield = 0; S.ev.push('shield_off'); } }
      if (inp & 16 && !S.shieldUsed && !S.classic) { S.shieldUsed = true; S.shield = R.SHIELD; S.ev.push('shield_on'); } // bouclier : une seule fois
      // Bifurcation : dès que l'îlot arrive à sa hauteur, le vaisseau est dans une voie (S.side) et ne peut plus en changer :
      // l'îlot est infranchissable, même pendant le clignotement d'après contact ou sous bouclier.
      const cy = centerY(S, sh.x);
      if (island(S, sh.x, 1) > 0) { if (!S.side) S.side = sh.y < cy ? -1 : 1; } else S.side = 0;
      const sd = S.side, isl = sd ? island(S, sh.x, sd) : 0, onIsl = sd !== 0 && (sh.y - cy) * sd - R.SHIP_HALF < isl;
      if (onIsl) sh.y = cy + sd * (isl + R.SHIP_HALF); // repoussé au bord de l'îlot
      const dif = sh.y - cy, hw = width(S) / 2;
      if (onIsl || Math.abs(dif) + R.SHIP_HALF > hw) {
        // rebond : l'îlot repousse dans la voie ; une paroi renvoie vers le milieu du tunnel, ou vers le milieu de la voie
        if (onIsl) { if (S.vity * sd < 2) S.vity = sd * 2; } else S.vity = -(dif - sd * (isl + hw) / 2) / 8;
        if (!(S.inv > 0) && !(S.shield > 0)) { // sous bouclier : on rebondit, mais le contact ne compte pas
          S.inv = R.INVULN; S.hits++;
          if (S.classic) { // Classique : le contact retire des points ; à 0 la partie est perdue (il fallait valider avant)
            S.score = Math.max(0, S.score - R.CL_HIT_LOSS);
            if (S.score <= 0) { S.gameover = true; sh.flamme = false; S.done = 'perdu'; S.finalScore = 0; S.ev.push('dead'); } else S.ev.push('hit');
          }
          else if (S.hits > R.MAX_HITS) { S.gameover = true; sh.flamme = false; S.done = 'fin'; S.finalScore = Math.round(S.score); S.ev.push('dead'); } // fin de partie : le score est pris en l'état (le contact fatal ne retire rien)
          else {
            S.score = Math.round(S.score * (1 - R.HIT_LOSS)); S.ev.push('hit');
            if (S.sqOn && !S.fork) { S.sqOn = false; S.cyc = 0; } // un contact interrompt le resserrement ; le compteur repart de 0 (une bifurcation, elle, va jusqu'au bout)
          }
        }
      }
    }
  }

  // ---------- replay : rejoue une partie à partir de ses statistiques ----------
  // stats = { game, rules, seed, mode ('challenge' par défaut, ou 'classique'), replay: { tm: [entiers], inp: '1 caractère par image, en base 32 (0-9, a-v)' } }
  function replay(stats) {
    if (!stats || stats.game !== R.GAME) throw new Error('statistiques d\'un autre jeu : ' + (stats && stats.game));
    if (stats.rules !== R.RULES) throw new Error('version des règles inattendue : ' + stats.rules + ' (attendu ' + R.RULES + ')');
    const tms = stats.replay && stats.replay.tm, inps = stats.replay && stats.replay.inp;
    if (!Array.isArray(tms) || typeof inps !== 'string' || tms.length !== inps.length) throw new Error('replay illisible');
    const S = create(stats.seed, stats.mode);
    for (let i = 0; i < tms.length && !S.done; i++) {
      const inp = parseInt(inps[i], 32);
      if (!Number.isInteger(tms[i]) || tms[i] < 0 || !(inp >= 0)) throw new Error('replay invalide à l\'image ' + i);
      step(S, tms[i], inp);
    }
    return {
      result: S.done || 'incomplet',   // 'fin' (Challenge), 'valide' ou 'perdu' (Classique) ; 'incomplet' : le replay s'arrête avant la fin de la partie
      score: S.done ? S.finalScore : Math.round(S.score),
      mode: S.mode, simTime: S.sumTm / 1e4 / 24, frames: S.frames, hits: S.hits, squeezes: S.sqCount, lineMult: S.lineMult, shield: S.shieldUsed,
    };
  }

  return { R, create, step, centerY, width, narrow, phase, sqLen, idle, lineAt, onLine, island, wide, replay, dexp };
});
