'use strict';
/*
 * LA MESURE D'AUDIENCE (public/js/mesure.js) : RIEN AVANT L'ACCORD.
 *
 *   1. les sources : le script est sur l'accueil, les jeux à mode invité et la
 *      politique — et nulle part dans le parc (light, forum, club, paris,
 *      admin), où les adresses portent des jetons ;
 *   2. dans Chromium, aux adresses du parc (résolues vers le serveur local,
 *      Google remplacé par un faux) : aucune requête vers Google avant
 *      « Accepter » ni après « Refuser » ; l'ordre des commandes poussées ; les
 *      cas où l'on ne demande même pas ; le retrait efface les cookies ;
 *   3. au doigt et au clavier, les boutons répondent sur chaque page de jeu.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const lire = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const JEUX = ['bkiwi', 'corridor', 'jamajama', 'kaluga', 'mb2', 'minifever', 'minipixiz', 'miniwave', 'snake3', 'swapou', 'zibal'];
const PORT = 5741;
const SITE = `http://frutiparc-revival.com:${PORT}`;

function chromium() {
  for (const m of ['playwright', '/opt/node22/lib/node_modules/playwright']) {
    try { return require(m).chromium; } catch { /* suivant */ }
  }
  return null;
}

let proc = null;
let navigateur = null;

before(async () => {
  const pw = chromium();
  if (!pw) return;
  proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, { PORT: String(PORT), DATABASE_URL: '', XMLSOCKET_PORT: '5742', FRUTISCORE_PORT: '5743' }),
    stdio: 'ignore',
  });
  let pret = false;
  for (let i = 0; i < 200 && !pret; i++) {
    try { pret = (await fetch(`http://127.0.0.1:${PORT}/`)).ok; } catch { /* pas encore */ }
    if (!pret) await new Promise((r) => setTimeout(r, 100));
  }
  if (!pret) return;
  try {
    navigateur = await pw.launch({ args: ['--no-proxy-server',
      '--host-resolver-rules=MAP frutiparc-revival.com 127.0.0.1, MAP www.frutiparc-revival.com 127.0.0.1'] });
  } catch { navigateur = null; }
});
after(async () => {
  if (navigateur) await navigateur.close();
  if (proc) proc.kill();
});

// Une visite : le contexte, sa page, et les requêtes parties vers Google.
async function visiteur(options) {
  const ctx = await navigateur.newContext(Object.assign({ locale: 'fr-FR', viewport: { width: 1200, height: 800 } }, options));
  const google = [];
  await ctx.route(/google/, (r) => {
    google.push(r.request().url());
    return r.fulfill({ contentType: 'text/javascript', body: 'document.cookie = "_ga=GA1.1.1.1; path=/; max-age=99999"; window.__gtm = 1;' });
  });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  return { ctx, page, google, erreurs };
}
const aller = (page, chemin) => page.goto((/^http/.test(chemin) ? '' : SITE) + chemin, { waitUntil: 'domcontentloaded' });
const bandeau = (page) => page.locator('#fp-mesure').count();

test('sources : sur la vitrine et la politique, jamais dans le parc', () => {
  const pose = /<script src="\/js\/mesure\.js"><\/script>/;
  assert.match(lire('public/login-bis.html'), pose, 'l’accueil');
  for (const j of JEUX) {
    const html = lire(`public/${j}/index.html`);
    assert.match(html, pose, j);
    // Après invite.js : c'est lui qui dit si la page est ouverte en invité.
    assert.ok(html.indexOf('/js/invite.js"') < html.indexOf('/js/mesure.js"'), j + ' : après invite.js');
  }
  for (const f of ['confidentialite.html', 'confidentialite-en.html']) {
    assert.match(lire('public/' + f), /<script src="\/js\/mesure\.js" data-choix-seul><\/script>/, f + ' : le choix seulement');
  }
  const permis = new Set(['public/login-bis.html', 'public/confidentialite.html', 'public/confidentialite-en.html',
    ...JEUX.map((j) => `public/${j}/index.html`)]);
  const parcourir = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? parcourir(d + '/' + e.name) : /\.html$/.test(e.name) ? [d + '/' + e.name] : []);
  for (const f of parcourir('public')) {
    if (permis.has(f)) continue;
    assert.ok(!/mesure\.js|googletagmanager/.test(lire(f)), f + ' : pas de mesure dans le parc');
  }
});

test('l’accueil : rien avant « Accepter », puis l’extrait de Tag Manager, dans l’ordre', async (t) => {
  if (!navigateur) return t.skip('Chromium ou serveur absent');
  const { ctx, page, google, erreurs } = await visiteur();
  await aller(page, '/?lang=fr');
  await page.waitForSelector('#fp-mesure');
  await page.waitForTimeout(400);
  assert.deepEqual(google, [], 'aucune requête avant l’accord');
  assert.equal(await page.evaluate(() => typeof window.dataLayer), 'undefined', 'ni dataLayer');
  // Refuser est aussi simple qu'accepter : même taille, même habit.
  const [non, oui] = await page.evaluate(() => [...document.querySelectorAll('#fp-mesure button')].map((b) => {
    const s = getComputedStyle(b), r = b.getBoundingClientRect();
    return { l: Math.round(r.width), h: Math.round(r.height), fond: s.backgroundColor, encre: s.color, bord: s.borderColor };
  }));
  assert.deepEqual(non, oui, 'les deux boutons se valent');

  await page.click('#fp-mesure [data-mesure="oui"]');
  await page.waitForFunction(() => window.__gtm);
  assert.deepEqual(google, ['https://www.googletagmanager.com/gtm.js?id=GTM-K9P8B639']);
  assert.equal(await bandeau(page), 0, 'le bandeau s’en va');
  const pousse = await page.evaluate(() => window.dataLayer.map((e) => (e.length ? [...e] : e)));
  assert.deepEqual(pousse[0], ['consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }]);
  assert.equal(pousse[1].event, 'gtm.js', 'l’événement que « Toutes les pages » attend');
  assert.equal(typeof pousse[1]['gtm.start'], 'number');

  // La page d'après : le choix est retenu, sans redemander.
  google.length = 0;
  await aller(page, '/swapou/?invite=1');
  await page.waitForFunction(() => window.__gtm);
  assert.equal(google.length, 1);
  assert.equal(await bandeau(page), 0);

  // Le retrait, sur la politique : les cookies partent, la mesure s'arrête.
  google.length = 0;
  await aller(page, '/confidentialite?lang=fr');
  assert.equal(await page.textContent('#mesure-etat'), 'acceptée');
  assert.ok((await ctx.cookies()).some((c) => c.name === '_ga'));
  await page.click('#mesure [data-mesure="non"]');
  assert.equal(await page.textContent('#mesure-etat'), 'refusée');
  assert.ok(!(await ctx.cookies()).some((c) => c.name === '_ga'), 'cookies effacés');
  await aller(page, '/?lang=fr');
  await page.waitForTimeout(300);
  assert.deepEqual(google, [], 'plus rien, ni sur la politique ni après');
  assert.equal(await bandeau(page), 0, 'et l’on ne redemande pas');

  // Six mois plus tard, on redemande.
  await page.evaluate(() => localStorage.setItem('fp_mesure', JSON.stringify({ choix: 'oui', le: Date.now() - 183 * 86400000 })));
  await aller(page, '/?lang=fr');
  await page.waitForSelector('#fp-mesure');
  assert.deepEqual(google, []);
  assert.deepEqual(erreurs, []);
  await ctx.close();
});

test('les cas où l’on ne mesure pas, même après un oui', async (t) => {
  if (!navigateur) return t.skip('Chromium ou serveur absent');
  const { ctx, page, google } = await visiteur();
  await aller(page, '/?lang=fr');
  await page.evaluate(() => localStorage.setItem('fp_mesure', JSON.stringify({ choix: 'oui', le: Date.now() })));
  const oui = JSON.stringify({ choix: 'oui', le: Date.now() });
  for (const [quoi, chemin] of [
    ['un jeton dans l’adresse', '/?sid=abc'],
    ['le pseudo d’un parrain', '/?parrain=quelquun'],
    ['un jeu connecté', '/swapou/?sid=abc'],
    ['un jeu sans mode invité', '/zibal/'],
    ['la politique', '/confidentialite'],
    ['l’appli', '/light'],
  ]) {
    google.length = 0;
    await aller(page, chemin);
    await page.waitForTimeout(250);
    assert.deepEqual(google.filter((u) => /googletagmanager/.test(u)), [], quoi);
    assert.equal(await bandeau(page), 0, quoi + ' : pas de bandeau');
  }
  // La page d'où l'on vient portait un jeton : son adresse partirait avec.
  await aller(page, '/confidentialite?sid=abc');
  google.length = 0;
  await page.click('.retour a');
  await page.waitForSelector('#login-form');
  await page.waitForTimeout(250);
  assert.match(await page.evaluate(() => document.referrer), /sid=abc/, 'la provenance porte bien le jeton');
  assert.deepEqual(google, [], 'provenance avec jeton');

  // Dans l'accueil, le jeu est dans un cadre : une visite, une seule mesure.
  await aller(page, '/?lang=fr');
  await page.waitForFunction(() => window.__gtm);
  google.length = 0;
  await page.evaluate(() => { const f = document.createElement('iframe'); f.id = 'essai'; f.src = '/zibal/?invite=1'; document.body.appendChild(f); });
  await page.waitForFunction(() => { const f = document.getElementById('essai'); return f.contentDocument && f.contentDocument.readyState === 'complete' && f.contentWindow.FPInvite; });
  assert.deepEqual(google, [], 'rien depuis le cadre');

  // Hors des adresses du parc (développement, tests) : ni bandeau ni mesure.
  await ctx.addInitScript((v) => { try { localStorage.setItem('fp_mesure', v); } catch { /* page sans stockage */ } }, oui);
  await aller(page, `http://127.0.0.1:${PORT}/?lang=fr`);
  await page.waitForTimeout(250);
  assert.deepEqual(google, [], 'en local');
  await ctx.close();
});

test('en anglais, le bandeau et la politique parlent anglais', async (t) => {
  if (!navigateur) return t.skip('Chromium ou serveur absent');
  const { ctx, page } = await visiteur({ locale: 'en-GB' });
  await aller(page, '/?lang=en');
  await page.waitForSelector('#fp-mesure');
  assert.match(await page.textContent('#fp-mesure'), /We’d like to count visits.*Decline.*Accept/);
  await page.click('#fp-mesure [data-mesure="non"]');
  await aller(page, '/confidentialite?lang=en');
  assert.equal(await page.textContent('#mesure-etat'), 'declined');
  await ctx.close();
});

// Un jeu qui annule les touchers ou les touches de toute la page rendrait les
// boutons sourds : chaque page est essayée, au doigt puis au clavier.
test('sur chaque page de jeu, le bandeau répond au doigt et au clavier', { timeout: 120000 }, async (t) => {
  if (!navigateur) return t.skip('Chromium ou serveur absent');
  const essayer = async (jeu) => {
    const { ctx, page, google } = await visiteur({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
    await aller(page, `/${jeu}/?invite=1`);
    await page.waitForSelector('#fp-mesure');
    await page.waitForTimeout(1200);
    const cadre = await page.locator('#fp-mesure').boundingBox();
    assert.ok(cadre.x >= 0 && cadre.x + cadre.width <= 844 && cadre.y + cadre.height <= 390, jeu + ' : tient à l’écran');
    await page.tap('#fp-mesure [data-mesure="non"]', { timeout: 5000 });
    assert.equal(await bandeau(page), 0, jeu + ' : au doigt');
    await page.evaluate(() => localStorage.removeItem('fp_mesure'));
    await aller(page, `/${jeu}/?invite=1`);
    await page.waitForSelector('#fp-mesure');
    await page.waitForTimeout(1200);
    await page.focus('#fp-mesure [data-mesure="non"]');
    await page.keyboard.press('Space');
    await page.waitForFunction(() => !document.getElementById('fp-mesure'), null, { timeout: 5000 });
    assert.deepEqual(google, [], jeu + ' : rien vers Google');
    await ctx.close();
  };
  for (let i = 0; i < JEUX.length; i += 3) await Promise.all(JEUX.slice(i, i + 3).map(essayer));
});
