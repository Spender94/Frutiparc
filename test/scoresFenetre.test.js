/*
 * Le TABLEAU DES SCORES du portage light — la fenêtre du bureau, reproduite.
 *
 * Le mobile affichait sa propre grammaire : des pastilles corail, une liste
 * verte, un jeu par onglet. Le bureau, lui, ouvre une fenêtre « Scores » à deux
 * volets — la liste des classements à gauche (Challenge, puis Championnat), le
 * tableau à droite : les médaillés de la veille, « Je suis Nème avec … », puis
 * les lignes Frutiz / Score / Heure, bouille du joueur comprise.
 *
 * Ce fichier tient les deux moitiés de la ressemblance :
 *   · la SOURCE — /api/light/challenge suit LEGACY_RANKINGS (l'ordre, les
 *     libellés et les sections que le bureau reçoit par listRankings), et
 *     chaque ligne porte ce que le bureau affiche (bouille, heure, rang) ;
 *   · les IMAGES — les trois icônes de la fenêtre (podium, coupe, médaille à
 *     couronne) et les médailles des deux classements pilotes existent
 *     vraiment, au format attendu.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3502;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-scores-fenetre';
const RUN = Date.now().toString(36).slice(-5);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let proc = null;
before(async () => {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      ADMIN_KEY: CLE, XMLSOCKET_PORT: '5280', FRUTISCORE_PORT: '5281',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout.on('data', () => {});
  proc.stderr.on('data', () => {});
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(BASE + '/api/loadFrutiSlots?game=snake3')).ok) return; } catch { /* pas prêt */ }
    await wait(250);
  }
  throw new Error('serveur indisponible');
});
after(() => {
  if (proc) proc.kill('SIGKILL');
  try {
    const f = path.join(ROOT, 'data/scores.json');
    const d = JSON.parse(fs.readFileSync(f, 'utf8'));
    for (const u of Object.keys(d.users || {})) if (u.startsWith('fen')) delete d.users[u];
    fs.writeFileSync(f, JSON.stringify(d));
  } catch { /* rien à nettoyer */ }
});

const hdr = { 'Content-Type': 'application/json', 'x-admin-key': CLE };
const joueur = (b) => 'fen' + b + RUN;

async function inscrire(pseudo, bouille) {
  const body = JSON.stringify({ username: pseudo, password: 'secret123' });
  await fetch(BASE + '/api/auth/register', { method: 'POST', headers: hdr, body });
  const r = await fetch(BASE + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  const sid = (await r.json()).sid;
  assert.ok(sid, 'session de ' + pseudo);
  if (bouille) await fetch(`${BASE}/do/eb?sid=${sid}&b=${bouille}`);
  return sid;
}
const poserScore = (pseudo, rk, score) =>
  fetch(`${BASE}/api/admin/scores/${pseudo}/${rk}`, {
    method: 'PATCH', headers: hdr, body: JSON.stringify({ score }) });
const tableau = async (sid, params) =>
  (await fetch(`${BASE}/api/light/challenge?sid=${sid}${params || ''}`)).json();

// ── La source : la même liste que le bureau ───────────────────────────────

test('la liste des classements est celle du bureau : ordre, libellés, sections', async () => {
  const sid = await inscrire(joueur('liste'));
  const d = await tableau(sid);

  const challenge = (d.games || []).filter((g) => g.section === 'C').map((g) => g.name);
  assert.deepEqual(challenge, [
    // Kaluga a DEUX défis du jour : le jeu à grappe, puis le freestyle (une
    // partie sans grappe de plus de mille points) — cf. kalugaAvecGrappe.
    'Burning kiwi', 'Frutisnake 2', 'Motion Ball 2', 'Swapou 2', 'Kaluga grappe', 'Kaluga freestyle',
    'Frutibandas', 'Grapiz', 'Mini-Pixiz', 'Mini-Wave',
    // Mini-Fever ferme la marche, sous Challenge comme les autres jeux — mais
    // son tableau unique est un RECORD permanent, écarté de la remise à zéro
    // quotidienne (DAILY_RESET_RANKING_SET) : jamais de podium de la veille.
    'Mini-Fever',
    // Puis les jeux invités OUVERTS D'OFFICE (JEUX_INVITES, ouvertParDefaut) :
    // MiniCorridor, et Utopiz depuis qu'il compte au Challenge par son défi du
    // jour contre l'Architecte. Un jeu invité fermé par l'admin quitterait
    // cette liste — ici, serveur neuf, ils sont tous deux ouverts.
    'Mini-Corridor', 'Utopiz',
  ], 'la section Challenge : celle du bureau, Mini-Fever compris');

  const championnat = (d.games || []).filter((g) => g.section === 'L').map((g) => g.name);
  assert.deepEqual(championnat, [
    // Les deux Concours n'ont PLUS d'onglet : ils encombraient le tableau pour
    // deux records qui bougent peu — ils se consultent au livre des records du
    // Club (/api/club/records), où RANKINGS les garde.
    // L'ordre est celui du bureau : kikooz (rk '9'), le CHAMPIONNAT de
    // Frutibandas (rk '7' — le light n'en servait pas, sa section était donc
    // amputée d'une ligne), le CHAMPIONNAT de Frutisnake (rk '18', le Battle
    // en ligne noté à l'Elo), le CHAMPIONNAT de Grapiz (rk '8', les parties
    // en différé), le TOURNOI de Frutisnake (rk '16'), puis les deux
    // classements « joueur » que main.swf ajoute lui-même à la liste reçue.
    'Class. kikooz', 'Frutibandas', 'Frutisnake', 'Grapiz', 'Snake tournoi',
    'Classement XP', 'Class. consécration',
  ], 'la section Championnat : la même que celle du bureau, sans les Concours');

  // Les libellés viennent bien du descriptif du bureau, pas d'une table à part.
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  for (const nom of ['Burning kiwi', 'Frutisnake 2', 'Class. kikooz']) {
    assert.ok(src.includes(`rn: '${nom}'`), `« ${nom} » est un libellé de LEGACY_RANKINGS`);
  }
  // Et le jour affiché est celui de Paris.
  assert.match(d.day, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(d.past, false, 'par défaut, on regarde aujourd\'hui');
});

test('chaque ligne porte ce que le bureau affiche : rang, bouille, score, heure', async () => {
  const bouilles = {
    or: '100000010000000000000000',
    argent: '110000020000000000000000',
    bronze: '120000030000000000000000',
  };
  const sidOr = await inscrire(joueur('or'), bouilles.or);
  await inscrire(joueur('ag'), bouilles.argent);
  const sidMoi = await inscrire(joueur('moi'), bouilles.bronze);
  await poserScore(joueur('or'), 'minipixiz_classic', 9000);
  await poserScore(joueur('ag'), 'minipixiz_classic', 5000);
  await poserScore(joueur('moi'), 'minipixiz_classic', 1000);

  const d = await tableau(sidMoi);
  const g = (d.games || []).find((x) => x.id === 'minipixiz_classic');
  assert.ok(g, 'l\'onglet Mini-Pixiz est là');
  const mien = g.scores.find((s) => s.user.toLowerCase() === joueur('moi'));
  assert.ok(mien, 'je figure au tableau');
  assert.equal(mien.isMe, true);
  assert.ok(mien.pos >= 1, 'la ligne connaît son rang (le bureau l\'imprime à gauche)');
  assert.equal(mien.bouille, bouilles.bronze, 'et ma bouille voyage avec (colonne des vignettes)');
  assert.match(mien.time, /^\d{2}:\d{2}$/, 'l\'heure est au format de la colonne « Heure »');
  // Le séparateur de milliers du français est une espace fine insécable.
  assert.match(mien.label, /^1\s000$/, 'le score est formaté comme au bureau');

  // « Je suis Nème avec … » — même quand on n'est pas dans les premières lignes.
  assert.ok(g.me, 'mon rang est donné à part');
  assert.equal(g.me.pos, g.scores.findIndex((s) => s.isMe) + 1);
  assert.match(g.me.label, /^1\s000$/);

  // Les rangs se suivent, et chacun porte SA bouille (data/scores.json peut
  // déjà contenir d'autres joueurs : on cherche le nôtre par son nom).
  assert.equal(g.scores[0].pos, 1, 'la première ligne est le rang 1');
  const meilleur = g.scores.find((s) => s.user.toLowerCase() === joueur('or'));
  assert.ok(meilleur, 'le mieux classé de nos trois figure au tableau');
  assert.equal(meilleur.bouille, bouilles.or, 'avec sa propre bouille');
  assert.equal(meilleur.isMe, false, 'et ce n\'est pas moi');
  assert.ok(meilleur.pos < mien.pos, 'il est devant moi');

  // Un visiteur sans session n'a pas de rang à afficher.
  const anonyme = await (await fetch(`${BASE}/api/light/challenge`)).json();
  const ga = (anonyme.games || []).find((x) => x.id === 'minipixiz_classic');
  assert.equal(ga.me, null, 'sans session, pas de « Je suis … »');
  assert.ok(ga.scores.every((s) => s.isMe === false));
  assert.ok(sidOr);
});

test('un jour passé se demande par sa date, et n\'affiche pas les médailles du jour', async () => {
  const sid = await inscrire(joueur('hier'));
  const aujourdhui = (await tableau(sid)).day;
  const veille = new Date(aujourdhui + 'T12:00:00Z');
  veille.setUTCDate(veille.getUTCDate() - 1);
  const cle = veille.toISOString().slice(0, 10);

  const d = await tableau(sid, '&day=' + cle);
  assert.equal(d.day, cle, 'le jour demandé est celui rendu');
  assert.equal(d.today, aujourdhui, 'et on sait toujours quel jour est aujourd\'hui');
  assert.equal(d.past, true, 'le client saura afficher la flèche « jour suivant »');
  for (const g of d.games.filter((x) => x.section === 'C')) {
    assert.deepEqual(g.podium, [], 'un jour passé ne montre pas les médailles d\'après');
  }
  // Une date fantaisiste retombe sur aujourd'hui plutôt que de casser.
  const bancal = await tableau(sid, '&day=pas-une-date');
  assert.equal(bancal.day, aujourdhui);
  assert.equal(bancal.past, false);
});

test('BURNING KIWI suit le circuit DU JOUR DEMANDÉ, pas celui d\'aujourd\'hui', async () => {
  /* Ses circuits se relaient (d'après le quantième) et chacun a son
     classement — `bkiwi_track<N>_challenge`. L'archive garde donc chaque
     journée sous le circuit qui se courait CE JOUR-LÀ.

     Le circuit se calculait sans regarder le jour demandé : reculer d'un jour
     interrogeait l'archive sous le circuit d'AUJOURD'HUI, qui n'y a aucune
     ligne. L'onglet Burning Kiwi restait vide pour tous les jours passés —
     seul de tous les jeux, les autres n'ayant qu'un classement dont le nom ne
     change pas. */
  const sid = await inscrire(joueur('bk'));
  const aujourdhui = (await tableau(sid)).day;
  const idDeBkiwi = (d) => (d.games || []).find((g) => g.game === 'bkiwi').id;

  // Six circuits jusqu'en 2026 (le quantième modulo six) ; sept ensuite, par
  // blocs de sept jours, chaque bloc commençant un cran plus loin — recalculé
  // ici pour que le test ne se contente pas de répéter le code du serveur.
  const circuitDe = (cle) => {
    const p = new Date(cle + 'T12:00:00Z');
    const debut = Date.UTC(p.getUTCFullYear(), 0, 0, 12);
    const jour = Math.floor((p.getTime() - debut) / 86400000);
    if (p.getUTCFullYear() < 2027) return jour % 6;
    const bloc = Math.floor((jour - 1) / 7), rang = (jour - 1) % 7;
    return (1 + bloc + rang) % 7;
  };

  const vus = new Set();
  for (let n = 0; n < 6; n++) {
    const d = new Date(aujourdhui + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() - n);
    const cle = d.toISOString().slice(0, 10);
    const rep = await tableau(sid, '&day=' + cle);
    assert.equal(idDeBkiwi(rep), `bkiwi_track${circuitDe(cle)}_challenge`,
      `le ${cle} se courait sur le circuit ${circuitDe(cle)}`);
    vus.add(idDeBkiwi(rep));
    // L'onglet garde son nom : c'est le CLASSEMENT qui change, pas le jeu.
    assert.equal((rep.games || []).find((g) => g.game === 'bkiwi').name,
      (await tableau(sid)).games.find((g) => g.game === 'bkiwi').name);
  }
  // Six jours d'affilée, ce sont six circuits différents — et donc jamais deux
  // fois le même classement. (Au passage d'une année, le quantième repart de 1 :
  // un circuit peut revenir au bout de cinq jours.)
  assert.ok(vus.size >= 5, 'six jours, six circuits : ' + [...vus].join(' '));
});

// ── Les images de la fenêtre ──────────────────────────────────────────────

test('les trois icônes de la fenêtre existent, découpées du rendu du bureau', () => {
  // Podium (Challenge), coupe (Championnat), médaille à couronne (chaque ligne).
  for (const [nom, lMax, hMax] of [
    ['score_podium', 60, 60], ['score_coupe', 60, 70], ['score_medaille', 40, 40],
  ]) {
    const p = path.join(ROOT, 'public/fb/' + nom + '.png');
    assert.ok(fs.existsSync(p), `${nom}.png est là`);
    const png = fs.readFileSync(p);
    assert.equal(png.slice(1, 4).toString('latin1'), 'PNG', `${nom} est un PNG`);
    const l = png.readUInt32BE(16), h = png.readUInt32BE(20);
    assert.ok(l > 8 && l <= lMax && h > 8 && h <= hMax, `${nom} à la bonne échelle (${l}×${h})`);
    assert.equal(png[25], 6, `${nom} garde sa transparence (RGBA)`);
  }
});

test('les deux classements pilotes ont enfin leurs médailles, comme les sept autres', () => {
  // Sans elles, le bandeau des médaillés de la veille restait vide pour
  // MiniPixiz et Mini-Wave — les seuls jeux dont la vignette manquait.
  for (const jeu of ['minipixiz', 'miniwave', 'snake', 'kaluga']) {
    for (const couleur of ['gold', 'silver', 'bronze']) {
      const p = path.join(ROOT, `public/fb/medal_${couleur}_${jeu}.png`);
      assert.ok(fs.existsSync(p), `medal_${couleur}_${jeu}.png est là`);
      const png = fs.readFileSync(p);
      const l = png.readUInt32BE(16), h = png.readUInt32BE(20);
      assert.ok(l >= 90 && l <= 110 && h >= 90 && h <= 110,
        `medal_${couleur}_${jeu} au gabarit des autres (${l}×${h})`);
    }
  }
});

// ── La fenêtre, côté page ─────────────────────────────────────────────────

test('le panneau du light reproduit la fenêtre : barre de titre, deux volets, pied', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');

  // La charpente.
  assert.match(html, /<div id="sc-fenetre">/, 'le cadre de la fenêtre');
  assert.match(html, /<span id="sc-titre-txt">/, 'la barre de titre nomme le classement');
  assert.match(html, /<div id="sc-liste">/, 'le volet des classements');
  assert.match(html, /<div id="sc-table">/, 'le volet du tableau');
  assert.match(html, /id="sc-jour-prec"[\s\S]{0,400}id="sc-jour"[\s\S]{0,400}id="sc-jour-suiv"/,
    'le pied : une date entre deux flèches');

  // Les couleurs relevées sur le rendu du bureau (et pas approchées à l'œil).
  assert.match(html, /#sc-fenetre \{[\s\S]*?background: #FACE68/, 'le fond doré de la fenêtre');
  assert.match(html, /#sc-liste, #sc-table \{[\s\S]*?#FBD888 linear-gradient\(180deg, #FDEDC8 0, #FBD888 14px\)/,
    'les deux panneaux crème, dégradé compris');
  assert.match(html, /\.sc-entete, \.sc-ligne \{[\s\S]*?color: #433005/, 'le brun du tableau');

  // Les trois images de la fenêtre, à leur place.
  assert.match(html, /"score_podium"/, 'le podium devant « Challenge »');
  assert.match(html, /"score_coupe"/, 'la coupe devant « Championnat »');
  assert.match(html, /score_medaille\.png/, 'la médaille devant chaque classement');

  // Le contenu du volet droit, dans l'ordre du bureau.
  assert.match(html, /class="sc-podium"/, 'les médaillés de la veille en tête');
  assert.match(html, /medal_' \+ p\.medal \+ '_/, 'avec leur vraie médaille');
  assert.match(html, /T\.n\("light\.scJeSuis", g\.me\.pos, \{ one: "Je suis \{n\}er avec \{score\}", other: "Je suis \{n\}ème avec \{score\}" \}/, 'puis « Je suis Nème avec … »');
  // `cp.Score` compose l'en-tête dans cet ordre-là, les COLONNES ANNEXES
  // glissées entre le score et l'heure (cf. test/scoresAnnexes.test.js).
  assert.match(html, /<span class="f">Frutiz<\/span>[\s\S]{0,120}Score[\s\S]{0,300}Heure/,
    'puis les colonnes Frutiz / Score / <annexes> / Heure');
  assert.match(html, /FPBouilleVignette\.html\(s\.bouille\)/, 'et la bouille de chaque joueur');
  assert.match(html, /xmlEscape\(s\.time/, 'ainsi que l\'heure de son score');

  // Les sections sont celles du serveur, pas une liste recopiée.
  assert.match(html, /\[\["C", T\("light\.scChallenge", "Challenge"\), "score_podium"\], \["L", T\("light\.scChampionnat", "Championnat"\), "score_coupe"\]\]/,
    'les deux sections sont pilotées par le champ `section` de l\'API');

  // Et l'ancienne grammaire du mobile a bien disparu.
  assert.ok(!/class="scores-tab/.test(html), 'plus de pastilles corail');
  assert.ok(!/id="scores-body"/.test(html), 'plus de liste verte');
});

/*
 * Les deux retouches de look du sélecteur de jour et des vignettes.
 *
 * Le bureau pose son sélecteur de jour SOUS l'arborescence, dans la colonne de
 * gauche, entre deux boutons roses — et non centré sous la fenêtre entière. Et
 * les bouilles y sont posées à même le panneau doré : la capture PNG, elle, est
 * peinte sur le vert des cartes du forum, un carré qui saute aux yeux ailleurs.
 */
test('le sélecteur de jour est celui du bureau : sous la liste, entre deux boutons roses', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  // Le pied vit DANS la colonne de gauche, sous la liste.
  assert.match(html, /<div id="sc-gauche">[\s\S]{0,200}<div id="sc-liste">[\s\S]{0,200}<div id="sc-pied">/,
    'la colonne de gauche porte la liste puis le pied');
  assert.match(html, /#sc-gauche \{[\s\S]*?flex-direction: column/, 'et les empile');
  // Les deux boutons sont aux extrémités, la date au milieu.
  assert.match(html, /#sc-pied \{[\s\S]*?justify-content: space-between/,
    'les flèches aux deux bouts, la date entre');
  // Les boutons roses du bureau, pas des flèches quelconques.
  for (const f of ['fleche_gauche.svg', 'fleche_droite.svg']) {
    assert.match(html, new RegExp('/fb/' + f.replace('.', '\\.')), f + ' est le dessin employé');
    assert.ok(fs.existsSync(path.join(ROOT, 'public/fb', f)), f + ' existe');
  }
});

/*
 * ROUVRIR, C'EST REVENIR AU JOUR MÊME.
 *
 * Le jour consulté (`scoresJour`) et la page (`scoresDebut`) vivaient d'une
 * ouverture à l'autre : qui remontait au 3 mars, fermait le tableau et le
 * rouvrait, le retrouvait au 3 mars — sans rien pour lui dire que ce n'étaient
 * pas les scores d'aujourd'hui. Le pied de fenêtre reste le seul chemin vers
 * les jours passés.
 */
test('le tableau rouvre sur le jour même, quel que soit le jour quitté', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  // L'ouverture de la rubrique remet les deux curseurs à zéro AVANT de charger.
  assert.match(html,
    /if \(tab === "scores"\) \{ scoresJour = ""; scoresDebut = 0; loadChallengeScores\(\); \}/,
    'activateTab("scores") repart du jour et de la première page');
  // Le jour vide, c'est aujourd'hui : la requête ne porte alors pas de `day`.
  assert.match(html, /\(scoresJour \? "&day=" \+ encodeURIComponent\(scoresJour\) : ""\)/);
  // Et le pied de fenêtre garde son droit de remonter le temps.
  assert.match(html, /scoresJour = scDecale\(challengeScores\.day, -1\);/);
});

test('les bouilles du tableau n’ont plus de carré vert à détourer', () => {
  // C'était une capture PNG peinte sur le vert des cartes du forum (#E8F8D3) :
  // posée sur le panneau doré de la fenêtre, le carré sautait aux yeux, et il
  // fallait le retirer pixel par pixel (`detourer`). Le moteur JS dessine sur
  // fond TRANSPARENT : il n'y a plus rien à détourer.
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  assert.match(html, /FPBouilleVignette\.html\(s\.bouille\)/, 'le tableau dessine la bouille');
  assert.ok(!/FPBouilleThumb/.test(html), 'plus de capture PNG dans le light');
  const vig = fs.readFileSync(path.join(ROOT, 'public/js/bouille-vignette.js'), 'utf8');
  assert.doesNotMatch(vig, /background/, 'le canevas ne peint aucun fond');
  // Et la case du tableau accepte bien un canevas de 18 px.
  assert.match(html, /\.sc-ligne \.b img, \.sc-ligne \.b canvas \{ width: 18px; height: 18px;/);
});

/*
 * Les deux CONCOURS (Frutisnake, Swapou) ont quitté le tableau des scores : ils
 * l'alourdissaient pour deux records qui bougent peu. Ils vivent au LIVRE DES
 * RECORDS du Club — encore faut-il pouvoir y aller depuis le mobile, qui n'avait
 * aucune entrée « Club ». D'où la tuile, et son icône : celle du BUREAU.
 */
test('le light a sa tuile Club, avec l\'icône du bureau (linkClub de fileIcon.swf)', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  assert.match(html, /data-go="club"/, 'la tuile existe sur l\'accueil');
  assert.match(html, /if \(go === "club"\) return window\.open\("\/club\/"/,
    'et elle ouvre le Club, où les concours se consultent');
  assert.match(html, /<img src="\/fb\/icone_club\.svg"/, 'elle porte l\'icône extraite');

  // L'ICÔNE vient bien du bureau : main.swf ne la dessine pas lui-même, il
  // charge fileIcon.swf, dont le clip 223 est la feuille des raccourcis —
  // l'image « linkClub » (la prune violette). C'est la même que LEGACY_RANKINGS
  // demande avec g='linkClub' pour les classements « Club ».
  const svg = fs.readFileSync(path.join(ROOT, 'public/fb/icone_club.svg'), 'utf8');
  assert.match(svg, /^<svg /, 'un vrai SVG (vecteur : net à toutes les tailles)');
  assert.ok(svg.length > 1500, 'et le dessin complet, dégradés compris');
  assert.match(svg, /radialGradient/, 'la prune garde ses dégradés d\'origine');

  const { imageDe, CLIP, ETIQUETTE } = require(path.join(ROOT, 'scripts/extract-club-icone.js'));
  const G = require(path.join(ROOT, 'scripts/lib/swf-greffe.js'));
  const { body } = G.lireSwf(path.join(ROOT, 'public/fileIcon.swf'));
  assert.equal(imageDe(body, CLIP, ETIQUETTE), 84,
    'fileIcon.swf porte toujours « linkClub » à l\'image 84 du clip 223');
  assert.match(fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8'), /g: 'linkClub'/,
    'et les classements « Club » du bureau pointent sur la MÊME image');
});
