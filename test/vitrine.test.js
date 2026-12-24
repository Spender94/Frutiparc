'use strict';
/*
 * LA VITRINE DES JEUX (public/js/vitrine.js, public/js/invite.js) : ce que voit
 * un visiteur sans compte, venu d'une publicité.
 *
 *   1. Swapou reconnaît un visiteur sans compte, avec ou sans `?invite=1`.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 5771;
const BASE = `http://127.0.0.1:${PORT}`;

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
    env: Object.assign({}, process.env, { PORT: String(PORT), DATABASE_URL: '', XMLSOCKET_PORT: '5772', FRUTISCORE_PORT: '5773' }),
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
  if (proc) proc.kill();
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
