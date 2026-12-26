/*
 * LE REBOOT PRÉVU. L'admin pose une heure (onglet Événements) ; jusque-là, qui
 * lance un jeu voit d'abord une fenêtre rouge : il risque de perdre sa
 * progression. L'heure passée, ou le reboot annulé, plus rien.
 */
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');

const RACINE = path.join(__dirname, '..');
const lire = (f) => fs.readFileSync(path.join(RACINE, f), 'utf8');
const SRV = lire('server.js'), LIGHT = lire('public/light.html'), BUREAU = lire('public/bureau-frutiz.js');
const PORT = 4441, BASE = `http://127.0.0.1:${PORT}`, CLE = 'cle-reboot';
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const bloc = (src, debut, indent) => {
  const i = src.indexOf(debut);
  assert.ok(i >= 0, debut);
  return src.slice(i, src.indexOf('\n' + indent + '}', i) + indent.length + 2);
};

let proc;
before(async () => {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: RACINE, stdio: 'ignore',
    env: Object.assign({}, process.env, { PORT: String(PORT), DATABASE_URL: '', ADMIN_KEY: CLE, XMLSOCKET_PORT: '4442', FRUTISCORE_PORT: '4443', REGISTER_MAX: '100' }),
  });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(BASE + '/api/admin/reboot', { headers: { 'x-admin-key': CLE } })).ok) return; } catch {}
    await dormir(250);
  }
  throw new Error('serveur indisponible');
});
after(() => { if (proc) proc.kill('SIGKILL'); });

const poser = (heure, cle = CLE, plus = {}) => fetch(BASE + '/api/admin/reboot', {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'x-admin-key': cle }, body: JSON.stringify(Object.assign({ heure }, plus)),
});
async function joueur(nom) {
  const envoi = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: nom, password: 'secret123' }) };
  await fetch(BASE + '/api/auth/register', envoi);
  const { sid } = await (await fetch(BASE + '/api/auth/login', envoi)).json();
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/`);
  const rb = [];
  const bl = [];                         // les événements du site reçus en direct
  ws.on('message', (d) => { for (const x of d.toString('utf8').split('\0')) { if (x.startsWith('<rb ')) rb.push(x); if (x.startsWith('<bl ')) bl.push(x); } });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  ws.send(`<k l="${nom}" s="${sid}" lc="1" la="fr" />\0`);
  const attendre = async (n) => { for (let i = 0; i < 80 && rb.length < n; i++) await dormir(50); assert.ok(rb.length >= n, `${n} trame(s) <rb>`); return rb[n - 1]; };
  return { attendre, bl, sid, fermer: () => ws.close() };
}
const attr = (x, n) => Number(new RegExp(' ' + n + '="(\\d+)"').exec(x)[1]);

test('l’heure posée arrive aux présents, à qui se connecte ensuite, et s’annule', async () => {
  const a = await joueur('rebun');
  assert.equal(attr(await a.attendre(1), 'd'), 0, 'rien de prévu');
  const dans2h = new Date(Date.now() + 2 * 3600e3).toLocaleTimeString('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
  const d = await (await poser(dans2h)).json();
  assert.ok(d.ok);
  const x = await a.attendre(2);
  assert.equal(attr(x, 'at'), d.at);
  assert.ok(attr(x, 'd') > 7100 && attr(x, 'd') <= 7200, 'les secondes restantes : ' + x);
  const b = await joueur('rebdeux');
  assert.equal(attr(await b.attendre(1), 'at'), d.at, 'qui arrive ensuite le sait');
  assert.equal((await (await poser('')).json()).at, 0);
  assert.equal(attr(await a.attendre(3), 'd'), 0);
  assert.equal((await poser('25:00')).status, 400);
  assert.ok((await poser(dans2h, 'mauvaise')).status >= 401, 'l’admin seule');
  a.fermer(); b.fermer();
});

test('le sujet, facultatif, part dans la trame ; l’annonce va dans Événements SANS push, et s’en va avec le reboot', async () => {
  const a = await joueur('rebsujet');
  await a.attendre(1);
  const dans2h = new Date(Date.now() + 2 * 3600e3).toLocaleTimeString('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
  // Sans sujet ni case : comme avant — ni attribut `s`, ni ligne dans Événements.
  let d = await (await poser(dans2h)).json();
  assert.deepEqual([d.sujet, d.annonce], ['', false]);
  assert.doesNotMatch(await a.attendre(2), / s="/);
  assert.equal(a.bl.length, 0);
  // Le sujet seul : dans la trame (échappé), toujours rien dans Événements.
  d = await (await poser(dans2h, CLE, { sujet: '  nouveau mode "défi" & <b>scores</b>  ' })).json();
  assert.equal(d.sujet, 'nouveau mode "défi" & <b>scores</b>');
  assert.match(await a.attendre(3), / s="nouveau mode &quot;défi&quot; &amp; &lt;b&gt;scores&lt;\/b&gt;" \/>$/);
  assert.equal(a.bl.length, 0);
  // La case : une ligne pour les présents, et pour qui se connecte ensuite.
  d = await (await poser(dans2h, CLE, { sujet: 'Mini-Corridor', annoncer: true })).json();
  assert.equal(d.annonce, true);
  for (let i = 0; i < 80 && !a.bl.length; i++) await dormir(50);
  assert.match(a.bl[0], /^<bl [^>]*type="11">Mise à jour du site prévue le \d\d\/\d\d à \d\d:\d\d : Mini-Corridor<\/bl>$/);
  const liste = async () => (await (await fetch(BASE + '/api/admin/broadcast', { headers: { 'x-admin-key': CLE } })).json());
  assert.match(JSON.stringify(await liste()), /Mise à jour du site prévue/);
  // Reprogrammé : l'annonce d'avant est retirée, la nouvelle la remplace (une seule).
  await poser(dans2h, CLE, { annoncer: true });
  assert.equal(JSON.stringify(await liste()).split('Mise à jour du site prévue').length - 1, 1);
  assert.match(JSON.stringify(await liste()), /à \d\d:\d\d\./, 'sans sujet : la phrase s’arrête à l’heure');
  // Annulé : plus d'annonce, plus de sujet.
  d = await (await poser('')).json();
  assert.deepEqual([d.at, d.sujet, d.annonce], [0, '', false]);
  assert.doesNotMatch(JSON.stringify(await liste()), /Mise à jour du site prévue/);
  a.fermer();
  // Le téléphone ne sonne pas : la diffusion saute la notification poussée.
  assert.match(SRV, /if \(!connectesSeuls && !sansPush\) pousserNotifATous\(/);
  assert.match(SRV, /diffuserEvenementSite\(\{ message, type: 11, sansPush: true \}\)/);
  // L'admin : le champ, la case, et ce qu'elle envoie.
  const ADMIN = fs.readFileSync(path.join(RACINE, 'public/admin.html'), 'utf8');
  assert.match(ADMIN, /id="reboot-sujet" maxlength="120"/);
  assert.match(ADMIN, /id="reboot-annoncer">\s*<b>Annoncer dans Événements<\/b>, sans notification push sur le téléphone/);
  assert.match(ADMIN, /JSON\.stringify\(\{ heure, sujet: oui \? \$\('#reboot-sujet'\)\.value : '', annoncer: oui && \$\('#reboot-annoncer'\)\.checked \}\)/);
});

test('le sujet s’ajoute à la fenêtre rouge, échappé', () => {
  assert.match(LIGHT, /rebootSujet = rebootAt \? xmlUnescape\(String\(attr\(xml, "s"\) \|\| ""\)\) : "";/);
  assert.match(LIGHT, /rebootSujet \? '<span class="rb-sujet">' \+ T\("light\.rebootSujet", "Mise à jour : \{sujet\}", \{ sujet: "<b>" \+ xmlEscape\(rebootSujet\) \+ "<\/b>" \}\)/);
});

test('l’heure est celle de Paris, demain si elle est passée, même une nuit de changement d’heure', () => {
  const f = new Function(bloc(SRV, 'function heureParis(', '') + bloc(SRV, 'function rebootProchain(', '') + 'return rebootProchain;')();
  const de = (iso) => Date.parse(iso);
  assert.equal(f('22:30', de('2026-12-22T20:00:10Z')), de('2026-12-22T21:30:00Z'));
  assert.equal(f('09:00', de('2026-12-22T20:00:10Z')), de('2026-12-23T08:00:00Z'), 'demain');
  assert.equal(f('09:00', de('2027-03-27T20:00:00Z')), de('2027-03-28T07:00:00Z'), 'passage à l’été');
  assert.equal(f('09:00', de('2026-10-24T20:00:00Z')), de('2026-10-25T08:00:00Z'), 'passage à l’hiver');
  assert.equal(f('24:00'), 0);
});

// `avertirReboot`, la vraie, avec un faux bureau.
function essai({ dans = 3600, charge = false, stock = {} } = {}) {
  // (un faux `localStorage`, et la page : pour la case « ne plus afficher »)
  const ecoutes = [];
  globalThis.localStorage = { getItem: (k) => (k in stock ? stock[k] : null), setItem: (k, v) => { stock[k] = String(v); } };
  globalThis.document = { addEventListener: (t, f) => { if (t === 'change') ecoutes.push(f); } };
  essai.cocher = (oui) => ecoutes.forEach((f) => f({ target: { checked: oui, classList: { contains: (c) => c === 'rb-muet-case' } } }));
  const src = LIGHT.slice(LIGHT.indexOf('  var rebootAt = 0'), LIGHT.indexOf('  window.avertirReboot = avertirReboot;'));
  const fenetres = [];
  const window = { BureauFrutiz: { actif: () => true, questionRouge: (...a) => fenetres.push(a) } };
  const T = Object.assign((k, fr, p) => fr.replace(/\{(\w+)\}/g, (x, n) => p[n]), { date: () => '22:30' });
  const api = new Function('window', 'BureauFrutiz', 'T', '$', 'CADRES_JEU', 'xmlEscape', 'el',
    src + `rebootAt = Date.now() + ${dans * 1000}; rebootFin = rebootAt; return { avertir: avertirReboot };`)(
    window, window.BureauFrutiz, T, () => ({ getAttribute: () => (charge ? '/snake3/' : null) }), { snake3: '#f' }, String, null);
  return { avertir: api.avertir, fenetres, stock, cocher: essai.cocher };
}

test('« ne plus afficher » : cochée, l’avertissement de CE reboot ne revient plus — un autre reboot prévient', () => {
  const stock = {};
  const { avertir, fenetres, cocher } = essai({ stock });
  const dits = [];
  const lancer = () => { if (avertir('snake3', lancer, () => dits.push('non'))) return; dits.push('lancé'); };
  lancer();
  assert.match(fenetres[0][1], /<label class="rb-muet"><input type="checkbox" class="rb-muet-case"> Ne plus afficher <span class="rb-muet-note">\(un rappel s'affichera quand même 15 minutes avant le reboot\)<\/span><\/label>/);
  // Sans la cocher : il redemande.
  fenetres[0][4]();
  lancer();
  assert.equal(fenetres.length, 2);
  // Cochée, puis « Jouer » : le jeu part, et les lancements suivants ne demandent plus rien.
  cocher(true);
  fenetres[1][4]();
  lancer();
  assert.deepEqual(dits, ['lancé', 'lancé', 'lancé']);
  assert.equal(fenetres.length, 2, 'plus de fenêtre');
  assert.equal(Object.keys(stock).join(), 'fp_reboot_muet', 'gardé pour les rechargements');
  // Cochée puis décochée : rien n'est retenu. Cochée puis « Annuler » : retenu aussi.
  const b = essai();
  b.avertir('snake3', () => {}, () => {});
  b.cocher(true); b.cocher(false);
  b.fenetres[0][5]();
  assert.equal(b.avertir('snake3', () => {}, () => {}), true, 'redemande');
  b.cocher(true);
  b.fenetres[1][5]();
  assert.equal(b.avertir('snake3', () => {}, () => {}), false);
  // LE RAPPEL FORCÉ : à 15 minutes ou moins, la fenêtre revient à chaque lancement, case cochée
  // ou pas — sans la case, et elle le dit. À 16 minutes, la case cochée fait encore taire.
  const muet = (dans) => {
    const e = essai({ dans });
    e.avertir('snake3', () => {}, () => {});
    e.cocher(true);
    e.fenetres[0][4]();
    return e;
  };
  assert.equal(muet(960).avertir('snake3', () => {}, () => {}), false, 'à 16 minutes : elle se tait');
  const proche = muet(840);
  assert.match(proche.fenetres[0][1], /Rappel : le reboot a lieu dans moins de 15 minutes\./);
  assert.doesNotMatch(proche.fenetres[0][1], /rb-muet-case/, 'la case n’y est plus proposée');
  assert.equal(proche.avertir('snake3', () => {}, () => {}), true, 'à 14 minutes : elle revient, cochée ou pas');
  assert.equal(proche.fenetres.length, 2);
  assert.match(LIGHT, /var REBOOT_RAPPEL_MS = 15 \* 60 \* 1000;/);
  assert.match(LIGHT, /if \(rebootRappel\(\)\) return false;\s+try \{ return Number\(localStorage\.getItem\(REBOOT_MUET\)\) === rebootAt;/, 'le rappel passe avant la case');
  // Un AUTRE reboot (une autre heure) : la case d'avant ne vaut pas pour lui.
  const c = essai({ dans: 7200, stock: { fp_reboot_muet: String(Date.now() + 3600000) } });
  assert.equal(c.avertir('snake3', () => {}, () => {}), true);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'public/i18n/en/light.js'), 'utf8'), /'light\.rebootMuet': /);
});

test('lancer un jeu ouvre la fenêtre rouge ; « Jouer » le lance, « Annuler » non', () => {
  const { avertir, fenetres } = essai();
  const dits = [];
  const lancer = () => { if (avertir('snake3', lancer, () => dits.push('non'))) return; dits.push('lancé'); };
  lancer();
  assert.deepEqual(dits, []);
  assert.match(fenetres[0][1], /22:30[\s\S]*perdre ta progression/);
  fenetres[0][5]();
  assert.deepEqual(dits, ['non']);
  lancer();
  fenetres[1][4]();
  assert.deepEqual(dits, ['non', 'lancé']);
  lancer();
  assert.equal(fenetres.length, 3, 'le lancement suivant redemande');
});

test('rien après l’heure, ni pour un jeu déjà ouvert, ni hors des jeux', () => {
  assert.equal(essai({ dans: -1 }).avertir('snake3', () => {}), false);
  assert.equal(essai({ charge: true }).avertir('snake3', () => {}), false);
  assert.equal(essai().avertir('forum', () => {}), false);
});

test('tous les lancements passent par là : activateTab, la Frusion, une notification', () => {
  assert.match(LIGHT, /function activateTab\(tab\) \{\s*if \(avertirReboot\(tab, /);
  assert.match(bloc(LIGHT, 'function routerOuverture(', '  '), /if \(avertirReboot\(ouvre, /);
  assert.match(bloc(BUREAU, 'frusion.lancer = function (info) {', '  '), /window\.avertirReboot\(tab, [\s\S]*rendreRefuse\(info\)/);
});
