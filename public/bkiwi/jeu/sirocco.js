/*
 * Burning Kiwi — SIROCCO, le circuit qui bouge.
 *
 * D'OÙ IL VIENT. Les vignettes des circuits, telles que Motion-Twin les avait
 * laissées (Games/burningKiwi/images/), sont huit : les sept du jeu, et
 * teaserDesert.jpg, que rien n'a jamais affichée. Un circuit du désert était
 * prévu en 2004 ; il n'est jamais sorti. Le voici. Son sol, ses rochers, ses
 * bulles sont pris dans les planches d'origine ; ses cactus et les affaires de
 * l'explorateur sont neufs, peints à leur manière (scripts/bkiwi-sirocco/).
 *
 * CE QU'IL A DE PARTICULIER. Sur les six autres, la route est la même au
 * premier tour et au dernier : on l'apprend, puis on la récite. Ici, non.
 *
 *   LE VENT souffle d'ouest en est et pousse la voiture : plus vite quand on
 *   l'a dans le dos, moins vite quand on l'a de face, et de travers le reste
 *   du temps — il faut viser à côté de la route pour rester dessus. Il a ses
 *   rafales ; le sable qui file les annonce.
 *
 *   LES DUNES AVANCENT. Chacune mange la route par le bord d'où vient le vent,
 *   un peu plus à chaque seconde. Trois tours, trois circuits. Et LA PASSE, le
 *   raccourci qui évite l'épingle, se referme pendant la course.
 *
 * TOUT SE LIT SUR L'HORLOGE DE LA COURSE. Les rafales et les dunes ne sont pas
 * tirées au sort : elles ne dépendent que du temps écoulé depuis le GO, compté
 * en pas de physique (comme le chrono, cadence.js). Deux courses ont le même
 * vent à la même seconde : un temps se compare à un autre, un fantôme a couru
 * la course qu'on court, et en ligne chacun voit le même désert.
 *
 * COMMENT IL SE BRANCHE. Ce fichier n'ajoute que des données (M.tracks[6],
 * M.CP[6]) et un objet J.sirocco, que moteur.js consulte aux quatre endroits
 * où une course a besoin de lui. Sur un autre circuit, `actif` est faux et
 * aucun de ces appels ne fait quoi que ce soit.
 */
'use strict';

(function (racine) {

const J = racine.BkiwiJeu = racine.BkiwiJeu || {};
const PISTE = 6;

// ── le vent ───────────────────────────────────────────────────────────────
// Des pixels par image de 32e de seconde, l'unité des vitesses du jeu : une
// voiture en fait 10 à 16, 18 sous nitro.
const DIR = { x: 0.985, y: 0.174 };            // plein est, à peine rabattu (scripts/bkiwi-sirocco/trace.js)
const BRISE = 0.7;
const RAFALE = { premiere: 6.5, periode: 9.4, duree: 3.4, force: 1.5, montee: 0.28, maxi: 2.4 };
const ECART = [0, 1.5, -0.8, 0.6, 2, -0.5, 1.1];   // elles ne tombent pas au métronome
const ANNONCE = 0.9;                            // le sable se lève avant que ça pousse

const DUREE = 96;                               // secondes : ce que mettent les dunes à arriver (trois tours bien menés)

// L'enveloppe d'une rafale à l'instant t (s) : 0 dehors, 1 au plus fort.
function rafale(t) {
  const n = Math.max(0, Math.floor((t - RAFALE.premiere + 2) / RAFALE.periode));
  for (let k = Math.max(0, n - 1); k <= n + 1; k++) {
    const u = (t - (RAFALE.premiere + k * RAFALE.periode + ECART[k % ECART.length])) / RAFALE.duree;
    if (u > 0 && u < 1) { const s = Math.sin(Math.PI * u); return { k, v: s * s }; }
  }
  return { k: 0, v: 0 };
}
const force = (t) => { const r = rafale(t); return BRISE + r.v * Math.min(RAFALE.maxi, RAFALE.force + RAFALE.montee * r.k); };
const avancee = (t) => Math.max(0, Math.min(1, t / DUREE));

// ── les données de course ─────────────────────────────────────────────────
function installer(M) {
  const D = J.SIROCCO;
  M.tracks[PISTE] = {
    startPoints: D.startPoints,
    topItems: D.topItems,
    carStatsIA: { rot: 13, accel: 1.1, brake: 0.94, turning: 0.99, maxSpeed: 16, grip: 0.15, skin: -1 },
    totalLaps: 3,
    musique: 4,                                // la bande de Jupiter IV : six musiques pour sept circuits
    difficulty: 0.9,
    title: 'Sirocco',
    summary: 'Le désert de Sirocco avance à chaque seconde. Ralentissez, et la dune vous double !',
  };
  M.CP[PISTE] = D.CP;
}

/*
 * LA PLACE DU CIRCUIT DANS LES MENUS. Deux dessins de burningkiwi.swf ne
 * connaissent que six circuits ; on leur greffe le septième en mémoire, avant
 * que la scène ne naisse (principal.js) — data/bkiwi.json reste ce que
 * l'extraction du SWF a donné.
 *
 *   La vignette. Le symbole 267 porte six clips nommés, track0…track5, que les
 *   menus allument d'après le circuit choisi. « track6 » est taillé comme eux
 *   (la forme 265, le carré aux coins ronds de Mistral kiwi) et garni de
 *   teaserDesert.jpg.
 *
 *   Le palmarès des temps (symbole 501, image 6). Ses six lignes remplissent le
 *   tableau ; dessous, un bandeau que rien n'occupait : c'est la ligne de
 *   Sirocco. Le nom des circuits y est DESSINÉ, pas écrit — le sien se compose
 *   donc avec les lettres de « Solstice » et l'r de « Green Hill ».
 */
function greffer(biblio) {
  const P = biblio.perso, cadre = P[265], planche = P[267];
  if (!J.SIROCCO || !cadre || !planche || P.sirocco) return;
  const copie = (o) => JSON.parse(JSON.stringify(o));
  const forme = copie(cadre);
  forme.ops[0].f.bm.id = 'sirocco';
  P.siroccoForme = forme;
  P.sirocco = { t: 'clip', n: 1, frames: [{ ops: [{ p: 1, c: 'siroccoForme', m: [1, 0, 0, 1, 0, 0] }] }] };
  planche.frames[0].ops.push({ p: 24, c: 'sirocco', m: [1, 0, 0, 1, -62, 1.8], n: 'track' + PISTE });
  racine.KalugaMoteur.chargerImage('/bkiwi/data/img/track06-vignette.jpg', (img) => { biblio.images.sirocco = img; });

  const tableau = P[501], solstice = P[483], green = P[469];
  if (!tableau || !tableau.frames[6] || !solstice || !green) return;
  const [S_, o, , , , i, c] = solstice.ops, r = green.ops[1];
  const nom = Object.assign(copie(solstice), { ops: [] });
  let x = 30.6;
  for (const [lettre, chasse] of [[S_, 9.8], [i, 2.9], [r, 4.4], [o, 7.9], [c, 6.55], [c, 6.55], [o, 7.9]]) {
    const l = copie(lettre);
    l.m[4] = x; x += chasse;
    l.f.c = P[468].couleur;                    // le brun des temps : le bandeau est plus soutenu que les lignes
    nom.ops.push(l);
  }
  P.siroccoNom = nom;
  P.siroccoTour = Object.assign(copie(P[479]), { variable: '_parent.b6' });
  P.siroccoCourse = Object.assign(copie(P[480]), { variable: '_parent.t6' });
  const y = 88.65, ligne = [
    { c: 'siroccoNom', m: [1, 0, 0, 1, -169.95, y] },
    { c: 'siroccoTour', m: [1, 0, 0, 1, -28.6, y + 1.05], r: 5 },
    { c: 'siroccoCourse', m: [1, 0, 0, 1, 75.25, y + 1.05], r: 5 },
    { c: 64, m: [0.59999, 0, 0, 0.59999, -36.05, y + 7.95], r: 5, n: 'lapCar_6' },
    { c: 64, m: [0.59999, 0, 0, 0.59999, 67.6, y + 7.95], r: 5, n: 'totalCar_6' },
  ];
  ligne.forEach((l, k) => {
    tableau.frames[5].ops.push(Object.assign({ p: 900 + k * 40 }, l));
    tableau.frames[6].ops.unshift({ x: 900 + k * 40 });   // comme ses voisines, elle s'en va à l'image suivante
  });
}

// ── la course en cours ────────────────────────────────────────────────────
const S = J.sirocco = {
  PISTE, DIR, DUREE, force, rafale, avancee, installer, greffer,
  actif: false, t: 0, portance: 1, dunes: [], dalles: [], grains: [],

  // attachTrack : on entre sur le circuit (ou sur un autre).
  entrer(id) {
    S.sortir();
    if (id !== PISTE) return;
    const sub = J.M.track.skin.sub;
    S.actif = true;
    S.t = 0;
    S.dunes = [];
    for (const d of J.SIROCCO.dunes) {
      const mc = sub.dunes && sub.dunes[d.nom];
      if (!mc) continue;
      mc.zone._visible = false;                 // le contour ne sert qu'aux roues
      S.dunes.push({ mc, a: d.a, b: d.b, c: d.c, portance: d.portance || 1 });
    }
    S.dalles = J.SIROCCO.dalles.map((d) => ({ mc: sub[d[0]] && sub[d[0]][d[1]], sable: d[0] === 'sable', b: d.slice(2) })).filter((d) => d.mc);
    S.placer();
  },

  // cleanAll : la scène est rangée, le sable avec.
  sortir() {
    S.actif = false;
    S.portance = 1;
    S.dunes = [];
    S.dalles = [];
    S.grains = [];
    const M = J.M;
    if (M && M.sable && typeof M.sable.removeMovieClip === 'function') M.sable.removeMovieClip();
  },

  placer() {
    const a = avancee(S.t);
    for (const d of S.dunes) {
      d.mc._x = d.a[0] + (d.b[0] - d.a[0]) * a;
      d.mc._y = d.a[1] + (d.b[1] - d.a[1]) * a;
      d.mc._xscale = d.mc._yscale = 100 * (d.a[2] + (d.b[2] - d.a[2]) * a);
    }
  },

  // Un pas de physique : l'heure, les dunes, ce qui se voit du vent.
  avancer() {
    if (!S.actif) return;
    S.t += J.G.gtmod / 32;
    if (!J.M.hitBorder) S.portance = 1;
    S.vent = force(S.t);
    S.placer();
    S.cadrer();
    S.mirer();
    S.souffler();
  },

  // N'allumer que ce que la caméra touche. Le défilement (code.as, scrolling)
  // n'est recalculé qu'après nous : la marge couvre ce qu'il fera de ce pas.
  // Et l'option « détails » du jeu compte ici : au plus bas (où « auto » descend
  // de lui-même quand l'appareil peine), les dunes du paysage s'effacent — celles
  // de la route, jamais.
  cadrer() {
    const M = J.M, marge = 30, x0 = -M.track._x - marge, y0 = -M.track._y - marge, x1 = x0 + M.docWidth + 2 * marge, y1 = y0 + M.docHeight + 2 * marge;
    const dunesAuLoin = M.gameQuality !== M.LOW;
    for (const d of S.dalles) d.mc._visible = (dunesAuLoin || !d.sable) && d.b[0] < x1 && d.b[2] > x0 && d.b[1] < y1 && d.b[3] > y0;
    for (const d of S.dunes) {
      const e = d.mc._xscale / 100;
      d.mc._visible = d.mc._x + d.c[0] * e < x1 && d.mc._x + d.c[2] * e > x0 && d.mc._y + d.c[1] * e < y1 && d.mc._y + d.c[3] * e > y0;
    }
  },

  // Les roues sont-elles dans une dune ? (x, y : en pixels de scène, comme borderZone)
  // Le sable d'une dune vaut le bas-côté, sauf celui de la Passe : il vient d'y
  // tomber, il ne porte pas (`portance`), et la voiture s'y enlise. C'est ce
  // qui fait du raccourci un pari au deuxième tour et une erreur au troisième.
  ensable(x, y) {
    if (!S.actif) return false;
    for (const d of S.dunes) if (d.mc.zone.hitTest(x, y, true)) { S.portance = d.portance; return true; }
    return false;
  },

  // Ce que le vent ajoute au déplacement d'une voiture pendant ce pas. Une
  // voiture à l'arrêt, ou les roues dans le sable, tient sur son poids.
  pousser(car, dansLeSable) {
    if (!S.actif || dansLeSable || car.finished) return 0;
    return J.G.gtmod * (S.vent || 0) * Math.min(1, Math.abs(car.speed) / 6);
  },

  // ── ce qui se voit ──

  // L'oasis n'est là que de loin.
  mirer() {
    const M = J.M, mir = M.track.skin.sub.mirage;
    if (!mir) return;
    const d = Math.hypot(M.carPJ.x - mir._x, M.carPJ.y - mir._y);
    mir._alpha = Math.max(0, Math.min(100, (d - 196) / 0.9)) * (0.88 + 0.12 * Math.sin(S.t * 5));
    mir._yscale = 100 + 3 * Math.sin(S.t * 7.3);
  },

  // Le sable qui court. Les grains sont dans le monde, pas sur l'écran : ils
  // glissent quand la caméra glisse, et l'on lit le vent à leur vitesse.
  souffler() {
    const M = J.M, cote = M.docWidth;
    if (!M.sable || !M.sable._parent) {
      M.createEmptyMovieClip('sable', M.calcDepth(M.DP_FXBG));
      S.grains = [];
      for (let i = 0; i < 26; i++) S.grains.push({ x: Math.random() * cote, y: Math.random() * cote, v: 0.75 + Math.random() * 0.5, p: Math.random() * 6.3, r: i / 26 });
      S.camX = M.track._x; S.camY = M.track._y;
    }
    // Le sable se lève un peu avant la poussée : c'est l'annonce.
    const leve = Math.max(rafale(S.t).v, rafale(S.t + ANNONCE).v), pas = J.G.gtmod;
    const dx = M.track._x - S.camX, dy = M.track._y - S.camY;
    S.camX = M.track._x; S.camY = M.track._y;
    const g = M.sable;
    g.clear();
    const nuit = M.nightMode ? 0.45 : 1;
    if (leve > 0.02) {                          // le voile de la rafale
      g.lineStyle();
      g.beginFill(0xf0cf92, 15 * leve * nuit);
      g.moveTo(0, 0); g.lineTo(cote, 0); g.lineTo(cote, cote); g.lineTo(0, cote); g.lineTo(0, 0);
      g.endFill();
    }
    const marge = 90, tour = cote + 2 * marge, detail = M.gameQuality < M.HIGH ? 0.5 : 1;
    for (const q of S.grains) {
      const v = (9 + 17 * leve) * q.v;
      q.x += dx + DIR.x * v * pas; q.y += dy + DIR.y * v * pas + Math.sin(S.t * 3 + q.p) * 0.6;
      q.x = ((q.x + marge) % tour + tour) % tour - marge;
      q.y = ((q.y + marge) % tour + tour) % tour - marge;
      if (q.r > (0.38 + 0.62 * leve) * detail) continue;   // peu de grains par temps calme
      const l = (20 + 46 * leve) * q.v, o = 3.2 * Math.sin(S.t * 4 + q.p);
      g.lineStyle(1 + leve * 0.8, 0xfff3d0, (20 + 38 * leve) * nuit);
      g.moveTo(q.x, q.y);
      g.curveTo(q.x + DIR.x * l * 0.5, q.y + DIR.y * l * 0.5 + o, q.x + DIR.x * l, q.y + DIR.y * l);
    }
    g.lineStyle();
  },
};

})(typeof window !== 'undefined' ? window : globalThis);
