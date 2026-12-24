'use strict';
/*
 * LA VITRINE DES JEUX (public/js/vitrine.js, public/js/invite.js) : ce que voit
 * un visiteur sans compte, venu d'une publicité.
 *
 *   1. la route des records : triée, sans les exclus, sans rien de privé ;
 *   2. Swapou reconnaît un visiteur sans compte, avec ou sans `?invite=1` ;
 *   3. la vitrine se place sans gêner le jeu — à côté, en bandeau, ou pas du
 *      tout — et un clic sur la scène déplacée vise toujours juste ;
 *   4. le panneau de fin dit la place, et ne décourage pas.
 *
 * Tous les joueurs sont inventés.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 5771;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-de-test-vitrine';
const RUN = Date.now().toString(36).slice(-5);

function chromium() {
  for (const m of ['playwright', '/opt/node22/lib/node_modules/playwright']) {
    try { return require(m).chromium; } catch { /* suivant */ }
  }
  return null;
}
let proc = null;
let navigateur = null;
before(async () => {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, { PORT: String(PORT), DATABASE_URL: '', ADMIN_KEY: CLE,
      REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000', XMLSOCKET_PORT: '5772', FRUTISCORE_PORT: '5773' }),
    stdio: 'ignore',
  });
  for (let i = 0; i < 200; i++) {
    try { if ((await fetch(BASE + '/')).ok) break; } catch { /* pas encore */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  const pw = chromium();
  if (pw) { try { navigateur = await pw.launch(); } catch { navigateur = null; } }
});
after(async () => {
  if (navigateur) await navigateur.close();
  if (proc) proc.kill('SIGKILL');
  // data/scores.json survit d'une exécution à l'autre : on n'y laisse rien.
  try {
    const p = path.join(ROOT, 'data/scores.json');
    const d = JSON.parse(fs.readFileSync(p, 'utf8'));
    for (const u of Object.keys(d.users || {})) if (u.startsWith('vitr')) delete d.users[u];
    fs.writeFileSync(p, JSON.stringify(d));
  } catch { /* rien à nettoyer */ }
});

// EN PREMIER : la route garde son calcul une minute, et les pages des tests
// suivants la demandent.
test('la route des records : triée, sans les exclus, sans rien de privé', async () => {
  const hdr = { 'content-type': 'application/json', 'x-admin-key': CLE };
  const poser = async (nom, score) => {
    await fetch(BASE + '/api/auth/register', { method: 'POST', headers: hdr, body: JSON.stringify({ username: nom, password: 'secret123' }) });
    const r = await fetch(`${BASE}/api/admin/scores/${nom}/swapou2_classic`, { method: 'PATCH', headers: hdr, body: JSON.stringify({ score }) });
    assert.ok(r.ok, 'score posé pour ' + nom);
  };
  // Hors d'atteinte, exprès : d'autres suites laissent des scores.
  const noms = Array.from({ length: 13 }, (_, i) => 'vitr' + RUN + i);
  for (let i = 0; i < noms.length; i++) await poser(noms[i], 90000000 + i * 1000);
  const ex = await fetch(`${BASE}/api/admin/triche/joueur/${noms[12]}/exclusion`, { method: 'POST', headers: hdr, body: JSON.stringify({ exclu: true, motif: 'test' }) });
  assert.ok(ex.ok, 'le meilleur est exclu des classements');

  const r = await fetch(BASE + '/api/vitrine/records?jeu=swapou2');
  assert.match(r.headers.get('cache-control'), /public, max-age=60/);
  const j = await r.json();
  assert.equal(j.top.length, 10);
  assert.deepEqual(j.top.map((l) => l.pseudo), noms.slice(2, 12).reverse(), 'du meilleur au moins bon, sans l’exclu');
  for (const l of j.top) {
    assert.deepEqual(Object.keys(l).sort(), ['bouille', 'pseudo', 'score'], 'rien d’autre que ce qui s’affiche');
    assert.ok(l.bouille.length >= 2, 'une bouille à dessiner');
  }
  assert.ok(j.scores.length >= 12);
  assert.ok(j.scores.every((s, i) => typeof s === 'number' && (!i || s <= j.scores[i - 1])), 'les scores, triés, sans les noms');
  for (const inconnu of ['', 'snake', '__proto__', 'constructor']) {
    assert.equal((await fetch(BASE + '/api/vitrine/records?jeu=' + inconnu)).status, 404, 'jeu inconnu : ' + inconnu);
  }
});
const JEU_PRET = () => window.SW && SW.Manager && SW.Manager.client && SW.Manager.client.connected;

test('Swapou : sans compte on est invité, même sans ?invite=1 ; un membre ne l’est jamais', async (t) => {
  if (!navigateur) return t.skip('Chromium absent');
  const etat = async (chemin, session) => {
    const ctx = await navigateur.newContext({ locale: 'fr-FR' });
    if (session) await ctx.addInitScript((s) => localStorage.setItem('fp_light_session', JSON.stringify({ sid: s })), session);
    const page = await ctx.newPage();
    await page.goto(BASE + chemin);
    await page.waitForFunction(JEU_PRET);
    const r = await page.evaluate(() => ({ invite: SW.invite(), persos: SW.Data.chars.filter(Boolean).length }));
    await ctx.close();
    return r;
  };
  const [pub, sansBarre, explicite, membre, light, nue] = await Promise.all([
    etat('/swapou/?fbclid=abc&utm_source=facebook'), etat('/swapou?fbclid=abc'), etat('/swapou/?invite=1'),
    etat('/swapou/?sid=abc'), etat('/swapou/', 'abc'), etat('/swapou/?invite=0')]);
  for (const r of [pub, sansBarre, explicite]) assert.deepEqual(r, { invite: true, persos: 9 });
  assert.equal(membre.invite, false, 'un sid dans l’adresse');
  assert.equal(light.invite, false, 'une session du light dans ce navigateur');
  assert.equal(nue.invite, false, '?invite=0');
});

// ── La page, avec des records inventés ──
const FAUX = {
  ok: true, jeu: 'swapou2',
  top: ['Mirabelle', 'Kiwilou', '<b>Papaye</b>', 'Clementin', 'Figuette', 'Grenadine', 'Litchi42', 'MangueMan', 'Groseille', 'Pastequator']
    .map((pseudo, i) => ({ pseudo, bouille: '000000010000000000000000', score: 50000 - i * 3000 })),
};
FAUX.scores = FAUX.top.map((l) => l.score).concat(Array.from({ length: 40 }, (_, i) => 20000 - i * 400));   // 50 joueurs, le dixième à 23 000

async function ouvrir(o) {
  const ctx = await navigateur.newContext(Object.assign({ locale: 'fr-FR' }, o.ecran));
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.route('**/api/vitrine/records*', (route) => (o.records === null
    ? route.fulfill({ status: 500, body: '{}' })
    : route.fulfill({ json: o.records || FAUX })));
  await page.goto(BASE + (o.chemin || '/swapou/?fbclid=abc'));
  await page.waitForFunction(JEU_PRET);
  if (!o.sansVitrine) await page.waitForSelector('#fp-vitrine li', { state: 'attached' });
  return { ctx, page, erreurs };
}
const jouer = (page, score) => page.evaluate((s) => {
  SW.Data.gameMode = SW.Data.CHALLENGE; SW.Data.essai = false; SW.Data.players = [0, -1];
  SW.Manager.mode = new SW.Challenge();
  SW.Manager.mode.player.score = s;
}, score);
const finir = async (page, score, mode) => {
  await page.evaluate(([s, m]) => { SW.Data.gameMode = SW.Data[m]; SW.Manager.gameOver(s); }, [score, mode || 'CHALLENGE']);
  await page.waitForFunction(() => { SW.Manager.mode.onClickDown(); return document.getElementById('fp-invite'); }, null, { polling: 100 });
};
const rects = (page) => page.evaluate(() => {
  const r = (e) => { if (!e || getComputedStyle(e).display === 'none') return null; const b = e.getBoundingClientRect(); return { g: b.left, h: b.top, d: b.right, b: b.bottom }; };
  return { jeu: r(document.getElementById('stage')), vitrine: r(document.getElementById('fp-vitrine')), L: innerWidth, H: innerHeight };
});
const TELEPHONE = { isMobile: true, hasTouch: true };
const seChevauchent = (a, b) => a.g < b.d - 1 && b.g < a.d - 1 && a.h < b.b - 1 && b.h < a.b - 1;

test('à côté du jeu : le top 10 tient dans la page, sans recouvrir la scène ni fausser la souris', async (t) => {
  if (!navigateur) return t.skip('Chromium absent');
  await Promise.all([
    ['bureau', { viewport: { width: 1440, height: 780 } }], ['très large', { viewport: { width: 2560, height: 1080 } }],
    ['fenêtre de l’accueil', { viewport: { width: 1194, height: 774 } }], ['tablette', { viewport: { width: 1024, height: 768 } }],
    ['téléphone couché', { ...TELEPHONE, viewport: { width: 844, height: 390 } }],
    ['petit téléphone couché', { ...TELEPHONE, viewport: { width: 667, height: 331 } }],
  ].map(async ([nom, ecran]) => {
    const { ctx, page, erreurs } = await ouvrir({ ecran });
    for (const enJeu of [false, true]) {
      if (enJeu) { await jouer(page, 9000); await page.waitForSelector('#fp-vitrine.partie'); }
      const r = await rects(page);
      assert.ok(r.vitrine && !seChevauchent(r.jeu, r.vitrine), nom + ' : la vitrine est à côté du jeu ' + JSON.stringify(r));
      for (const x of [r.jeu, r.vitrine]) assert.ok(x.g >= -1 && x.h >= -1 && x.d <= r.L + 1 && x.b <= r.H + 1, nom + ' : tout est dans la page ' + JSON.stringify(r));
      assert.ok(await page.evaluate(() => { const v = document.getElementById('fp-vitrine'); return v.scrollHeight <= v.clientHeight + 1 && v.scrollWidth <= v.clientWidth + 1; }), nom + ' : rien ne dépasse');
      assert.ok(await page.locator('#fp-vitrine ol:first-of-type li').count() >= 5, nom + ' : au moins cinq records');
      assert.deepEqual(await page.$$eval('#fp-vitrine .nom', (l) => l.filter((x) => x.scrollWidth > x.clientWidth).map((x) => x.textContent)), [], nom + ' : aucun pseudo coupé');
    }
    // Trente-huit joueurs ont 9 200 points ou plus : avec 9 000, on est 39e.
    assert.match(await page.locator('#fp-vitrine .toi').innerText(), /39e\s*Toi\s*9.000/, nom);
    // Une souris au milieu de la scène déplacée vise le milieu du jeu.
    const vise = await page.evaluate(() => {
      const b = document.getElementById('stage').getBoundingClientRect(); let p = null; const avant = SW.handleMouseMove;
      SW.handleMouseMove = (x, y) => { p = [x, y]; };
      document.getElementById('stage').dispatchEvent(new MouseEvent('mousemove', { clientX: b.left + b.width / 4, clientY: b.top + b.height / 4 }));
      SW.handleMouseMove = avant; return p;
    });
    assert.ok(Math.abs(vise[0] - 175) < 2 && Math.abs(vise[1] - 120) < 2, nom + ' : visée ' + vise);
    assert.equal(await page.locator('#fp-vitrine .nom b').count(), 0, 'un pseudo n’est jamais lu comme du HTML');
    assert.deepEqual(erreurs, [], nom);
    await ctx.close();
  }));
});

test('téléphone debout : un bandeau, le top 10 au toucher, et toute la place au jeu pendant la partie', async (t) => {
  if (!navigateur) return t.skip('Chromium absent');
  const { ctx, page, erreurs } = await ouvrir({ ecran: { ...TELEPHONE, viewport: { width: 390, height: 700 } } });
  let r = await rects(page);
  assert.ok(r.vitrine && !seChevauchent(r.jeu, r.vitrine), JSON.stringify(r));
  assert.equal(await page.locator('#fp-vitrine li').count(), 3);
  await page.locator('#fp-vitrine button').tap();
  await page.waitForSelector('#fp-vitrine-feuille');
  assert.equal(await page.locator('#fp-vitrine-feuille li').count(), 10);
  await page.locator('#fp-vitrine-feuille .non').tap();
  await page.waitForSelector('#fp-vitrine-feuille', { state: 'detached' });
  assert.equal(await page.evaluate(() => SW.Manager.mode instanceof SW.Menu), true, 'le toucher n’a pas atteint le jeu');
  await jouer(page, 100);
  await page.waitForSelector('#fp-vitrine', { state: 'hidden' });
  r = await rects(page);
  assert.ok(r.jeu.d - r.jeu.g > 388, 'le jeu reprend toute la largeur');
  // « M'inscrire » mène à l'inscription.
  await finir(page, 26000);
  assert.match(await page.locator('#fp-invite .fpi-place').innerText(), /entrerais dans le top 10/);
  await page.locator('#fp-invite .fpi-oui').tap();
  await page.waitForURL(/\/\?inscription=1/);
  assert.deepEqual(erreurs, []);
  await ctx.close();
});

test('le panneau de fin dit la place : dans le top, tout près, loin, dernier, ou rien en Classique', async (t) => {
  if (!navigateur) return t.skip('Chromium absent');
  const fin = async (score, mode, o) => {
    const { ctx, page } = await ouvrir(Object.assign({ ecran: { viewport: { width: 1280, height: 720 } } }, o));
    await jouer(page, score);
    await finir(page, score, mode);
    const txt = await page.locator('#fp-invite').innerText();
    await ctx.close();
    return txt.replace(/[\u202f\u00a0]/g, ' ').replace(/\s+/g, ' ');
  };
  const [dedans, pres, loin, dernier, classique, muet, anglais] = await Promise.all([
    fin(48000), fin(18500), fin(9000), fin(10), fin(48000, 'CLASSIC'),
    fin(48000, 'CHALLENGE', { records: null, sansVitrine: true }),
    fin(9000, 'CHALLENGE', { ecran: { viewport: { width: 1280, height: 720 }, locale: 'en-GB' }, chemin: '/swapou/?lang=en' })]);
  assert.match(dedans, /Ton score : 48 000 .*tu entrerais dans le top 10 !.* 2e Toi 48 000/);
  assert.match(pres, /Plus que 4 501 points pour entrer dans le top 10 !/);
  assert.match(loin, /tu serais 39e sur 51\./);
  assert.doesNotMatch(loin, /Plus que/);
  assert.doesNotMatch(dernier, /51|Plus que/, 'la dernière place ne se dit pas');
  for (const x of [classique, muet]) assert.doesNotMatch(x, /top 10|Mirabelle/);
  for (const x of [dedans, pres, loin, dernier, classique, muet]) assert.match(x, /Tu veux enregistrer tes scores \?/);
  assert.match(anglais, /With this score, you’d be 39th of 51\..*You 9,000/);
  assert.doesNotMatch(anglais, /Toi|Plus que|records et/);
});

test('pas de vitrine : pour un membre, sans serveur, ou avec trop peu de records', async (t) => {
  if (!navigateur) return t.skip('Chromium absent');
  await Promise.all([{ chemin: '/swapou/?sid=abc' }, { records: null }, { records: { ok: true, top: FAUX.top.slice(0, 2), scores: [50000, 47000] } }].map(async (o) => {
    const { ctx, page, erreurs } = await ouvrir(Object.assign({ sansVitrine: true, ecran: { viewport: { width: 1440, height: 780 } } }, o));
    await page.waitForTimeout(600);
    const r = await rects(page);
    assert.equal(r.vitrine, null, JSON.stringify(o).slice(0, 60));
    assert.ok(Math.abs((r.jeu.g + r.jeu.d) / 2 - 720) < 1, 'le jeu reste au centre');
    assert.deepEqual(erreurs, []);
    await ctx.close();
  }));
});
