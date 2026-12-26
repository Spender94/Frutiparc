'use strict';
/*
 * LES RECORDS DE MINI-CORRIDOR, MODE PAR MODE — et sa fruticard.
 *
 * À la bascule vers Mini-Corridor 2, le tableau du jour montrera le mode
 * Challenge. Les records d'aujourd'hui sont des records du mode CLASSIQUE :
 * ils sont repris dans leur table (corridor_records) pour TOUS les joueurs,
 * qu'ils aient débloqué le jeu ou non, et chaque partie classée les tient à
 * jour. La carte, elle, ne se montre qu'à qui a la cartouche — et, tant que la
 * cartouche est réservée, qu'aux quatre comptes de la Mini Frusion.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const DBJS = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
const PORT = 3987;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-records';
const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'frutiparc-records-'));
const FICHIER = path.join(DONNEES, 'corridor-records.json');
const enTable = () => JSON.parse(fs.readFileSync(FICHIER, 'utf8'));

// Les scores d'avant : un joueur ordinaire, un des quatre, et un score nul.
fs.writeFileSync(path.join(DONNEES, 'scores.json'), JSON.stringify({ users: {
  joueur: { corridor_classic: { score: 4321, data: '2', updatedAt: '2026-12-14T10:00:00.000Z' }, snake3_classic: { score: 99999, data: '', updatedAt: '2026-12-14T10:00:00.000Z' } },
  sykka: { corridor_classic: { score: 6789, data: '0', updatedAt: '2026-12-15T10:00:00.000Z' } },
  absent: { corridor_classic: { score: 0, data: '', updatedAt: '2026-12-15T10:00:00.000Z' } },
} }));

let proc = null;
before(async () => {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, stdio: 'ignore',
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', CORRIDOR_ANCIEN_CLASSEMENT: '1', ESSAI_LOCAL: '1', ADMIN_KEY: CLE,
      XMLSOCKET_PORT: '5987', FRUTISCORE_PORT: '5988', FRUTI_DATA_DIR: DONNEES,
    }),
  });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(BASE + '/light')).ok) return; } catch { /* pas prêt */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('serveur indisponible');
});
after(() => {
  if (proc) proc.kill('SIGKILL');
  try { fs.rmSync(DONNEES, { recursive: true, force: true }); } catch { /* déjà parti */ }
});

let hote = 0;
const poster = (route, corps, entetes) => fetch(BASE + route, {
  method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.1.' + (++hote) }, entetes || {}), body: JSON.stringify(corps),
});
const sids = {};
// Plus personne n’est servi d’office (26 décembre 2026) : comme n’importe quel joueur, les comptes de ces essais
// ont la console et les cartouches parce qu'ils les ont — ici, données par l'admin à leur inscription.
const EQUIPES = new Set();
async function equiper(username) {
  if (!/^(sykka|kobbs|kasparov|lama1)$/i.test(username) || EQUIPES.has(username)) return;
  EQUIPES.add(username);
  for (const feature of ['miniFrusion', 'cartoucheCorridor', 'cartoucheZibal', 'cartouchePoulpi', 'cartoucheCostomate']) {
    const r = await fetch(BASE + '/api/admin/users/' + username.toLowerCase() + '/game-feature', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': CLE }, body: JSON.stringify({ feature, owned: true }),
    });
    assert.equal(r.status, 200, feature + ' donnée à ' + username);
  }
}
async function connecter(username) {
  if (sids[username]) return sids[username];
  const compte = { username, password: 'essai-local-1' };
  await poster('/api/auth/register', compte);
  const { sid } = await (await poster('/api/auth/login', compte)).json();
  assert.ok(sid, username + ' est connecté');
  await equiper(username);
  return (sids[username] = sid);
}
const fiche = async (sid, u) => (await fetch(`${BASE}/api/light/fiche?sid=${encodeURIComponent(sid)}&u=${u}`)).json();
const carte = (sid, u) => fetch(`${BASE}/api/light/fruticard?sid=${encodeURIComponent(sid)}&g=corridor&u=${u}`);
const cartes = async (sid, u) => (await fiche(sid, u)).scores.fcards.map((c) => c.id);
// Les textes de la carte, sans les DATES des records (elles ont leur propre contrôle, `dates`).
const tousTextes = (c) => c.lignes.flatMap((l) => (l.list || []).filter((m) => m.type === 'text').map((m) => m.param.text));
const estDate = (t) => /^\d\d\/\d\d\/\d{4}$/.test(t);
const textes = (c) => tousTextes(c).filter((t) => !estDate(t));
const dates = (c) => tousTextes(c).filter(estDate);
const donnerCartouche = async (u, owned) => {
  const r = await poster(`/api/admin/users/${u}/game-feature`, { feature: 'cartoucheCorridor', owned }, { 'x-admin-key': CLE });
  assert.equal(r.status, 200, 'cartouche ' + (owned ? 'donnée à ' : 'reprise à ') + u);
};
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
async function jouer(sid, score, attente) {
  const p = await (await poster('/api/corridor/partie', { sid })).json();
  assert.ok(p.ok && p.jeton, 'un jeton de partie');
  await attendre(attente);
  return (await poster('/api/corridor/score', { sid, jeton: p.jeton, score, chocs: 0, duree: attente })).json();
}

test('la reprise : au démarrage, les records d’aujourd’hui sont rangés au mode classique — pour tous', async () => {
  // Personne n'est encore connecté, personne n'a de cartouche : les records y sont déjà.
  const t = enTable();
  assert.equal(t.joueur.classique.score, 4321, 'un joueur sans cartouche a son record');
  assert.equal(t.joueur.classique.at, '2026-12-14T10:00:00.000Z', 'à sa date');
  assert.equal(t.joueur.classique.source, 'reprise');
  assert.equal(t.sykka.classique.score, 6789);
  assert.equal(t.joueur.challenge, undefined, 'le challenge est vide : rien n’y est inventé');
  assert.equal(t.absent, undefined, 'un zéro n’est pas un record');
  assert.deepEqual(Object.keys(t).sort(), ['joueur', 'sykka'], 'un autre jeu n’y entre pas');
});

test('le titre et la carte : pour tous, chez tous — même sans avoir débloqué le jeu', async () => {
  const sykka = await connecter('Sykka'), kobbs = await connecter('Kobbs'), joueur = await connecter('joueur');
  // Le titre est là pour tous, en fin de liste — suivi de Poulpi chez qui a sa cartouche (les quatre comptes).
  for (const [sid, u] of [[sykka, 'sykka'], [joueur, 'joueur'], [joueur, 'sykka'], [kobbs, 'joueur']]) {
    const liste = (await fiche(sid, u)).scores.fcards.filter((c) => c.id !== 'poulpi' && c.id !== 'zibal' && c.id !== 'minifever');
    assert.deepEqual(liste[liste.length - 1], { id: 'corridor', nom: 'Mini-Corridor' }, 'le titre chez ' + u);
    assert.equal((await carte(sid, u)).status, 200, 'la carte de ' + u);
  }
  // Un joueur hors des quatre lit son record classique sur sa carte, et celui d'un autre.
  assert.deepEqual(textes(await (await carte(joueur, 'joueur')).json()), ['mode challenge', 'aucun record', 'mode classique', '4321 points']);
  assert.deepEqual(textes(await (await carte(joueur, 'sykka')).json()), ['mode challenge', 'aucun record', 'mode classique', '6789 points']);
  // Les autres cartes ne bougent pas (Poulpi en plus chez Sykka : elle a sa cartouche).
  assert.deepEqual((await cartes(joueur, 'joueur')), (await cartes(sykka, 'sykka')).filter((id) => id !== 'poulpi' && id !== 'zibal'));
  // La cartouche ne change rien à la carte (elle sert aux essais suivants).
  await donnerCartouche('sykka', true);
  await donnerCartouche('joueur', true);
  assert.ok((await cartes(sykka, 'sykka')).includes('corridor'));
});

test('la Mini-Frusion reste réservée : la carte ouverte à tous n’ouvre rien d’autre', async () => {
  const joueur = await connecter('joueur');
  // Les routes de Mini-Corridor 2 n'existent pas pour lui, même avec une cartouche donnée.
  assert.equal((await poster('/api/corridor2/partie', { sid: joueur })).status, 404);
  assert.equal((await poster('/api/corridor2/score', { sid: joueur, score: 10 })).status, 404);
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  // La carte ne consulte plus ni la cartouche ni la liste des quatre…
  const corps = /async function carteCorridorVisible\(proprietaire\) \{([\s\S]*?)\n\}/.exec(src)[1];
  assert.doesNotMatch(corps, /voitMiniFrusion|userOwnsGameFeature/);
  // … et les deux articles restent réservés.
  for (const cle of ['miniFrusion', 'cartoucheCorridor']) {
    assert.match(src, new RegExp(cle + ':\\s*\\{[^}]*reserve: true'), cle + ' reste réservé');
  }
});

test('la carte : mode classique (le record repris) et mode challenge', async () => {
  const sykka = await connecter('Sykka'), kobbs = await connecter('Kobbs');
  const c = await (await carte(sykka, 'sykka')).json();
  assert.equal(c.ok, true);
  assert.equal(c.titre, 'Mini-Corridor');
  assert.deepEqual(textes(c), ['mode challenge', 'aucun record', 'mode classique', '6789 points']);
  // Plus de vaisseaux sur la carte (26 décembre 2026 : le jeu n'en aura qu'un).
  const images = c.lignes.flatMap((l) => (l.list || []).filter((m) => m.type === 'url'));
  assert.equal(images.length, 0, 'aucun vaisseau sur la carte');
  // La date du record : une seule ici, celle du record classique (pas de record en challenge).
  assert.equal(dates(c).length, 1, 'une date par record');
  const ligneRecord = c.lignes.find((l) => (l.list || []).some((m) => m.type === 'text' && m.param.text === '6789 points'));
  assert.deepEqual(ligneRecord.list.filter((m) => m.type !== 'spacer').map((m) => m.type), ['text', 'text'], 'le score, puis la date');
  // Un compte qui n'a jamais joué : la carte est là, vide.
  assert.deepEqual(textes(await (await carte(kobbs, 'kobbs')).json()), ['mode challenge', 'aucun record', 'mode classique', 'aucun record']);
});

test('chaque partie classée tient le record à jour — sans jamais le faire descendre', async () => {
  const sykka = await connecter('Sykka'), nouveau = await connecter('pilote');
  // Un premier record, pour un joueur qui n'en avait pas — et qui n'a pas la cartouche.
  let r = await jouer(nouveau, 60, 1600);
  assert.equal(r.ok, true, JSON.stringify(r));
  await attendre(150);
  assert.equal(enTable().pilote.classique.score, 60, 'écrit aussitôt');
  assert.equal(enTable().pilote.classique.source, 'partie');
  // Sykka fait moins que son record de toujours : classé au jour (le tableau du jour ne garde que le meilleur du jour, déjà 6789), record intact.
  r = await jouer(sykka, 50, 1500);
  assert.equal(r.ok, true, JSON.stringify(r));
  await attendre(150);
  assert.equal(enTable().sykka.classique.score, 6789, 'un score plus faible ne remplace pas le record');
  assert.equal(enTable().joueur.classique.score, 4321, 'les autres ne bougent pas');
  // Un meilleur score du joueur le fait monter.
  r = await jouer(nouveau, 90, 2200);
  assert.equal(r.ok, true, JSON.stringify(r));
  await attendre(150);
  assert.equal(enTable().pilote.classique.score, 90);
});

// ── MINI-CORRIDOR 2 : ses parties écrivent les records, après avoir été rejouées ──
const C2 = require(path.join(ROOT, 'sources', 'minicorridor2', 'src', 'core.js'));
// Une partie HONNÊTE, fabriquée avec les règles mêmes du jeu : une image Flash par pas.
function partie2(seed, mode, pilote) {
  const S = C2.create(seed, mode), tm = [], inp = [];
  for (let i = 0; i < 20000 && !S.done; i++) {
    const k = pilote(i);
    tm.push(10000); inp.push(k.toString(32));
    C2.step(S, 10000, k);
  }
  const sec = +(tm.length / 24).toFixed(3);
  return { score: S.finalScore, fin: S.done, stats: { game: C2.R.GAME, rules: C2.R.RULES, seed, mode: S.mode, hits: S.hits, frames: tm.length,
    simTime: sec, clientTime: sec, maxDt: 42, pauses: 0, pauseTime: 0, replay: { tm, inp: inp.join('') } } };
}
// Challenge : on accélère, puis on monte dans la paroi (trois chocs, fin). Classique : on accélère, puis on valide.
const challenge = (seed, n) => partie2(seed, 'challenge', (i) => (i < 72 + n ? 4 : 5));
// Le tunnel change à chaque démarrage : on valide dès qu'on a des points, avant le premier virage.
const classique = (seed) => {
  for (const n of [100, 90, 85, 80, 78, 76, 74]) {
    const p = partie2(seed, 'classique', (i) => (i < n ? 4 : 8));
    if (p.fin === 'valide' && p.score > 0) return p;
  }
  throw new Error('pas de partie classique validée sur ce tunnel');
};
// Le serveur refuse une partie plus longue que le temps écoulé depuis son jeton (à 5 s près) : on attend ce qu'il faut.
const laisserJouer = (p) => attendre(Math.max(0, Math.round(p.stats.simTime * 1000) - 3500));
// Le tunnel change à chaque démarrage : deux parties de challenge aux scores différents, la moins bonne d'abord.
function deuxChallenges(seed) {
  const l = [0, 20, 40, 60, 80].map((n) => challenge(seed, n)).filter((p) => p.fin === 'fin' && p.score > 0 && p.stats.simTime < 11)
    .sort((a, b) => a.score - b.score);
  assert.ok(l.length >= 2 && l[l.length - 1].score > l[0].score, 'deux parties de challenge distinctes sur ce tunnel');
  return [l[0], l[l.length - 1]];
}
const depart = async (sid) => (await poster('/api/corridor2/partie', { sid })).json();
const rendre = async (sid, jeton, score, stats) => (await poster('/api/corridor2/score', { sid, jeton, score, stats })).json();

test('Mini-Corridor 2 : une partie rejouée écrit le record de son mode — challenge et classique', async () => {
  const sykka = await connecter('Sykka'), lama = await connecter('Lama1');
  // CHALLENGE : le premier record du mode.
  let d = await depart(sykka);
  assert.ok(d.ok && d.jeton && typeof d.graine === 'string', 'un jeton et la graine du tunnel');
  assert.equal((await depart(lama)).graine, d.graine, 'le même tunnel pour tous');
  let [p, mieux] = deuxChallenges(d.graine);
  await laisserJouer(p);
  let r = await rendre(sykka, d.jeton, p.score, p.stats);
  assert.deepEqual(r, { ok: true, score: p.score, mode: 'challenge', record: true });
  assert.equal(enTable().sykka.challenge.score, p.score);
  assert.equal(enTable().sykka.classique.score, 6789, 'le classique ne bouge pas');
  assert.deepEqual(textes(await (await carte(sykka, 'sykka')).json()), ['mode challenge', p.score + ' points', 'mode classique', '6789 points']);
  // Une meilleure partie fait monter le record ; une moins bonne le laisse.
  d = await depart(sykka);
  await laisserJouer(mieux);
  assert.equal((await rendre(sykka, d.jeton, mieux.score, mieux.stats)).record, true);
  d = await depart(sykka);
  await laisserJouer(p);
  assert.equal((await rendre(sykka, d.jeton, p.score, p.stats)).record, false);
  assert.equal(enTable().sykka.challenge.score, mieux.score);
  // CLASSIQUE : le même record que celui du premier jeu. Sykka fait moins que ses 6789 : intact.
  d = await depart(sykka);
  const c = classique(d.graine);
  assert.equal(c.fin, 'valide');
  r = await rendre(sykka, d.jeton, c.score, c.stats);
  assert.deepEqual(r, { ok: true, score: c.score, mode: 'classique', record: false });
  assert.equal(enTable().sykka.classique.score, 6789);
  // Lama1 n'avait aucun record classique : sa partie de Mini-Corridor 2 en devient un.
  d = await depart(lama);
  r = await rendre(lama, d.jeton, c.score, c.stats);
  assert.equal(r.record, true);
  assert.equal(enTable().lama1.classique.score, c.score);
  assert.equal(enTable().lama1.challenge, undefined);
});

test('Mini-Corridor 2 : rien ne s’écrit sans une partie qui se rejoue', async () => {
  const sykka = await connecter('Sykka');
  const avant = JSON.stringify(enTable());
  const essai = async (fabrique, quoi) => {
    const d = await depart(sykka);
    const p = deuxChallenges(d.graine)[1];
    await laisserJouer(p);
    const envoi = fabrique(p, d);
    const r = await rendre(sykka, envoi.jeton === undefined ? d.jeton : envoi.jeton, envoi.score, envoi.stats);
    assert.equal(JSON.stringify(enTable()), avant, quoi + ' : la table n’a pas bougé');
    return { r, d, p };
  };
  // Un score gonflé, sur une vraie partie : la réponse est la même, le record n'est pas écrit.
  let e = await essai((p) => ({ score: p.score + 5000, stats: p.stats }), 'score gonflé');
  assert.deepEqual(e.r, { ok: true, score: e.p.score + 5000, mode: 'challenge', record: false });
  // Le jeton d'une partie rendue ne ressert pas.
  assert.equal((await rendre(sykka, e.d.jeton, e.p.score + 5000, e.p.stats)).error, 'jeton_deja_rendu');
  // Sans la partie, ou avec une partie illisible.
  e = await essai(() => ({ score: 999999, stats: undefined }), 'sans statistiques');
  assert.equal(e.r.record, false);
  e = await essai((p) => ({ score: 999999, stats: Object.assign({}, p.stats, { replay: { tm: [1e9], inp: '4' } }) }), 'partie illisible');
  assert.equal(e.r.record, false);
  // Une partie jouée sur un autre tunnel que celui du jeton.
  e = await essai(() => { const a = deuxChallenges('un-autre-tunnel')[1]; return { score: a.score, stats: a.stats }; }, 'autre graine');
  assert.equal(e.r.record, false);
  // Un mode déclaré qui n'est pas celui de la partie : rejouée dans ce mode, elle ne donne pas ce score.
  e = await essai((p) => ({ score: p.score, stats: Object.assign({}, p.stats, { mode: 'classique' }) }), 'mode maquillé');
  assert.equal(e.r.record, false);
  // Sans jeton, ou avec celui du premier jeu.
  assert.equal((await rendre(sykka, '', 500, e.p.stats)).error, 'jeton');
  const premier = await (await poster('/api/corridor/partie', { sid: sykka })).json();
  assert.equal((await rendre(sykka, premier.jeton, 500, e.p.stats)).error, 'jeton');
  assert.equal(JSON.stringify(enTable()), avant);
});

test('Mini-Corridor 2 : ses routes n’existent que pour les quatre comptes, et ne touchent aucun classement', async () => {
  const joueur = await connecter('joueur');
  assert.equal((await poster('/api/corridor2/partie', { sid: joueur })).status, 404);
  assert.equal((await poster('/api/corridor2/score', { sid: joueur, jeton: 'x', score: 10 })).status, 404);
  assert.equal((await poster('/api/corridor2/partie', {})).status, 404, 'ni sans session');
  // Le tableau du jour reste celui du premier jeu : ces routes n'écrivent que les records.
  const routes = SRV.slice(SRV.indexOf(' * LES SCORES DE MINI-CORRIDOR 2'), SRV.indexOf('function cartoucheBureau'));
  assert.doesNotMatch(routes, /fixerScore|quetesEvenement|scoresData/);
  assert.match(routes, /if \(!CORRIDOR_CLASSIQUE_EST_LE_CLASSEMENT && mode === 'challenge' && v\.level !== 'triche_probable' && rejoue && rejoue\.score === score\) \{/);
  assert.match(routes, /Corridor2Verif\.verify\(/);
  assert.match(routes, /if \(v\.level !== 'triche_probable' && rejoue && rejoue\.score === score\) \{\s*try \{ battu = await corridorRecordNoter\(username, mode, score/);
  const scores = JSON.parse(fs.readFileSync(path.join(DONNEES, 'scores.json'), 'utf8'));
  assert.doesNotMatch(JSON.stringify(scores), /corridor2/);
  // La page du jeu demande son jeton avant de partir et rend sa partie avec lui.
  const page = fs.readFileSync(path.join(ROOT, 'sources', 'minicorridor2', 'page-parc.html'), 'utf8');
  assert.match(page, /getSeed: function \(\) \{[\s\S]*?\/api\/corridor2\/partie/);
  assert.match(page, /submitScore: function \(score, stats\) \{[\s\S]*?\/api\/corridor2\/score/);
});

test('le code : la table, la reprise au démarrage, l’interrupteur de la bascule, et rien côté Flash', () => {
  assert.match(DBJS, /CREATE TABLE IF NOT EXISTS corridor_records \([\s\S]*?user_id\s+INTEGER REFERENCES users\(id\) ON DELETE CASCADE[\s\S]*?PRIMARY KEY \(user_id, mode\)/);
  // La reprise et l'écriture d'une partie ne font que MONTER un record.
  assert.equal((DBJS.match(/WHERE EXCLUDED\.score > corridor_records\.score/g) || []).length, 2);
  // La reprise tourne à chaque démarrage, avec et sans base.
  const boot = SRV.slice(SRV.indexOf('async function boot()'));
  assert.equal((boot.slice(0, 6000).match(/await corridorReprendreRecords\(\)/g) || []).length, 2);
  // L'interrupteur de la bascule arrête les trois écritures venues du classement.
  // (Ce fichier joue l'AVANT-bascule, CORRIDOR_ANCIEN_CLASSEMENT=1 ; l'après est dans corridorBascule.test.js.)
  assert.match(SRV, /const CORRIDOR_CLASSIQUE_EST_LE_CLASSEMENT = process\.env\.CORRIDOR_ANCIEN_CLASSEMENT === '1';/);
  assert.match(SRV, /CORRIDOR_CLASSIQUE_EST_LE_CLASSEMENT \? \{\} : \{ jusquau: CORRIDOR_DERNIER_JOUR_CLASSIQUE, sansEnPlace: true \}/);
  assert.match(SRV, /if \(!CORRIDOR_CLASSIQUE_EST_LE_CLASSEMENT\) return 0;   \/\/ sans base/);
  assert.match(SRV, /async function corridorRecordRecalculer\(username\) \{\s*if \(!CORRIDOR_CLASSIQUE_EST_LE_CLASSEMENT\) return;/);
  assert.match(SRV, /if \(r\.updated && CORRIDOR_CLASSIQUE_EST_LE_CLASSEMENT\) \{\s*corridorRecordNoter\(username, 'classique', score/);
  // Un score annulé par l'admin refait le record, dans les deux cas (du jour, archivé).
  const annuler = SRV.slice(SRV.indexOf('async function annulerScoreTriche'), SRV.indexOf('function distributionScores'));
  assert.equal((annuler.match(/if \(rankingId === 'corridor_classic'\) await corridorRecordRecalculer\(u\)/g) || []).length, 2);
  // La liste d'époque des cartes (celle du bureau Flash) n'a pas Mini-Corridor.
  const flash = /const FCARD_GAMES = \[([^\]]*)\]/.exec(SRV)[1];
  assert.doesNotMatch(flash, /corridor/);
  // Les clients n'écrivent pas ces records : pas de case de fruticard pour ce jeu.
  const blanche = SRV.slice(SRV.indexOf('const SLOTS_ECRITS_PAR_LES_CLIENTS'), SRV.indexOf('function slotEcritParLesClients'));
  assert.doesNotMatch(blanche, /corridor/);
});

test('le vaisseau du score : gardé dans la donnée, plus affiché nulle part', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  // Chaque écriture porte « chocs:vaisseau ».
  assert.match(src, /persistScore\(username, 'corridor_classic', score, corridorDonnee\(chocs, CORRIDOR_VAISSEAU_ACTUEL\)\)/);
  assert.match(src, /corridorRecordNoter\(username, 'classique', score, corridorDonnee\(chocs, CORRIDOR_VAISSEAU_ACTUEL\)\)/);
  assert.match(src, /corridorRecordNoter\(username, mode, score, corridorDonnee\(rejoue\.hits, CORRIDOR_VAISSEAU_ACTUEL\), 'partie'\)/);
  // … mais il ne s'AFFICHE plus (26 décembre 2026 : le jeu n'aura qu'un vaisseau) :
  // ni colonne « Vaisseau » aux scores, ni vaisseau sur la carte.
  const sid = await connecter('Sykka');
  const r = await (await fetch(`http://localhost:${PORT}/api/light/challenge?sid=${sid}`)).json();
  assert.doesNotMatch(JSON.stringify(r), /corridor_ship/);
});
