'use strict';
/*
 * /question : l'animateur pose sa question depuis une fenêtre, le serveur
 * repère la première bonne réponse et le dit à lui seul, puis il attribue les
 * points. Un vrai serveur, sans base (ESSAI_LOCAL donne le badge animateur).
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const Q = require('../questionAnim.js');

const ROOT = path.join(__dirname, '..');
const PORT = 3497, BASE = `http://127.0.0.1:${PORT}`, CLE = 'cle-question';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('la bonne réponse : ni majuscules, ni accents, ni ponctuation, mais des mots entiers', () => {
  for (const l of ['Pérou', 'PEROU', 'le pérou !', 'c\'est "perou"?']) assert.ok(Q.estBonne('Pérou', l), l);
  for (const l of ['perouse', 'pe rou', '', 'Chili']) assert.ok(!Q.estBonne('Pérou', l), l);
  assert.ok(Q.estBonne('Jean-Jacques Rousseau', 'jean jacques rousseau'));
  assert.ok(Q.estBonne('Москва', 'москва'));
});

test('ce que la fenêtre envoie est vérifié', () => {
  assert.deepEqual(Q.lire({ id: 'a1', q: ' Qui ? ', r: 'Moi', pts: 3 }, 100), { id: 'a1', num: null, question: 'Qui ?', reponses: [{ texte: 'Moi', points: 3 }] });
  assert.deepEqual(Q.lire({ q: 'x', r: 'a', r2: ' b ', pts: 1, pts2: 5 }, 100).reponses, [{ texte: 'a', points: 1 }, { texte: 'b', points: 5 }]);
  assert.equal(Q.lire({ q: 'x', r: 'a', r2: 'b', pts: 1, pts2: 0 }, 100).erreur, 'points');
  assert.equal(Q.lire({ q: 'x', r: 'a', r2: ' ', pts: 1 }, 100).erreur, 'reponse2');
  assert.equal(Q.lire({ num: '12', q: 'x', r: 'x', pts: 1 }, 100).num, 12);
  for (const num of ['', 0, -3, 1.5, 1000, 'abc']) assert.equal(Q.lire({ num, q: 'x', r: 'x', pts: 1 }, 100).num, null);
  assert.equal(Q.lire({ q: ' ', r: 'x', pts: 1 }, 100).erreur, 'question');
  assert.equal(Q.lire({ q: 'x', r: '!!', pts: 1 }, 100).erreur, 'reponse');
  for (const pts of [0, -1, 1.5, 101, 'abc', null]) assert.equal(Q.lire({ q: 'x', r: 'x', pts }, 100).erreur, 'points');
});

const gagne = (n) => (d) => !!(d.reponses && d.reponses[n] && d.reponses[n].gagnant);

let proc = null, journal = '';
before(async () => {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(PORT), DATABASE_URL: '', ESSAI_LOCAL: '1', ADMIN_KEY: CLE,
      REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000', XMLSOCKET_PORT: '4972', FRUTISCORE_PORT: '4973' },
  });
  for (const f of [proc.stdout, proc.stderr]) f.on('data', (d) => { journal += d; });
  for (let i = 0; i < 160; i++) {
    try { if ((await fetch(BASE + '/do/prefdef')).ok) return; } catch { /* pas prêt */ }
    await wait(250);
  }
  throw new Error('serveur indisponible : ' + journal.slice(-600));
});
after(() => { if (proc) proc.kill('SIGKILL'); });

async function client(pseudo, { la = 'fr', salon = 'pomme', anim = false, role = '' } = {}) {
  const corps = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: pseudo, password: 'secret123' }) };
  await fetch(BASE + '/api/auth/register', corps);
  const { sid } = await (await fetch(BASE + '/api/auth/login', corps)).json();
  if (anim) assert.ok((await fetch(`${BASE}/api/admin/essai-animateur/${pseudo}`, { method: 'POST', headers: { 'x-admin-key': CLE } })).ok);
  if (role) assert.ok((await fetch(`${BASE}/api/admin/essai-animateur/${pseudo}`, { method: 'POST', headers: { 'x-admin-key': CLE, 'Content-Type': 'application/json' }, body: JSON.stringify({ role }) })).ok);
  const ws = new (require('ws'))(`ws://127.0.0.1:${PORT}/`);
  const trames = [];
  let tampon = '';
  ws.on('message', (d) => {
    const bouts = (tampon + d.toString('utf8')).split('\0');
    tampon = bouts.pop();
    trames.push(...bouts.map((b) => b.trim()).filter(Boolean));
  });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  ws.send(`<k l="${pseudo}" s="${sid}" lc="1" la="${la}" />\0`);
  const c = {
    trames, fermer: () => ws.close(),
    dire: (t) => ws.send(`<t g="${salon}" t="m" p="">${t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')}</t>\0`),
    attendre: async (pred, quoi) => {
      for (let i = 0; i < 100; i++) { const t = trames.find(pred); if (t) return t; await wait(50); }
      throw new Error(`${pseudo} : ${quoi} — jamais reçu. ${trames.join(' ').slice(-900)}`);
    },
    // Les messages de la fenêtre.
    qa: () => trames.filter((x) => / t="qa"/.test(x)).map((x) => JSON.parse(x.replace(/^[\s\S]*?CDATA\[/, '').replace(/\]\]>[\s\S]*$/, ''))),
    attendreQa: async (pred, quoi) => {
      for (let i = 0; i < 100; i++) { const d = c.qa().find(pred); if (d) return d; await wait(50); }
      throw new Error(`${pseudo} : ${quoi} — ${JSON.stringify(c.qa())}`);
    },
  };
  await c.attendre((t) => t.startsWith('<k'), 'identification');
  ws.send(`<o g="${salon}" />\0`);
  await c.attendre((x) => x.startsWith('<p') && x.includes(`g="${salon}"`), 'liste du salon');
  return c;
}

test('la question, les réponses, le premier gagnant, les points', async () => {
  // L'animateur tape sa commande depuis un AUTRE salon : elle vise Pomme.
  const anim = await client('animqa', { salon: 'kiwi', anim: true });
  const un = await client('joueurun'), deux = await client('joueurdeux', { la: 'en' });
  const kiwi = await client('voisinkiwi', { salon: 'kiwi' });
  try {
    anim.dire('/question');
    assert.equal((await anim.attendreQa((d) => d.genre === 'ouvrir', 'ouverture')).max, 100);

    anim.dire('/question ' + JSON.stringify({ a: 'poser', id: 'q0', q: 'Vide ?', r: '', pts: 1 }));
    assert.match((await anim.attendreQa((d) => d.genre === 'refus', 'refus')).raison, /réponse/);

    un.dire('Pérou');                                  // avant la question : ne compte pas
    await un.attendre((x) => x.includes('>Pérou<'), 'sa propre ligne');
    anim.dire('/question ' + JSON.stringify({ a: 'poser', id: 'q1', q: 'Lima & <Cuzco> ?', r: 'Pérou', pts: 3 }));
    const vue = await un.attendre((x) => x.includes('Cuzco'), 'la question');
    assert.match(vue, / u="animqa" t="c"/i);
    // Sans numéro, telle quelle : ni « Question », ni les points.
    assert.ok(vue.includes('CDATA[Lima &amp; &lt;Cuzco&gt; ?]]'));
    assert.equal((await anim.attendreQa((d) => d.genre === 'etat', 'accusé')).reponses[0].gagnant, null);

    un.dire('le chili ?'); await wait(150);
    deux.dire("it's PEROU!"); await wait(150);
    un.dire('pérou');
    const g = (await anim.attendreQa(gagne(0), 'le gagnant')).reponses[0];
    assert.equal(g.gagnant.toLowerCase(), 'joueurdeux');
    assert.equal(g.total, null);
    await wait(300);
    assert.equal(anim.qa().filter(gagne(0)).length, 1, 'le suivant ne remplace pas le premier');

    const points = '/question ' + JSON.stringify({ a: 'points', id: 'q1' });
    anim.dire(points); anim.dire(points);              // double clic
    await un.attendre((x) => /\+3 points pour joueurdeux \(total : 3\)/i.test(x), 'les points au salon');
    assert.equal((await anim.attendreQa((d) => gagne(0)(d) && d.reponses[0].total !== null, 'fait')).reponses[0].total, 3);
    await wait(300);
    assert.equal(un.trames.filter((x) => x.includes('+3 points')).length, 1, 'une seule attribution');

    // « Autre question » : l'ancienne ne compte plus.
    anim.trames.length = 0;
    anim.dire('/question ' + JSON.stringify({ a: 'poser', id: 'q2', num: '2', q: 'Autre ?', r: 'kiwi', pts: 1 }));
    await un.attendre((x) => x.includes('CDATA[2/ Autre ?]]'), 'la deuxième');
    anim.dire('/question ' + JSON.stringify({ a: 'stop', id: 'q2' })); await wait(150);
    un.dire('kiwi'); await wait(300);
    assert.ok(!anim.qa().some(gagne(0)));
    anim.dire('/question ' + JSON.stringify({ a: 'etat', id: 'q2' }));
    await anim.attendreQa((d) => d.genre === 'perdue', 'perdue');

    // La réponse n'a fuité nulle part, et l'autre salon n'a rien vu.
    for (const c of [un, deux, kiwi]) assert.ok(!c.trames.some((x) => / t="qa"/.test(x) || x.includes('"r"')));
    assert.ok(!kiwi.trames.some((x) => x.includes('Cuzco')));
  } finally { for (const c of [anim, un, deux, kiwi]) c.fermer(); }
});

test('à l’essai sur ce poste (ESSAI_LOCAL), l’animateur peut se répondre ; pas sur le vrai site', async () => {
  const c = await client('animseul', { anim: true });
  try {
    c.dire('/question ' + JSON.stringify({ a: 'poser', id: 's1', q: 'Fruit ?', r: 'kiwi', pts: 1 }));
    await c.attendreQa((d) => d.genre === 'etat', 'accusé');
    c.dire('Kiwi');
    assert.equal((await c.attendreQa(gagne(0), 'gagnant')).reponses[0].gagnant.toLowerCase(), 'animseul');
  } finally { c.fermer(); }
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(srv, /if \(auteur === joueur && process\.env\.ESSAI_LOCAL !== '1'\) continue;/);
});

test('deux réponses : deux gagnants, chacun ses points', async () => {
  const anim = await client('animdeux', { anim: true }), a = await client('trouveun'), b = await client('trouvedeux');
  try {
    anim.dire('/question ' + JSON.stringify({ a: 'poser', id: 'd1', q: 'Agrumes ?', r: 'orange', pts: 2, r2: 'citron', pts2: 5 }));
    await a.attendre((x) => x.includes('Agrumes'), 'la question');
    a.dire('un citron !');
    const un = await anim.attendreQa(gagne(1), 'la deuxième réponse');
    assert.equal(un.reponses[0].gagnant, null);
    b.dire('citron'); await wait(150);
    b.dire('orange');
    const d = await anim.attendreQa(gagne(0), 'la première réponse');
    assert.deepEqual(d.reponses.map((r) => r.gagnant.toLowerCase()), ['trouvedeux', 'trouveun']);
    const points = (n) => anim.dire('/question ' + JSON.stringify({ a: 'points', id: 'd1', n }));
    points(1); points(1);
    await b.attendre((x) => /\+5 points pour trouveun/i.test(x), 'cinq points');
    points(0);
    await b.attendre((x) => /\+2 points pour trouvedeux/i.test(x), 'deux points');
    await wait(200);
    assert.equal(b.trames.filter((x) => x.includes('+5 points')).length, 1);
    assert.ok(!b.trames.some((x) => / t="qa"/.test(x)));
  } finally { for (const c of [anim, a, b]) c.fermer(); }
});

test('le rôle Animateur de l’admin ouvre la fenêtre', async () => {
  const c = await client('roleanim', { role: 'scores,animateur' });
  try { c.dire('/question'); await c.attendreQa((d) => d.genre === 'ouvrir', 'ouverture'); } finally { c.fermer(); }
});

for (const [qui, pseudo, role] of [['un joueur ordinaire', 'curieux', ''], ['un modérateur', 'modoseul', 'moderateur'], ['un autre rôle d’admin', 'scoreseul', 'scores']])
test(qui + ' lit « Commande inconnue »', async () => {
  const c = await client(pseudo, { role });
  try {
    c.dire('/aide');
    assert.ok(!(await c.attendre((x) => x.includes('/stats'), 'aide')).includes('/question'));
    c.dire('/question');
    c.dire('/question ' + JSON.stringify({ a: 'poser', id: 'z', q: 'x', r: 'y', pts: 1 }));
    await c.attendre((x) => x.includes('Commande inconnue'), 'refus');
    assert.equal(c.qa().length, 0);
  } finally { c.fermer(); }
});

test('la fenêtre : chaque texte a son anglais', () => {
  const light = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'public/i18n/en/light.js'), 'utf8');
  const cles = new Set(light.match(/light\.qa\.[a-zA-Z]+/g));
  assert.ok(cles.size >= 12);
  for (const k of cles) assert.ok(en.includes(`'${k}'`), k);
});
