'use strict';
/*
 * LA MINI-FRUSION EST RÉSERVÉE À QUATRE COMPTES : Sykka, Kobbs, Kasparov et Lama1.
 *
 * Le serveur seul en donne la clé (`miniFrusion` dans /api/light/bureau/objets),
 * et la page ne monte ni l'icône « Mes cartouches » ni la console sans elle.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const JS = fs.readFileSync(path.join(ROOT, 'public', 'bureau-frutiz.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const PORT = 3991;
const BASE = `http://127.0.0.1:${PORT}`;
const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'frutiparc-mini-'));

let proc = null;
before(async () => {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, stdio: 'ignore',
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', ESSAI_LOCAL: '1', ADMIN_KEY: 'cle-mini',
      XMLSOCKET_PORT: '5991', FRUTISCORE_PORT: '5992', FRUTI_DATA_DIR: DONNEES,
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

// Une adresse par requête : les inscriptions sont limitées à cinq par adresse.
let hote = 0;
const poster = (route, corps) => fetch(BASE + route, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.' + (++hote) }, body: JSON.stringify(corps),
});
async function connecter(username) {
  const compte = { username, password: 'essai-local-1' };
  await poster('/api/auth/register', compte);
  const { sid } = await (await poster('/api/auth/login', compte)).json();
  assert.ok(sid, username + ' est connecté');
  return sid;
}
const lire = async (sid) => (await fetch(BASE + '/api/light/bureau/objets?sid=' + encodeURIComponent(sid))).json();
const poserCartouche = (sid) => poster('/api/light/bureau/objets',
  { sid, action: 'make', type: 'cartouche', uid: 'cart_corridor', pos: { x: 10, y: 10 } });

test('la liste tient en quatre noms', () => {
  const liste = /const MINI_FRUSION_POUR = new Set\(\[([^\]]*)\]\)/.exec(SRV)[1];
  assert.deepEqual([...liste.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort(), ['kasparov', 'kobbs', 'lama1', 'sykka']);
});

test('les quatre comptes l’ont, et posent leurs cartouches', async () => {
  for (const nom of ['Sykka', 'Kobbs', 'Kasparov', 'Lama1']) {
    const sid = await connecter(nom);
    assert.equal((await lire(sid)).miniFrusion, true, nom);
    assert.equal((await poserCartouche(sid)).status, 200, nom);
    assert.ok((await lire(sid)).objets.some((o) => o.uid === 'cart_corridor'), nom);
  }
});

test('personne d’autre : ni un joueur, ni un pseudo voisin, ni un visiteur', async () => {
  for (const nom of ['joueur', 'Sykka2', '_Kobbs', 'Kasparov_', 'Lama', 'Lama12']) {
    const sid = await connecter(nom);
    const d = await lire(sid);
    assert.equal(d.ok, true, nom);
    assert.doesNotMatch(JSON.stringify(d), /frusion|cartouche/i, nom);
    assert.equal((await poserCartouche(sid)).status, 404, nom);
    assert.doesNotMatch(JSON.stringify(await lire(sid)), /cart_/, nom);
  }
  for (const sid of ['', 'invente']) {
    assert.doesNotMatch(JSON.stringify(await lire(sid)), /frusion/i);
    assert.equal((await poserCartouche(sid)).status, 401);
  }
});

test('la page ne monte rien sans la clé du serveur', () => {
  assert.doesNotMatch(JS, /location\.hostname/, 'plus d’exception pour le local');
  assert.match(JS, /if \(d\.miniFrusion === true\) ouvrirEssaiMini\(sid\);/);
  assert.equal(JS.split('ouvrirEssaiMini(').length - 1, 2, 'sa définition et ce seul appel');
  // L'icône et la console ne naissent que là.
  const essai = JS.slice(JS.indexOf('function ouvrirEssaiMini'), JS.indexOf('// Survolée, ou tant que son dossier'));
  assert.match(essai, /if \(!miniPermise\(\)\) return;\s+poserFrusion\(/);
  assert.match(essai, /appendChild\(batirMini\(\)\)/);
  assert.equal(JS.split('batirMini()').length - 1, 2);
  assert.equal(JS.split('poserFrusion(').length - 1, 2);
  assert.match(JS, /cle === 'cartouches' && !miniPermise\(\)\)\) return;/);
});
