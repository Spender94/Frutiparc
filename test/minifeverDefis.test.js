/*
 * Mini-Fever — LES DÉFIS et leurs pictos (refonte du 26 décembre 2026).
 *
 * Pour chaque épreuve, trois niveaux (bronze, argent, or) ; valider un niveau
 * donne son picto. Le défi se PROUVE : un jeton au départ, le journal des
 * manches à la fin, et le serveur rejoue chaque manche. Les anciens pictos
 * (un par épreuve gagnée au Challenge) ne sont plus au catalogue, ne se
 * gagnent plus, et sont retirés des inventaires au démarrage.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3541;
const BASE = `http://127.0.0.1:${PORT}`;
const RUN = Date.now().toString(36).slice(-5);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SECRET = 'defi-secret-' + RUN + '-0123456789';
const AT = require(path.join(ROOT, 'antitricheLight.js'));
const A = require('./aideAntitriche.js');
AT.poserSecret(SECRET);
const E = require(path.join(ROOT, 'public/minifever/engine.js'));
const JEUX = require(path.join(ROOT, 'public/minifever/jeux.js')).JEUX;
const FR = require(path.join(ROOT, 'public/minifever/rejeu.js'));
const SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// Une manche à l'issue voulue, comme la joue un Défi : le catalogue réduit à l'épreuve.
function manche(jeu, graine, k, dif, veut) {
  for (let essai = 0; essai < 300; essai++) {
    const r = A.de(graine * 31 + k * 977 + essai * 7919 + 1);
    const s = new E.Socle({ mesures: A.MESURES, catalogue: [jeu] });
    const rec = FR.brancher(s, graine, k);
    s.dif = dif;
    s.tirer(); s.bouger(120, 120); s.lancer();
    const passif = essai % 2 === 1;
    for (let i = 0; rec.epreuves === 0 && i < 4000; i++) {
      if (!passif) {
        if (r() < 0.5) s.bouger(r() * 240, r() * 240);
        if (r() < 0.1) { s.flTactile = false; s.click(); }
        if (r() < 0.1) s.relache();
      }
      s.update(0.8);
    }
    const ep = rec.journal().epreuves[0];
    if (ep && !!ep.g === veut) return ep;
  }
  return null;
}
// Un défi gagné, pour la première épreuve qui s'y prête : { jeu, indice, journal }.
function defiGagne(niveau, graine, apres) {
  const d = E.DEFIS.find((x) => x.niveau === niveau);
  for (let indice = apres || 0; indice < JEUX.length; indice++) {
    const eps = [];
    for (let k = 0; k < d.serie; k++) {
      const ep = manche(JEUX[indice], graine, k, d.dif, true);
      if (!ep) break;
      eps.push(ep);
    }
    if (eps.length === d.serie) return { jeu: JEUX[indice], indice, journal: { v: FR.VERSION, epreuves: eps } };
  }
  throw new Error('aucun défi gagnable trouvé');
}
const jeton = (username, indice, niveau, graine, ilYa) => AT.creerJeton({
  jeu: 'minifeverdefi', username, mode: 1000 + indice * 10 + niveau, graine, t: Date.now() - (ilYa || 120000) }).jeton;

let proc = null;
before(async () => {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      XMLSOCKET_PORT: '5262', FRUTISCORE_PORT: '5263', ANTITRICHE_SECRET: SECRET,
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout.on('data', () => {}); proc.stderr.on('data', () => {});
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(BASE + '/api/loadFrutiSlots?game=snake3')).ok) return; } catch { /* pas prêt */ }
    await wait(250);
  }
  throw new Error('serveur indisponible');
});
after(() => { if (proc) proc.kill('SIGKILL'); });

async function sidPour(username) {
  const body = JSON.stringify({ username, password: 'secret123' });
  const h = { 'Content-Type': 'application/json' };
  await fetch(BASE + '/api/auth/register', { method: 'POST', headers: h, body });
  const j = await (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: h, body })).json();
  assert.ok(j.sid, 'connexion → sid');
  return j.sid;
}
const poster = (chemin, corps) => fetch(BASE + chemin, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps),
}).then((r) => r.json());
const defisDe = (sid) => fetch(BASE + '/api/minifever/defis?sid=' + sid).then((r) => r.json());

test('le catalogue : trois pictos par épreuve, chacun avec son image', () => {
  assert.deepStrictEqual(E.DEFIS.map((d) => d.metal), ['bronze', 'argent', 'or']);
  for (const j of JEUX) {
    const image = j.cle.replace(/^game/, '').toLowerCase();
    for (const d of E.DEFIS) {
      assert.ok(fs.existsSync(path.join(ROOT, 'public/minifever/pictos', `${image}_${d.metal}.svg`)), `${j.cle} a son picto ${d.metal}`);
    }
  }
  assert.strictEqual(fs.readdirSync(path.join(ROOT, 'public/minifever/pictos')).filter((f) => f.endsWith('.svg')).length, JEUX.length * 3,
    'pas d’image orpheline');
});

test('un défi bronze gagné et rejoué donne son picto — une seule fois', async () => {
  const u = 'defa' + RUN;
  const sid = await sidPour(u);
  assert.deepStrictEqual((await defisDe(sid)).defis, {}, 'rien de validé au départ');
  const dep = await poster('/api/minifever/defi/depart', { sid, cle: JEUX[0].cle, niveau: 1 });
  assert.ok(dep.ok && dep.jeton && Number.isFinite(dep.graine), 'le départ donne jeton et graine');

  const g = 4242;
  const c = defiGagne(1, g);
  const j1 = jeton(u, c.indice, 1, g);
  const r = await poster('/api/minifever/defi/fin', { sid, jeton: j1, journal: c.journal });
  assert.strictEqual(r.ok, true, r.raison || r.error);
  assert.strictEqual(r.pictos.length, 1, 'un picto : le bronze');
  assert.match(r.pictos[0], /\(bronze\)$/);
  assert.strictEqual(r.defis[c.jeu.cle], 1);
  assert.strictEqual((await defisDe(sid)).defis[c.jeu.cle], 1, 'le serveur s’en souvient');

  // Le même jeton ne sert pas deux fois.
  const bis = await poster('/api/minifever/defi/fin', { sid, jeton: j1, journal: c.journal });
  assert.strictEqual(bis.ok, false);
  assert.strictEqual(bis.error, 'jeton_deja_rendu');
  // Le même défi refait : validé, mais plus de picto à donner.
  const ter = await poster('/api/minifever/defi/fin', { sid, jeton: jeton(u, c.indice, 1, g), journal: c.journal });
  assert.strictEqual(ter.ok, true);
  assert.strictEqual(ter.pictos.length, 0);
});

test('l’argent donne aussi le bronze qui manquait', async () => {
  const u = 'defb' + RUN;
  const sid = await sidPour(u);
  const g = 777;
  const c = defiGagne(2, g);
  const r = await poster('/api/minifever/defi/fin', { sid, jeton: jeton(u, c.indice, 2, g), journal: c.journal });
  assert.strictEqual(r.ok, true, r.raison || r.error);
  assert.strictEqual(r.pictos.length, 2, 'argent et bronze');
  assert.strictEqual(r.defis[c.jeu.cle], 3);
});

test('ce qui ne se rejoue pas gagné ne donne rien', async () => {
  const u = 'defc' + RUN;
  const sid = await sidPour(u);
  const g = 4242;
  const c = defiGagne(1, g);
  const fin = (jt, journal) => poster('/api/minifever/defi/fin', { sid, jeton: jt, journal });
  // Une manche de moins.
  let r = await fin(jeton(u, c.indice, 1, g), { v: FR.VERSION, epreuves: c.journal.epreuves.slice(0, 1) });
  assert.strictEqual(r.ok, false, 'série incomplète');
  // Le journal du bronze présenté pour l'or.
  r = await fin(jeton(u, c.indice, 3, g), c.journal);
  assert.strictEqual(r.ok, false, 'le bronze ne vaut pas l’or');
  // Une autre graine : les manches ne se reproduisent pas (ou autrement).
  const perdue = manche(c.jeu, g, 0, E.DEFIS[0].dif, false);
  if (perdue) {
    const faux = Object.assign({}, perdue, { g: 1 });
    r = await fin(jeton(u, c.indice, 1, g), { v: FR.VERSION, epreuves: [faux, c.journal.epreuves[1]] });
    assert.strictEqual(r.ok, false, 'une manche perdue déclarée gagnée');
  }
  // Le jeton d'un autre joueur.
  r = await fin(jeton('quelquunautre', c.indice, 1, g), c.journal);
  assert.strictEqual(r.ok, false, 'jeton d’un autre');
  // Rendu plus vite que le jeu ne se joue.
  r = await fin(jeton(u, c.indice, 1, g, 200), c.journal);
  assert.strictEqual(r.ok, false, 'rendu trop vite');
  assert.deepStrictEqual((await defisDe(sid)).defis, {}, 'aucun picto donné');
});

test('le Challenge ne donne plus de picto, et les anciens sont retirés au démarrage', () => {
  const score = SRC.slice(SRC.indexOf("app.post('/api/minifever/score'"), SRC.indexOf('function minifeverRetirerAnciensPictos'));
  assert.doesNotMatch(score, /addGameItem/, 'plus de picto à la fin d’un Challenge');
  const anciens = SRC.slice(SRC.indexOf('const MINIFEVER_ANCIENS_PICTOS'), SRC.indexOf('const MINIFEVER_DEFIS'));
  assert.strictEqual((anciens.match(/'\$fv\w+'/g) || []).length, 27, 'les vingt-sept anciens pictos sont listés');
  assert.strictEqual((SRC.match(/await minifeverRetirerAnciensPictos\(\)/g) || []).length, 2, 'retirés au démarrage, avec ou sans base');
  const db = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
  const f = db.slice(db.indexOf('async function retirerPictosDeTous'), db.indexOf('// Recherche tolérante à la casse'));
  assert.ok(f.indexOf('INSERT INTO user_game_items_retires') < f.indexOf('DELETE FROM user_game_items'), 'copiés avant d’être retirés');
});

test('la page : un membre ne garde rien dans le navigateur, le serveur décide', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/minifever/index.html'), 'utf8');
  assert.match(html, /\/api\/minifever\/defis\?sid=/);
  assert.match(html, /\/api\/minifever\/defi\/depart/);
  assert.match(html, /\/api\/minifever\/defi\/fin/);
  assert.match(html, /function gagnerEtoile\(cle, niveau\) \{\s*if \(sid\) return;/);
  assert.match(html, /src="\/js\/fd-badge\.js" data-jeu="minifever"/, 'le compteur de parties du parc est resté');
  assert.match(html, /src="\/js\/mesure\.js"/);
});

test('les trois trophées : un par niveau, à qui a validé TOUTES les épreuves — et en rattrapage', () => {
  const fs = require('node:fs'), path = require('node:path');
  const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  for (const m of ['bronze', 'argent', 'or']) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'minifever', 'pictos', 'trophee_' + m + '.png')), m);
  }
  // La règle, sortie du serveur et essayée sur de faux inventaires.
  const debut = SRV.indexOf('function minifeverDonnerTrophees(username, user) {');
  const fin = SRV.indexOf("app.get('/api/minifever/defis'", debut);
  assert.ok(debut > 0 && fin > debut);
  const JEUX = ['gameA', 'gameB'].map((cle) => ({ cle }));
  const EPREUVES = [];
  for (const j of JEUX) for (const n of [1, 2, 3]) EPREUVES.push({ cle: j.cle, niveau: n, item: '$fv' + j.cle + n });
  const TROPHEES = [1, 2, 3].map((n) => ({ niveau: n, item: '$fvTrophee' + n, nom: 'T' + n }));
  const donner = new Function('MINIFEVER_TROPHEES', 'MINIFEVER_JEUX', 'MINIFEVER_EPREUVES', `
    const db = { addGameItem: () => Promise.resolve() }, USER_LOG_TYPE = {}, console = { log() {}, error() {} };
    const addAndNotifyUserLog = () => {}, textePicto = () => '', nomDePicto = (x) => x;
    function minifeverDefisDe(user) {
      const a = new Set(user.gameItems), out = {};
      for (const e of MINIFEVER_EPREUVES) if (a.has(e.item)) out[e.cle] = (out[e.cle] || 0) | (1 << (e.niveau - 1));
      for (const k of Object.keys(out)) out[k] = out[k] & 4 ? 7 : (out[k] & 2 ? 3 : out[k] & 1);
      return out;
    }
    ${SRV.slice(debut, fin)}
    return minifeverDonnerTrophees;`)(TROPHEES, JEUX, EPREUVES);
  const essai = (items) => { const u = { gameItems: items.slice() }; return [donner('x', u).map((t) => t.item), u.gameItems]; };
  assert.deepEqual(essai([])[0], [], 'rien à qui n’a rien');
  assert.deepEqual(essai(['$fvgameA1'])[0], [], 'une épreuve sur deux : pas de trophée');
  assert.deepEqual(essai(['$fvgameA1', '$fvgameB1'])[0], ['$fvTrophee1'], 'tout le bronze');
  // Un niveau validé vaut ceux d'en dessous : l'or partout donne les trois d'un coup (le rattrapage).
  assert.deepEqual(essai(['$fvgameA3', '$fvgameB3'])[0], ['$fvTrophee1', '$fvTrophee2', '$fvTrophee3']);
  assert.deepEqual(essai(['$fvgameA3', '$fvgameB2'])[0], ['$fvTrophee1', '$fvTrophee2'], 'l’or manque à une épreuve');
  // Pas deux fois.
  assert.deepEqual(essai(['$fvgameA1', '$fvgameB1', '$fvTrophee1'])[0], []);
  // Le trophée d'UNE épreuve (les Pistons en infernal) : cette épreuve au niveau or, rien d'autre.
  TROPHEES.push({ niveau: 3, item: '$fvTropheeB', nom: 'TB', cle: 'gameB' });
  assert.deepEqual(essai(['$fvgameB3'])[0], ['$fvTropheeB']);
  assert.ok(!essai(['$fvgameB2', '$fvgameA3'])[0].includes('$fvTropheeB'), 'l’argent ne suffit pas, ni l’or d’une autre épreuve');
  TROPHEES.pop();
  assert.match(SRV, /MINIFEVER_TROPHEES\.push\(\{ niveau: 3, metal: 'pistons', item: '\$fvTropheePistons', nom: 'Trophée des Pistons', cle: 'gameTubulo' \}\);/);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'minifever', 'pictos', 'trophee_pistons.png')));
  // Les trois appels : fin d'un défi, ouverture du jeu, chargement du compte.
  assert.match(SRV, /const trophees = minifeverDonnerTrophees\(username, user\);/);
  assert.match(SRV, /minifeverDonnerTrophees\(username, users\[username\]\);   \/\/ le rattrapage, à l'ouverture du jeu/);
  assert.match(SRV, /setImmediate\(\(\) => \{ try \{ minifeverDonnerTrophees\(username, users\[username\]\); \}/);
});
