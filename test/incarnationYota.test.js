'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

/*
 * YOTA — une incarnation d'époque qui ne se vend pas : hors des rayons, refusée
 * à l'achat, et déposée d'office chez les seuls comptes d'INCARNATIONS_RESERVEES.
 */
const ROOT = path.join(__dirname, '..');
const PORT = 3697;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-de-test-yota';
const RUN = Date.now().toString(36).slice(-5);
const hdr = { 'Content-Type': 'application/json', 'x-admin-key': CLE };
const YOTA = 620011;
const ETAT = '0b0000010000000000000000';

let proc = null;
before(async () => {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      ADMIN_KEY: CLE, XMLSOCKET_PORT: '5996', FRUTISCORE_PORT: '5997',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout.on('data', () => {});
  proc.stderr.on('data', () => {});
  for (let i = 0; i < 160; i++) {
    try { if ((await fetch(BASE + '/light')).ok) return; } catch { /* pas prêt */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('le serveur de test n’a pas démarré');
});
after(() => { if (proc) proc.kill('SIGKILL'); });

async function joueur(nom) {
  const corps = JSON.stringify({ username: nom, password: 'secret123' });
  await fetch(BASE + '/api/auth/register', { method: 'POST', headers: hdr, body: corps });
  const r = await (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: hdr, body: corps })).json();
  assert.ok(r.sid, 'session ouverte pour ' + nom);
  return r.sid;
}

test('Yota n’est dans aucun rayon, et ne s’achète pas même par son numéro', async () => {
  const sid = await joueur('yot' + RUN);
  const s = await (await fetch(BASE + '/api/light/shop?sid=' + sid)).json();
  const tous = (s.categories || []).flatMap((c) => c.items || []);
  assert.ok(!tous.some((x) => x.id === YOTA), 'pas en rayon');
  assert.ok(tous.some((x) => x.id === 620014), 'Egerie, elle, y est toujours');
  const r = await (await fetch(BASE + '/api/light/shop/buy', {
    method: 'POST', headers: hdr, body: JSON.stringify({ sid, id: YOTA }),
  })).json();
  assert.strictEqual(r.ok, false, 'achat refusé : ' + JSON.stringify(r));
  const inv = await (await fetch(BASE + '/api/light/inventaire?sid=' + sid)).json();
  assert.ok(!(inv.incarnations || []).some((i) => i.etat === ETAT), 'rien dans l’inventaire');
});

test('l’article, la réserve et le dépôt au démarrage sont en place', () => {
  const serveur = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(serveur, /id: INCARNATION_EPOQUE_ID_BASE \+ 11,\s*name: 'Yota',[\s\S]{0,80}recompense: true,\s*incarnation: '0b0000010000000000000000'/);
  assert.match(serveur, /\[INCARNATION_EPOQUE_ID_BASE \+ 11\]: \['kobbs'\]/);
  assert.match(serveur, /await deposerIncarnationsReservees\(row, existing\);/);
  assert.match(serveur, /function accessoireRevendable\(user, pack\) \{[\s\S]{0,500}if \(INCARNATIONS_RESERVEES\[pack\.id\]\) return null;/,
    'une incarnation réservée ne se revend pas');
  const vignette = fs.readFileSync(path.join(ROOT, 'public/js/bouille-vignette.js'), 'utf8');
  assert.match(vignette, /var FAMILLES = \[[^\]]*\b11\b/, 'le lecteur sait dessiner la famille 11');
  assert.ok(fs.existsSync(path.join(ROOT, 'public/fbouille/famille11.swf')));
});
