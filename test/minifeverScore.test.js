/*
 * Mini-Fever — la fin de partie côté serveur.
 *
 * Le jeu n'a jamais eu de score : Arcade.mt compte des ÉPREUVES et des VIES,
 * rien d'autre. Le classement est donc de nous, et il tient à deux décisions —
 * le client n'envoie PAS de points, il envoie le déroulé de sa partie (le
 * serveur calcule, et refuse ce qui ne tient pas debout au regard des paliers
 * du jeu) ; et UN SEUL tableau, au barème affiché : dix points l'épreuve
 * remportée, fois (1 + palier) — choisir plus dur rapporte plus, et la règle
 * s'écrit sur la page du jeu comme dans le libellé de chaque ligne.
 *
 * L'album suit la même règle que les monstres de MiniWave : une épreuve
 * remportée pour la première fois donne son picto.
 *
 * Et la partie se PROUVE (antitricheLight.js) : un jeton au départ, le journal
 * à la fin, et le serveur rejoue chaque épreuve — seules les victoires qu'il
 * voit lui-même comptent, au score comme à l'album. Les parties d'ici sont
 * fabriquées par test/aideAntitriche.js (des épreuves aux issues choisies),
 * et le test signe lui-même des jetons « donnés il y a un moment » avec le
 * secret qu'il passe au serveur, pour ne pas attendre leurs minutes réelles.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3505;
const BASE = `http://127.0.0.1:${PORT}`;
const RUN = Date.now().toString(36).slice(-5);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const CLE = 'fever-' + RUN;
const SECRET = 'fever-secret-' + RUN + '-0123456789';
const AT = require(path.join(ROOT, 'antitricheLight.js'));
const A = require('./aideAntitriche.js');
AT.poserSecret(SECRET);

const PALIERS = require(path.join(ROOT, 'public/minifever/engine.js')).PALIERS;
const JEUX = require(path.join(ROOT, 'public/minifever/jeux.js')).JEUX;

let proc = null;
let journal = '';            // ce que le serveur écrit : les refus s'y lisent
before(async () => {
  // Des lignes de la PARENTHÈSE aux quatre tableaux, semées avant le
  // démarrage : 30 épreuves en difficile et 40 en facile. Le boot doit les
  // replier dans le tableau unique en gardant la meilleure au barème —
  // 30 × 10 × 3 = 900 bat 40 × 10 × 1 = 400.
  try {
    const f = path.join(ROOT, 'data/scores.json');
    const d = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { users: {} };
    if (!d.users) d.users = {};
    d.users['fevmig' + RUN] = {
      minifever_difficile: { score: 30, data: '', updatedAt: new Date().toISOString() },
      minifever_facile: { score: 40, data: '', updatedAt: new Date().toISOString() },
    };
    fs.writeFileSync(f, JSON.stringify(d));
  } catch (e) { throw new Error('semis de migration impossible : ' + e.message); }

  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      XMLSOCKET_PORT: '5232', FRUTISCORE_PORT: '5233',
      // Pour déclencher le tirage quotidien à la main, en fin de fichier.
      ADMIN_KEY: CLE,
      ANTITRICHE_SECRET: SECRET,
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout.on('data', (d) => { journal += d.toString(); });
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
    for (const u of Object.keys(d.users || {})) if (u.startsWith('fev')) delete d.users[u];
    fs.writeFileSync(f, JSON.stringify(d));
  } catch { /* rien à nettoyer */ }
});

const joueur = (base) => 'fev' + base + RUN;

async function sidPour(username) {
  const body = JSON.stringify({ username, password: 'secret123' });
  const h = { 'Content-Type': 'application/json' };
  await fetch(BASE + '/api/auth/register', { method: 'POST', headers: h, body });
  const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: h, body });
  const j = await r.json();
  assert.ok(j.sid, 'connexion → sid');
  return j.sid;
}

const finir = (sid, corps) => fetch(BASE + '/api/minifever/score', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(Object.assign({ sid }, corps)),
}).then((r) => r.json());

// Une partie VÉRIFIABLE : `victoires` épreuves gagnées au palier donné (autant
// que le bac à sable en trouve), avec son jeton signé « il y a un moment ».
const parties = new Map();
function partie(username, palier, victoires, graine) {
  const cle = [palier, victoires, graine].join('|');
  if (!parties.has(cle)) parties.set(cle, A.arcadeConstruite(graine, palier, victoires));
  const c = parties.get(cle);
  const j = AT.creerJeton({ jeu: 'minifever', username, mode: palier, graine, t: Date.now() - c.minimumMs - 60000 });
  return Object.assign({}, c, { corps: Object.assign({ jeton: j.jeton }, c.corps) });
}

test('le barème du tableau unique : dix points l\'épreuve, fois (1 + palier)', async () => {
  const u = joueur('a');
  const sid = await sidPour(u);
  const f = partie(u, 0, 3, 101);
  const facile = await finir(sid, f.corps);
  assert.equal(facile.ok, true, JSON.stringify(facile));
  assert.equal(facile.score, f.niveau * 10 * 1);
  assert.equal(facile.classe, true);

  // La règle, noir sur blanc : une épreuve en infernal vaut quatre fois plus
  // — choisir plus dur rapporte plus, dans le MÊME tableau.
  const i = partie(u, 3, 6, 102);
  assert.ok(i.niveau > f.niveau, 'la partie infernale de banc gagne plus d\'épreuves');
  const infernal = await finir(sid, i.corps);
  assert.equal(infernal.score, i.niveau * 10 * 4, 'une épreuve infernale vaut quatre faciles');
  assert.equal(infernal.classe, true, 'et elle passe donc devant');

  // Un score MOINDRE au barème ne remplace pas le record.
  const p = partie(u, 0, 4, 103);
  const petit = await finir(sid, p.corps);
  assert.equal(petit.score, p.niveau * 10);
  assert.ok(petit.score < infernal.score);
  assert.equal(petit.classe, false, 'un score moindre ne déloge pas le record du jour');
  assert.equal(petit.record, infernal.score, 'et le client apprend quel record reste');
});

test('une partie qui ne tient pas debout est refusée', async () => {
  const sid = await sidPour(joueur('b'));
  const p = PALIERS[0];
  // Plus d'épreuves réussies que le palier n'en compte.
  assert.equal((await finir(sid, { palier: 0, niveau: p.lvl + 1, jouees: p.lvl + 1 })).error, 'niveau');
  // Plus d'échecs que de vies.
  assert.equal((await finir(sid, { palier: 0, niveau: 5, jouees: 5 + p.vies + 1 })).error, 'partie');
  // Moins d'épreuves jouées que réussies.
  assert.equal((await finir(sid, { palier: 0, niveau: 5, jouees: 4 })).error, 'partie');
  // Un palier qui n'existe pas — dont le cinquième, jamais utilisé par le jeu.
  assert.equal((await finir(sid, { palier: 9, niveau: 1, jouees: 1 })).error, 'palier');
  assert.equal((await finir(sid, { palier: 4, niveau: 1, jouees: 1 })).error, 'palier');
  // Et sans session valable, personne à classer. (Un sid VIDE ne prouverait
  // rien : la plateforme rattrape alors la dernière session vue depuis la même
  // adresse — getSidFromRequest, pour les vieux appels Flash qui l'omettent.)
  const anonyme = await finir('sid-qui-nexiste-pas', { palier: 0, niveau: 5, jouees: 5 });
  assert.equal(anonyme.error, 'session');
});

test('une épreuve remportée entre à l\'album, une seule fois', async () => {
  const u = joueur('c');
  const sid = await sidPour(u);
  const p1 = partie(u, 0, 4, 201);
  const r = await finir(sid, p1.corps);
  const vus = new Set(p1.gagnees);
  assert.equal(r.pictos.length, vus.size, 'un picto par épreuve gagnée, une fois chacune');

  // Rejouées, elles ne redonnent rien ; les nouvelles, si.
  const p2 = partie(u, 0, 4, 202);
  const r2 = await finir(sid, p2.corps);
  const neuves = new Set(p2.gagnees.filter((c) => !vus.has(c)));
  assert.equal(r2.pictos.length, neuves.size, 'seules les épreuves jamais gagnées donnent un picto');
  for (const c of p2.gagnees) vus.add(c);

  // La liste que le client d'avant envoyait ne compte plus : une clef
  // inventée, ou une épreuve non gagnée, ne débloque rien.
  const p3 = partie(u, 0, 1, 203);
  const r3 = await finir(sid, Object.assign({}, p3.corps, { gagnees: ['gameInexistant', '$ultitem', 'gameTaquin'] }));
  assert.equal(r3.pictos.length, new Set(p3.gagnees.filter((c) => !vus.has(c))).size);
  for (const c of p3.gagnees) vus.add(c);

  // Et l'album affiche bien ce qu'on a gagné.
  const inv = await (await fetch(`${BASE}/api/pictos?sid=${encodeURIComponent(sid)}`)).json();
  const miens = inv.filter((p) => (p.game || p.category) === 'Mini-Fever').map((p) => p.name || p.item);
  assert.equal(miens.length, vus.size, `autant de pictos Mini-Fever que d'épreuves gagnées (${JSON.stringify(miens)})`);
});

/*
 * Le piège à éviter : la consécration partage cent points entre les jeux
 * ACTIFS (computeConsecration : 100 / enabled.length). Y ajouter Mini-Fever
 * ferait baisser le pourcentage de TOUS les joueurs du jour au lendemain, et
 * donnerait à quatre épreuves sur vingt-sept le même poids qu'à MiniWave tout
 * entier. Ses pictos comptent donc pour l'album, pas pour la consécration —
 * comme les pictos inédits de l'admin.
 */
test('les pictos Mini-Fever ne touchent pas à la consécration', async () => {
  const sid = await sidPour(joueur('e'));
  const avant = await (await fetch(`${BASE}/api/consecration?sid=${encodeURIComponent(sid)}`)).json();
  const p = partie(joueur('e'), 0, 6, 301);
  const r = await finir(sid, p.corps);
  assert.ok(r.pictos.length > 0, 'la partie donne des pictos');
  const apres = await (await fetch(`${BASE}/api/consecration?sid=${encodeURIComponent(sid)}`)).json();
  assert.equal(apres.enabledCount, avant.enabledCount, 'le nombre de jeux comptés ne bouge pas');
  assert.equal(apres.overall, avant.overall, 'et le pourcentage non plus');
  assert.ok(!(apres.games || []).some((g) => g.id === 'minifever'),
    'Mini-Fever n\'apparaît pas dans le détail');
  // Mais les pictos, eux, sont bien là.
  const inv = await (await fetch(`${BASE}/api/pictos?sid=${encodeURIComponent(sid)}`)).json();
  assert.equal(inv.filter((x) => (x.game || x.category) === 'Mini-Fever').length, r.pictos.length);
});

test('chaque épreuve portée a son picto, et son image existe', async () => {
  for (const j of JEUX) {
    const nom = j.cle.replace(/^game/, '').toLowerCase();
    const f = path.join(ROOT, 'public/minifever/pictos', nom + '.svg');
    assert.ok(fs.existsSync(f), `${j.cle} a son image (${nom}.svg)`);
    const svg = fs.readFileSync(f, 'utf8');
    assert.match(svg, /^<\?xml/, 'un vrai SVG');
    assert.ok(svg.length > 500, `${nom}.svg n'est pas vide`);
  }
  // La jaquette du disque, pour la feuille de lancement du light.
  assert.ok(fs.existsSync(path.join(ROOT, 'public/fb/fd_minifever.svg')));
});

test('le classement du light : un seul onglet Mini-Fever, la règle sur chaque ligne', async () => {
  const sid = await sidPour(joueur('d'));
  const p = partie(joueur('d'), 2, 5, 401);
  const N = p.niveau;
  const r = await finir(sid, p.corps);
  assert.equal(r.ok, true, JSON.stringify(r));
  const d = await (await fetch(`${BASE}/api/light/challenge?sid=${encodeURIComponent(sid)}`)).json();
  const onglets = (d.games || []).filter((g) => g.game === 'minifever');
  assert.equal(onglets.length, 1, 'un seul tableau pour tous les modes');
  assert.equal(onglets[0].id, 'minifever_arcade');
  assert.equal(onglets[0].name, 'Mini-Fever');
  // Sous CHALLENGE avec les autres jeux, et DÉFI DU JOUR de plein droit : la
  // section C alimente DAILY_RESET_RANKING_SET, donc remise à zéro nocturne
  // et médailles au tirage.
  assert.equal(onglets[0].section, 'C', 'sous Challenge, comme les autres jeux');
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(src, /rk: '15', internal: 'minifever_arcade'[\s\S]{0,120}section: 'C'/,
    'le bureau a son onglet (rk 15, section C) — vignette awards.swf et icône fileIcon comprises');
  assert.ok(!/r\.internal !== 'minifever_arcade'/.test(src),
    'plus aucune exclusion : le tableau se remet à zéro et médaille comme les autres');
  const moi = onglets[0].scores.find((s) => s.isMe);
  assert.ok(moi, 'ma partie y figure');
  assert.equal(moi.score, N * 10 * 3);
  const libelle = `${N * 30} · ${N} épreuve${N > 1 ? 's' : ''} en difficile`;
  assert.equal(moi.label, libelle, 'le libellé dit les points ET d\'où ils viennent');
  const mien = onglets[0].me;
  assert.ok(mien && mien.pos >= 1, 'et « Je suis Nème » est servi');
  assert.equal(mien.label, libelle);
});

test('la parenthèse des tableaux par palier se replie au boot, meilleure ligne gardée', async () => {
  // Les lignes semées avant le démarrage : 30 épreuves en difficile, 40 en
  // facile. Au barème, 900 bat 400 — le tableau unique doit montrer 900,
  // palier difficile, et les tableaux par palier ne plus exister.
  const d = await (await fetch(`${BASE}/api/light/challenge`)).json();
  assert.ok(!(d.games || []).some((g) => /^minifever_(facile|normal|difficile|infernal)$/.test(g.id)),
    'plus de tableaux par palier');
  const jeu = (d.games || []).find((g) => g.id === 'minifever_arcade');
  const migre = jeu.scores.find((s) => s.user === 'fevmig' + RUN);
  assert.ok(migre, 'la ligne a rejoint le tableau unique');
  assert.equal(migre.score, 900, 'la meilleure des deux au barème');
  assert.equal(migre.label, '900 · 30 épreuves en difficile');
});

test('le FD du bureau : un disque à anneau rouge, détourné vers le portage HTML', async () => {
  const sid = await sidPour(joueur('f'));
  // Le disque est dans « Mes disques » de main.swf (catalogue statique).
  const coll = await (await fetch(`${BASE}/ff/ls?uid=disccollector&sid=${encodeURIComponent(sid)}`)).text();
  assert.match(coll, /u="minifeverlight"/, 'le disque est au catalogue');
  assert.match(coll, /u="minifeverlight"[^>]*>3\n/, 'anneau rouge (discType 3) : jamais consommé');
  // Son lancement (do/ld) porte le marqueur `light/minifever`, que ruffle.html
  // détourne vers /minifever/ au lieu de Ruffle.
  const ld = await (await fetch(`${BASE}/do/ld?u=minifeverlight&sid=${encodeURIComponent(sid)}`)).text();
  assert.match(ld, /u="light\/minifever"/, 'le marqueur light');
  assert.match(ld, /t="3"/, 'et le type rouge voyage avec');
  const ruffle = await (await fetch(`${BASE}/ruffle.html`)).text();
  assert.match(ruffle, /"light\/minifever": \{ url: "\/minifever\/"/, 'ruffle.html sait où l\'ouvrir');
});

test('le jeu se sert et se lance depuis le light', async () => {
  const page = await (await fetch(BASE + '/minifever/')).text();
  assert.match(page, /Mini-Fever/);
  assert.match(page, /10 pts par épreuve remportée/, 'le barème est écrit sur la page');
  for (const f of ['engine.js', 'client.js', 'jeux.js']) {
    const r = await fetch(BASE + '/minifever/' + f);
    assert.equal(r.status, 200, `/minifever/${f} est servi`);
  }
  const m = await (await fetch(BASE + '/minifever/sprites/sprites.json')).json();
  assert.ok(m.gameBasket, 'les dessins aussi');

  const light = await (await fetch(BASE + '/light.html')).text();
  assert.match(light, /minifever-frame/, 'le panneau existe');
  assert.match(light, /tab: "minifever", jaquette: "minifever"/, 'et son disque est dans la feuille de lancement');
});

/*
 * « MES SCORES NE S'ENREGISTRENT PAS. » Le guichet refusait en silence — pas
 * une ligne au journal — et la page taisait le refus autant que la réussite
 * tiède (un score moindre que le record du jour, que le classement ne remplace
 * pas). Chaque issue doit se lire : au journal côté serveur, au bandeau côté
 * joueur — et un serveur injoignable se réessaie, le temps d'une mise en ligne.
 */
test('un refus s\'écrit au journal, et la page dit au joueur ce qu\'il advient de son score', async () => {
  const sid = await sidPour(joueur('g'));
  const avant = journal.length;
  assert.equal((await finir(sid, { palier: 0, niveau: 5, jouees: 20 })).error, 'partie');
  assert.equal((await finir('sid-mort', { palier: 0, niveau: 5, jouees: 5 })).error, 'session');
  await wait(150);
  const depuis = journal.slice(avant);
  assert.match(depuis, /\[MINIFEVER\] refus « partie » pour fevg\w+ : palier=0 niveau=5 jouees=20/);
  assert.match(depuis, /\[MINIFEVER\] refus « session » pour sid sid-mort… inconnu : palier=0 niveau=5 jouees=5/);
  // Une partie acceptée mais moindre que le record du jour : le record voyage
  // dans la réponse, pour que la page l'explique au lieu de laisser croire à
  // une perte.
  const pb = partie(joueur('g'), 1, 5, 501);
  const bon = await finir(sid, pb.corps);
  assert.equal(bon.classe, true);
  const pm = partie(joueur('g'), 0, 2, 502);
  assert.ok(pm.niveau * 10 < pb.niveau * 20, 'la seconde partie vaut moins');
  const moindre = await finir(sid, pm.corps);
  assert.equal(moindre.ok, true);
  assert.equal(moindre.classe, false);
  assert.equal(moindre.record, pb.niveau * 20, 'le record du jour, pour le dire au joueur');
  // La page : chaque issue a sa phrase, et un serveur injoignable se réessaie.
  const page = fs.readFileSync(path.join(ROOT, 'public/minifever/index.html'), 'utf8');
  // Les phrases passent par T() (version anglaise) : le français reste écrit
  // en repli, c'est lui qu'on relit ici.
  assert.match(page, /T\('minifever\.nonEnregistre', 'score NON enregistré : \{motif\}', \{ motif \}\)/);
  assert.match(page, /dire\(nonEnregistre\(MOTIFS\[r\.error\] \|\| MOTIFS\.reseau\)\)/);
  assert.match(page, /session: T\('minifever\.motifSession', 'ta session a expiré — reconnecte-toi, puis rejoue'\)/);
  assert.match(page, /dire\(T\('minifever\.connecteToi', 'connecte-toi pour enregistrer tes scores'\)\)/);
  assert.match(page, /dire\(T\('minifever\.rienAClasser', 'aucune épreuve remportée : rien à classer'\)\)/);
  assert.match(page, /' — ton meilleur du jour reste \{record\} : le classement garde le meilleur', \{ record: r\.record \}/);
  assert.match(page, /const ENVOI_ESSAIS = 12;/);
  assert.match(page, /if \(r\.error === 'reseau' && essais < ENVOI_ESSAIS\) \{[\s\S]*?setTimeout\(envoyer, ENVOI_DELAI\);/);
  assert.match(page, /\(hors classement\) — cliquer pour rejouer/, 'le fever dit qu\'il ne classe pas');
  // Et la réponse se lit même hors 200 : un refus n'est plus un silence.
  assert.match(page, /r\.json\(\)\.catch\(\(\) => null\)/);
});

/*
 * LE DÉFI DU JOUR. Mini-Fever se remet à zéro chaque nuit et distribue ses
 * médailles, comme les autres jeux de la section C — sa vignette est gravée
 * dans awards.swf sous l'étiquette « minifever » (empruntée au set d'époque
 * inutilisé de Tubulo), les deux clients la trouvent donc.
 *
 * Ce test DÉCLENCHE le tirage : il vide les tableaux du jour de tout le
 * monde. Il reste donc en DERNIER — les épreuves d'avant comptent sur leurs
 * scores.
 */
test('le tirage quotidien : Mini-Fever se remet à zéro et médaille son podium', async () => {
  const or = joueur('or');
  const argent = joueur('ar');
  const bronze = joueur('br');
  // Trois scores d'arcade en infernal, trois scores distincts — au-dessus
  // des 900 points du joueur semé avant le boot, pour tenir tout le podium.
  // Ils sont posés par l'admin : ce test-ci parle du tirage, pas de la partie
  // (qu'un banc d'essai ne gagne pas cent fois de suite en infernal).
  const poser = async (u, score) => {
    await sidPour(u);
    await fetch(`${BASE}/api/admin/scores/${u}/minifever_arcade`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', 'x-admin-key': CLE },
      body: JSON.stringify({ score, data: '3' }) });
  };
  await poser(or, 4000);
  await poser(argent, 3200);
  await poser(bronze, 2400);

  const avant = await (await fetch(`${BASE}/api/light/challenge`)).json();
  const tableau = (avant.games || []).find((g) => g.id === 'minifever_arcade');
  const mien = (n) => (tableau.scores || []).find((s) => String(s.user).toLowerCase() === n);
  assert.ok(mien(or) && mien(or).score === 4000, 'les trois parties sont au tableau');
  assert.ok(mien(bronze) && mien(bronze).score === 2400);

  // LE TIRAGE.
  const roll = await (await fetch(`${BASE}/api/admin/challenge/roll`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': CLE },
  })).json();
  assert.ok(roll && roll.ok, 'le tirage passe');

  const apres = await (await fetch(`${BASE}/api/light/challenge`)).json();
  const tableauApres = (apres.games || []).find((g) => g.id === 'minifever_arcade');
  assert.equal((tableauApres.scores || []).length, 0,
    'le tableau du jour est vidé — c\'est un défi quotidien, pas un record');

  // Le podium de la veille, dans l'ordre, avec ses médailles.
  const podium = tableauApres.podium || [];
  assert.equal(podium.length, 3, 'trois marches');
  assert.equal(String(podium[0].user).toLowerCase(), or);
  assert.equal(podium[0].medal, 'gold', 'l\'or aux 4000 points');
  assert.equal(String(podium[1].user).toLowerCase(), argent);
  assert.equal(podium[1].medal, 'silver');
  assert.equal(String(podium[2].user).toLowerCase(), bronze);
  assert.equal(podium[2].medal, 'bronze', 'le bronze aux 2400 points');

  // Et la médaille est comptée sur la fiche du champion (avec ses kikooz).
  const sid = await sidPour(or);
  const profil = await (await fetch(
    `${BASE}/api/light/profile?sid=${encodeURIComponent(sid)}`)).json();
  assert.ok(Number(profil.medals) >= 1, 'la fiche compte la médaille');
  assert.ok(Number(profil.kikooz) >= 15, 'et l\'or vaut quinze kikooz');
});
