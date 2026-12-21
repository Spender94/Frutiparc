/*
 * LES DÉFIS DE GROMELIN — sur mesure, lancés depuis la loge (server.js, « LES
 * DÉFIS DE GROMELIN » ; la page : public/loge/ ; le carnet :
 * public/js/quetes-light.js ; le pur : quetes.js, testé dans quetes.test.js).
 *
 * Celui qui porte le costume de Gromelin choisit un joueur, un jeu et son
 * épreuve, un résultat, une date, une récompense : le défi part dans le
 * carnet de quêtes du joueur. Ce qu'on tient ici, contre le vrai serveur (en
 * mémoire), de vraies connexions de chat et un vrai Chromium :
 *
 *   · LA PORTE : sans session, rien ; sans le costume, rien ; on prépare un
 *     défi au vestiaire, mais on ne le LANCE qu'en scène ;
 *   · L'APERÇU, champ par champ : chaque refus dit pourquoi, à côté du champ
 *     fautif (le joueur, l'épreuve, le seuil, la date, la récompense) ; les
 *     repères — le meilleur du joueur (« niveau visé déjà atteint »), le parc ;
 *   · LANCÉ : la récompense réservée sur l'enveloppe, l'annonce au salon qui
 *     nomme le joueur, la notification, la carte du carnet et la réplique de
 *     Gromelin ; un vieux record ne compte pas, une course d'après fait
 *     avancer, une meilleure relève le défi et paie, une seule fois ;
 *   · LES BORNES : trois défis en cours par joueur, un seul par épreuve ; la
 *     réserve borne la récompense ; retirer rend la réserve et prévient — et
 *     le carnet d'un compte anglais le dit en anglais ;
 *   · L'ADMIN voit les défis en cours, en retire un ; le journal dit qui a
 *     lancé quoi ;
 *   · DANS LE NAVIGATEUR : les cinq étapes de la loge, l'aperçu, l'erreur
 *     écrite sous le bon champ, le lancement, le téléphone sans défilement de
 *     côté ; la carte du défi dans le carnet du joueur ; la carte de l'admin ;
 *   · LE DÉLAI PASSÉ : au redémarrage, le défi échu tombe — raté, la réserve
 *     rendue, le journal le dit.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');
const WebSocket = require(path.join(__dirname, '..', 'node_modules', 'ws'));

const RACINE = path.join(__dirname, '..');
const Q = require(path.join(RACINE, 'quetes.js'));
const PORT = 4451;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-admin-defis';
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

let proc = null, donnees = null, pret = false;
async function demarrer() {
  proc = spawn(process.execPath, ['server.js'], {
    cwd: RACINE,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', XMLSOCKET_PORT: String(PORT + 1), FRUTISCORE_PORT: String(PORT + 2),
      FRUTI_DATA_DIR: donnees, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000', ADMIN_KEY: CLE,
    }),
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  pret = false;
  for (let i = 0; i < 240 && !pret; i++) {
    try { pret = (await fetch(BASE + '/api/jeux-invites')).ok; } catch { /* pas encore */ }
    if (!pret) await attendre(250);
  }
}
async function arreter() {
  if (!proc) return;
  const p = proc;
  proc = null;
  await new Promise((r) => { p.once('exit', r); p.kill('SIGKILL'); });
}
before(async () => {
  donnees = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-defis-'));
  await demarrer();
});
after(async () => {
  await arreter();
  if (donnees) fs.rmSync(donnees, { recursive: true, force: true });
});

const json = (r) => r.json();
// (les milliers s'écrivent avec une espace fine insécable : on compare à plat)
const plat = (x) => String(x).replace(/[\u00a0\u202f]/g, ' ');
const poster = (chemin, corps, entetes) => fetch(BASE + chemin, { method: 'POST',
  headers: Object.assign({ 'Content-Type': 'application/json' }, entetes || {}), body: JSON.stringify(corps) });
const lire = async (r) => ({ statut: r.status, j: await r.json() });
const ADMIN = { 'x-admin-key': CLE };
const admin = (corps) => poster('/api/admin/costumes', Object.assign({ pnj: 'gromelin' }, corps), ADMIN).then(json);
const vueAdmin = async () => (await fetch(BASE + '/api/admin/costumes', { headers: ADMIN }).then(json)).costumes.find((c) => c.pnj === 'gromelin');
const kikooz = async (sid) => (await fetch(BASE + '/api/light/kikooz?sid=' + sid).then(json)).solde;
const carnet = (sid) => fetch(BASE + '/api/quetes/etat?sid=' + sid).then(json);
const historique = async (sid) => (await fetch(BASE + '/api/light/history?sid=' + sid).then(json)).events.map((e) => e.text);
const loge = (sid, catalogue) => fetch(BASE + '/api/costume/gromelin/defis?sid=' + sid + (catalogue ? '&catalogue=1' : '')).then(lire);
const apercu = (sid, d) => fetch(BASE + '/api/costume/gromelin/defi/apercu?' + new URLSearchParams(Object.assign({ sid }, d))).then(lire);
const lancer = (sid, d) => poster('/api/costume/gromelin/defi', Object.assign({ sid }, d)).then(lire);
const retirer = (sid, id) => poster('/api/costume/gromelin/defi/retirer', { sid, id }).then(lire);

async function inscrire(pseudo) {
  const corps = { username: pseudo, password: 'secret123' };
  await poster('/api/auth/register', corps);
  const j = await poster('/api/auth/login', corps).then(json);
  assert.ok(j.sid, 'session ouverte pour ' + pseudo);
  return j.sid;
}

/** Une connexion de chat : identifiée par un sid de session… ou par un ticket de costume. */
async function chat(nom, cle) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/`);
  const trames = [];
  let tampon = '';
  ws.on('message', (d) => {
    tampon += d.toString('utf8');
    const bouts = tampon.split('\0');
    tampon = bouts.pop();
    for (const b of bouts) if (b.trim()) trames.push(b.trim());
  });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  ws.send(`<k l="" s="${cle}" lc="1" la="fr" />\0`);
  const c = {
    nom, ws, trames,
    envoyer: (xml) => ws.send(xml + '\0'),
    attendre: async (pred, quoi, ms = 6000, depuis = 0) => {
      for (let i = 0; i < ms / 40; i++) {
        const t = trames.slice(depuis).find(pred);
        if (t) return t;
        await attendre(40);
      }
      throw new Error(`${nom} : ${quoi} — jamais reçu. Dernières trames : ${trames.slice(-12).join(' ').slice(0, 1200)}`);
    },
    fermer: () => { try { ws.close(); } catch { /* déjà fermée */ } },
  };
  await c.attendre((t) => t.startsWith('<k'), 'la réponse à l’identification');
  return c;
}
const auSalon = async (c) => {
  c.envoyer('<o g="pomme" />');
  await c.attendre((t) => t.startsWith('<o ') && t.includes('g="pomme"'), 'l’entrée au salon');
};
/** Le porteur entre en scène : un ticket, une connexion de chat, le salon. */
async function enScene(sid) {
  const r = await poster('/api/costume/endosser', { sid, pnj: 'gromelin' });
  const j = await r.json();
  assert.strictEqual(r.status, 200, JSON.stringify(j));
  const c = await chat('gromelin', j.ticket);
  await auSalon(c);
  return c;
}
/** Une course de Burning Kiwi sur le circuit du jour : `ms`, le temps. */
let circuit = null;
async function course(sid, ms) {
  if (circuit === null) circuit = (await fetch(BASE + '/api/bkiwi/daily').then(json)).trk;
  const r = await fetch(BASE + '/api/saveScore', { method: 'POST',
    body: new URLSearchParams({ sid, game: 'bkiwi', m: '0', score: String(ms), data: 'Fury Hun:1:1', track: String(circuit) }) }).then(json);
  assert.ok(!r.error, 'la course est rangée : ' + JSON.stringify(r));
  await attendre(150);
}
function chromium() {
  for (const p of ['playwright', '/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright']) {
    try { return require(p); } catch { /* suivant */ }
  }
  return null;
}

let sidPorteur = '', sidLea = '', sidTom = '', sidZoe = '', sidPassant = '';
let scene = null, lea = null, defiLea = null, auj = '', dimanche = '';
const defisTom = [];

test('la porte : sans le costume, rien ; la loge sait ce qu’elle propose ; on ne lance un défi qu’en scène', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  sidPorteur = await inscrire('ronchon');
  sidLea = await inscrire('Lea');
  sidTom = await inscrire('tom');
  sidZoe = await inscrire('Zoe');
  sidPassant = await inscrire('passant');
  assert.ok((await admin({ ajouter: 'ronchon' })).ok);

  assert.strictEqual((await loge('')).statut, 401);
  assert.strictEqual((await loge(sidPassant)).statut, 403, 'pas à qui n’a pas le costume');
  assert.strictEqual((await apercu(sidPassant, { cible: 'tom' })).statut, 403);
  assert.strictEqual((await lancer(sidPassant, { cible: 'tom' })).statut, 403);

  const l = await loge(sidPorteur, true);
  assert.strictEqual(l.statut, 200);
  const noms = l.j.catalogue.map((g) => g.groupe);
  for (const g of ['Burning Kiwi', 'Kaluga', 'Zibal', 'Mini-Corridor', 'Utopiz']) assert.ok(noms.includes(g), g);
  assert.deepStrictEqual(l.j.defis, []);
  assert.deepStrictEqual(l.j.enveloppe, { total: 1000, plafond: 100, reste: 1000, engage: 0, gainMax: 100 });
  auj = l.j.aujourdhui;
  dimanche = l.j.dimanche;
  assert.match(auj, /^\d{4}-\d{2}-\d{2}$/);
  assert.strictEqual(l.j.auPlusTard, Q.jourPlus(auj, 30));
  assert.ok(dimanche >= auj && dimanche <= Q.jourPlus(auj, 6), 'le dimanche de la semaine');
  assert.strictEqual(l.j.parJoueur, 3);
  assert.ok(!(await loge(sidPorteur)).j.catalogue, 'le catalogue, seulement sur demande');

  // Au vestiaire, on prépare ; on ne lance pas.
  const r = await lancer(sidPorteur, { cible: 'tom', mesure: 'zibal-temps', seuil: '2:00', echeance: dimanche, gain: 10 });
  assert.deepStrictEqual([r.statut, r.j.error, r.j.message], [409, 'scene', 'Endosse d’abord le costume : on lance un défi en scène.']);
});

test('l’aperçu : chaque champ fautif dit pourquoi ; un joueur sans accès aux quêtes ne reçoit rien', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const err = async (d) => (await apercu(sidPorteur, d)).j.erreurs;
  // Les quêtes fermées : le défi ne lui serait pas visible.
  assert.strictEqual((await err({ cible: 'tom' })).cible, 'tom n’a pas accès aux quêtes : le défi ne lui serait pas visible.');
  assert.ok((await poster('/api/admin/quetes', { ouverture: 'tous', mode: 'individuelles' }, ADMIN).then(json)).ok);

  assert.deepStrictEqual(await err({ cible: 'ronchon' }), { cible: 'Pas à toi-même, même sous le costume.' });
  assert.deepStrictEqual(await err({ cible: 'gaspard' }), { cible: 'Pas à un personnage du parc.' });
  assert.deepStrictEqual(await err({ cible: 'gromelin' }), { cible: 'Pas à un personnage du parc.' });
  assert.deepStrictEqual(await err({ cible: 'personne-de-ce-nom' }), { cible: 'Ce joueur n’existe pas.' });
  assert.deepStrictEqual(await err({ cible: '@tom', mesure: 'zibal-temps', seuil: 'vite' }), { seuil: 'Un temps, comme « 1:23,45 » ou « 45 s ».' });
  assert.deepStrictEqual(await err({ mesure: 'minifever-arcade0', seuil: '50' }), { seuil: 'Au plus 40 épreuves : c’est le maximum d’une partie.' });
  assert.deepStrictEqual(await err({ echeance: Q.jourPlus(auj, 31) }), { echeance: `Un mois au plus : jusqu’au ${Q.jourLisible(Q.jourPlus(auj, 30))}.` });
  assert.deepStrictEqual(await err({ echeance: Q.jourPlus(auj, -1) }), { echeance: 'Cette date est passée.' });
  assert.match((await err({ gain: '500' })).gain, /^Pas plus de 100 kikooz/);
  assert.deepStrictEqual(await err({ gain: '0' }), { gain: 'Une récompense d’au moins 1 kikooz.' });

  // Tout est bon : la phrase telle que le joueur la lira, son nom affiché (tapé en minuscules), aucun repère encore.
  const a = (await apercu(sidPorteur, { cible: 'zoe', mesure: 'utopiz-defi', seuil: '3 000', echeance: dimanche, gain: '25' })).j;
  assert.deepStrictEqual(a.erreurs, {});
  assert.strictEqual(a.cibleNom, 'Zoe');
  assert.strictEqual(plat(a.titre), 'Marque 3 000 points au défi d’Utopiz');
  assert.strictEqual(a.gainMax, 100);
  assert.strictEqual(plat(a.phrase), `Zoe lira : « Marque 3 000 points au défi d’Utopiz », jusqu’au ${Q.jourLisible(dimanche)} inclus — 25 kikooz.`);
  assert.deepStrictEqual(a.joueur, { v: null, texte: 'Zoe : pas de résultat connu sur cette épreuve.', deja: false });
});

test('lancé : la réserve, l’annonce au salon, le carnet ; un vieux record ne compte pas, la course d’après relève le défi et paie une fois', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  // Lea a déjà couru le circuit du jour en 1 min 10 s — avant tout défi.
  await course(sidLea, 70000);
  lea = await chat('lea', sidLea);
  await auSalon(lea);
  scene = await enScene(sidPorteur);

  const mesure = 'bkiwi-circuit' + circuit;
  // Les repères : son record la place déjà sous le seuil visé — seul l'avenir comptera.
  const a = (await apercu(sidPorteur, { cible: 'lea', mesure, seuil: '1:15', echeance: dimanche, gain: '30' })).j;
  assert.deepStrictEqual(a.erreurs, {});
  assert.strictEqual(a.joueur.deja, true);
  assert.match(a.joueur.texte, /^Lea : son record, 1 min 10 s — niveau visé déjà atteint : seuls ses prochains résultats compteront\.$/);
  assert.match(a.parc.texte, /^Le parc : 1 joueur · médiane 1 min 10 s · meilleur 1 min 10 s — 1 min 15 s : atteint par 1 \(100 %\)$/);

  const k0 = await kikooz(sidLea);
  const n = lea.trames.length;
  const r = await lancer(sidPorteur, { cible: 'Lea', mesure, seuil: '1:15', echeance: dimanche, gain: 30 });
  assert.strictEqual(r.statut, 200, JSON.stringify(r.j));
  defiLea = r.j.defi;
  assert.deepStrictEqual([defiLea.cible, defiLea.cibleNom, defiLea.statut, defiLea.gain, defiLea.echeance, defiLea.jeu],
    ['lea', 'Lea', 'cours', 30, dimanche, 'bkiwi']);
  assert.match(defiLea.titre, /^Boucle .+ en moins de 1 min 15 s$/);
  assert.strictEqual(defiLea.ligne, 'pas encore de résultat depuis le défi', 'son vieux record ne compte pas');
  assert.deepStrictEqual(r.j.enveloppe, { total: 1000, plafond: 100, reste: 970, engage: 30, gainMax: 100 }, 'la récompense, réservée');
  assert.strictEqual(await kikooz(sidLea), k0, 'rien n’est versé au lancement');

  // Gromelin l'annonce au salon, en la nommant.
  const annonce = await lea.attendre((x) => x.startsWith('<t ') && x.includes('u="Gromelin"') && x.includes('je te lance un défi'), 'l’annonce du défi', 6000, n);
  assert.ok(annonce.includes('mn="Lea"'), 'elle est nommée : ' + annonce);
  assert.ok(annonce.includes(defiLea.titre) && annonce.includes('30 kikooz'), annonce);

  // Son carnet : la carte du défi, le « neuf », la réplique ; la notification.
  let c = await carnet(sidLea);
  assert.strictEqual(c.acces, true);
  assert.strictEqual(c.defis.length, 1);
  assert.deepStrictEqual([c.defis[0].id, c.defis[0].statut, c.defis[0].pc], [defiLea.id, 'cours', 0]);
  assert.strictEqual(c.defis[0].detail, `Burning Kiwi, n’importe quel mode de course · jusqu’au ${Q.jourLisible(dimanche)} inclus`);
  assert.strictEqual(c.nouveau, true);
  assert.ok(c.messages.some((m) => m.includes('« ' + defiLea.titre + ' »') && /défi/.test(m)), 'Gromelin en parle : ' + JSON.stringify(c.messages));
  assert.ok((await historique(sidLea)).some((x) => x.startsWith('Gromelin te lance un défi : « ' + defiLea.titre + ' » (30 kikooz)')));

  // Une course plus lente : le défi avance, sans se faire.
  await course(sidLea, 80000);
  c = await carnet(sidLea);
  assert.strictEqual(c.defis[0].ligne, 'ton meilleur depuis le défi : 1 min 20 s');
  assert.strictEqual(c.defis[0].statut, 'cours');
  assert.ok(c.defis[0].pc > 0.9 && c.defis[0].pc < 1);
  assert.strictEqual(await kikooz(sidLea), k0);

  // Sous le seuil : relevé, payé tout de suite.
  await course(sidLea, 74000);
  c = await carnet(sidLea);
  assert.deepStrictEqual([c.defis[0].statut, c.defis[0].fait, c.defis[0].pc], ['reussi', true, 1]);
  assert.strictEqual(await kikooz(sidLea), k0 + 30);
  assert.ok(c.messages.some((m) => /relevé/i.test(m) && m.includes('30 kikooz')), 'Gromelin salue : ' + JSON.stringify(c.messages));
  assert.ok((await historique(sidLea)).includes(`Défi de Gromelin relevé : « ${defiLea.titre} ». Il te verse 30 kikooz.`));
  // Une autre course encore meilleure : rien de plus.
  await course(sidLea, 72000);
  assert.strictEqual(await kikooz(sidLea), k0 + 30, 'payé une seule fois');
  // Payé, il reste compté sur l'enveloppe de la semaine.
  assert.deepStrictEqual((await loge(sidPorteur)).j.enveloppe, { total: 1000, plafond: 100, reste: 970, engage: 30, gainMax: 100 });
  // Relevé, on ne le retire plus ; et on peut en relancer un sur la même épreuve.
  assert.strictEqual((await retirer(sidPorteur, defiLea.id)).statut, 400);
});

test('les bornes : trois défis par joueur, un par épreuve ; la réserve borne la récompense ; retirer la rend et prévient', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  for (const [mesure, seuil, gain] of [['zibal-temps', '2:00', 40], ['corridor-challenge', '8000', 20], ['utopiz-defi', '2500', 10]]) {
    const r = await lancer(sidPorteur, { cible: 'tom', mesure, seuil, echeance: auj, gain });
    assert.strictEqual(r.statut, 200, JSON.stringify(r.j));
    defisTom.push(r.j.defi);
  }
  assert.strictEqual(defisTom[0].titre, 'Traverse Zibal en moins de 2 min');
  let r = await lancer(sidPorteur, { cible: 'tom', mesure: 'swapou-classique', seuil: '1000', echeance: auj, gain: 5 });
  assert.deepStrictEqual([r.statut, r.j.champ, r.j.message], [400, 'cible', 'tom a déjà 3 défis en cours : attends que l’un d’eux se termine.']);

  r = await lancer(sidPorteur, { cible: 'zoe', mesure: 'zibal-temps', seuil: '1:30', echeance: dimanche, gain: 15 });
  assert.strictEqual(r.statut, 200, JSON.stringify(r.j));
  const defiZoe = r.j.defi;
  r = await lancer(sidPorteur, { cible: 'zoe', mesure: 'zibal-temps', seuil: '1:00', echeance: dimanche, gain: 15 });
  assert.deepStrictEqual([r.statut, r.j.champ, r.j.message], [400, 'mesure', 'Zoe a déjà un défi en cours sur cette épreuve.']);
  // Le serveur refait les vérifications du formulaire.
  r = await lancer(sidPorteur, { cible: 'zoe', mesure: 'utopiz-defi', seuil: '3000', echeance: Q.jourPlus(auj, 40), gain: 15 });
  assert.deepStrictEqual([r.statut, r.j.champ], [400, 'echeance']);

  // Réservé : 30 (Lea) + 40 + 20 + 10 (Tom) + 15 (Zoe).
  let l = (await loge(sidPorteur)).j;
  assert.deepStrictEqual(l.enveloppe, { total: 1000, plafond: 100, reste: 885, engage: 115, gainMax: 100 });
  assert.deepStrictEqual(l.defis.map((x) => x.statut), ['cours', 'cours', 'cours', 'cours', 'reussi'], 'en cours d’abord, le relevé ensuite');
  // L'enveloppe réduite par l'admin : la récompense ne promet pas plus que ce qui reste.
  assert.strictEqual((await admin({ enveloppe: 130, plafond: '' })).costume.semaine.reste, 15);
  assert.strictEqual((await apercu(sidPorteur, { gain: '50' })).j.erreurs.gain, 'Pas plus de 15 kikooz (le plafond par défi, ou ce qui reste dans l’enveloppe).');
  assert.ok((await admin({ enveloppe: '', plafond: '' })).ok);

  // Le porteur retire celui d'Utopiz : la réserve revient, Tom est prévenu, la carte disparaît de son carnet.
  r = await retirer(sidPorteur, defisTom[2].id);
  assert.strictEqual(r.statut, 200, JSON.stringify(r.j));
  assert.deepStrictEqual([r.j.enveloppe.reste, r.j.enveloppe.engage], [895, 105]);
  assert.strictEqual((await retirer(sidPorteur, defisTom[2].id)).statut, 400, 'pas deux fois');
  assert.strictEqual((await retirer(sidPorteur, 'gd-inconnu')).statut, 400);
  const c = await carnet(sidTom);
  assert.deepStrictEqual(c.defis.map((x) => x.id), [defisTom[0].id, defisTom[1].id]);
  assert.ok(c.messages.some((m) => m.includes('J’ai retiré mon défi « ' + defisTom[2].titre + ' »')), JSON.stringify(c.messages));
  assert.ok((await historique(sidTom)).includes('Gromelin a retiré son défi « ' + defisTom[2].titre + ' ».'));
  // Son compte en anglais : la carte et la réplique se lisent en anglais.
  assert.strictEqual((await poster('/api/light/langue', { sid: sidTom, lang: 'en' })).status, 200);
  const en = await carnet(sidTom);
  assert.strictEqual(en.defis[0].titre, 'Cross Zibal in under 2 min');
  assert.strictEqual(en.defis[0].ligne, 'no result yet since the challenge');
  assert.match(en.defis[0].detail, /^Zibal, in the Challenge · until .+ inclusive$/);
  assert.ok(en.messages.some((m) => m.startsWith('I\'ve withdrawn my challenge “Score ')), JSON.stringify(en.messages));
  // Retiré, il se relance : la place est libre.
  l = (await loge(sidPorteur)).j;
  assert.ok(!l.defis.some((x) => x.id === defisTom[2].id), 'un défi retiré quitte la liste de la loge');

  // L'ADMIN : les défis en cours, qui les a lancés ; il en retire un.
  let v = await vueAdmin();
  assert.deepStrictEqual(v.semaine.engage, 105);
  assert.deepStrictEqual(v.defis.map((x) => [x.cibleNom, x.porteur]).sort(), [['Zoe', 'ronchon'], ['tom', 'ronchon'], ['tom', 'ronchon']]);
  assert.ok((await admin({ retirerDefi: defiZoe.id })).ok);
  const encore = await poster('/api/admin/costumes', { pnj: 'gromelin', retirerDefi: defiZoe.id }, ADMIN).then(lire);
  assert.deepStrictEqual([encore.statut, encore.j.message], [400, 'Ce défi ne court plus.']);
  v = await vueAdmin();
  assert.strictEqual(v.semaine.engage, 90);
  assert.strictEqual(v.defis.length, 2);
  const types = v.journal.map((j) => j.type);
  for (const ty of ['defi', 'defiReussi', 'defiRetire']) assert.ok(types.includes(ty), ty);
  const parAdmin = v.journal.find((j) => j.type === 'defiRetire' && j.admin);
  assert.deepStrictEqual([parAdmin.porteur, parAdmin.lancePar, parAdmin.cible, parAdmin.gain], ['', 'ronchon', 'Zoe', 15]);
  const releve = v.journal.find((j) => j.type === 'defiReussi');
  assert.deepStrictEqual([releve.porteur, releve.cible, releve.gain, releve.titre], ['ronchon', 'Lea', 30, defiLea.titre]);
});

test('dans le navigateur : les cinq étapes de la loge, l’erreur sous son champ, le lancement ; le carnet du joueur ; la carte de l’admin', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const pw = chromium();
  let navigateur = null;
  if (pw) { try { navigateur = await pw.chromium.launch(); } catch { navigateur = null; } }
  if (!navigateur) return t.skip('Chromium absent');
  // La loge reprend la scène : la connexion du test cède la place.
  scene.fermer();
  assert.ok((await poster('/api/costume/rendre', { sid: sidPorteur, pnj: 'gromelin' }).then(json)).ok);
  const erreurs = [];
  try {
    const contexte = await navigateur.newContext({ viewport: { width: 1100, height: 900 }, locale: 'fr-FR' });
    await contexte.addInitScript(([sid]) => { try { localStorage.setItem('fp_light_session', JSON.stringify({ sid, user: 'ronchon' })); } catch (e) { /* sans stockage */ } }, [sidPorteur]);
    const page = await contexte.newPage();
    page.on('pageerror', (e) => erreurs.push('loge : ' + e.message));
    await page.goto(BASE + '/loge/');
    await page.waitForSelector('#vestiaire:not([hidden])');
    await page.click('#endosser');
    await page.waitForSelector('#defis:not([hidden])');
    // La liste des défis lancés, déjà là.
    await page.waitForFunction(() => /tom/.test(document.querySelector('#defi-liste').textContent));
    // Lea est au salon : un clic sur son nom la pose dans le champ « Pour qui ».
    await page.waitForFunction(() => [...document.querySelectorAll('#presents button')].some((b) => b.textContent === 'Lea'), null, { timeout: 10000 });
    await page.click('#presents button:text-is("Lea")');
    assert.strictEqual(await page.inputValue('#defi-qui'), 'Lea');
    // Un jeu : sa seule épreuve se choisit d'elle-même ; le sens et l'unité suivent.
    await page.selectOption('#defi-jeu', 'Zibal');
    assert.deepStrictEqual(await page.$eval('#defi-epreuve', (x) => [x.value, x.disabled]), ['zibal-temps', true]);
    assert.strictEqual((await page.textContent('#defi-sens')).trim(), 'en moins de');
    await page.fill('#defi-seuil', 'vite');
    await page.waitForFunction(() => /Un temps, comme/.test(document.querySelector('.champ[data-champ="seuil"] .aide').textContent));
    assert.ok(await page.$eval('.champ[data-champ="seuil"]', (c) => c.classList.contains('faux')), 'le champ fautif, marqué');
    assert.strictEqual(await page.$eval('.champ[data-champ="cible"] .aide', (x) => x.textContent), '', 'et lui seul');
    assert.ok(await page.$eval('#defi-lancer', (b) => b.disabled), 'on ne lance pas une demande fautive');
    await page.fill('#defi-seuil', '1:40');
    // La date : « Dimanche » par défaut (ou dans 7 jours, un dimanche) ; la récompense : une puce.
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(await page.inputValue('#defi-date')));
    await page.click('#defi-gains button[data-n="20"]');
    await page.waitForFunction(() => !document.querySelector('#defi-lancer').disabled, null, { timeout: 6000 });
    const phrase = (await page.textContent('#defi-phrase')).replace(/\s+/g, ' ');
    assert.match(phrase, /^Lea lira, dans son carnet : « Traverse Zibal en moins de 1 min 40 s » — jusqu’au .+ inclus, 20 kikooz\. Gromelin l’annoncera au salon\.$/);
    const n = lea.trames.length;
    await page.click('#defi-lancer');
    await page.waitForFunction(() => /Défi lancé/.test(document.querySelector('#defi-souci').textContent));
    await lea.attendre((x) => x.includes('u="Gromelin"') && x.includes('Traverse Zibal en moins de 1 min 40 s'), 'l’annonce au salon', 6000, n);
    await page.waitForFunction(() => /Lea · Traverse Zibal/.test(document.querySelector('#defi-liste').textContent));
    // Il rend le costume : le téléphone le reprendra.
    await page.click('#rendre');
    await page.waitForSelector('#vestiaire:not([hidden])');
    await contexte.close();

    // Au téléphone : pas de défilement de côté, la liste comprise.
    const tel = await navigateur.newContext(Object.assign({}, pw.devices['iPhone 13'], { locale: 'fr-FR' }));
    await tel.addInitScript(([sid]) => { try { localStorage.setItem('fp_light_session', JSON.stringify({ sid, user: 'ronchon' })); } catch (e) { /* sans stockage */ } }, [sidPorteur]);
    const pageTel = await tel.newPage();
    pageTel.on('pageerror', (e) => erreurs.push('téléphone : ' + e.message));
    await pageTel.goto(BASE + '/loge/');
    await pageTel.waitForSelector('#vestiaire:not([hidden])');
    await pageTel.click('#endosser');
    await pageTel.waitForSelector('#defis:not([hidden])', { timeout: 15000 });
    await pageTel.waitForFunction(() => document.querySelectorAll('#defi-liste li').length >= 3);
    const [large, vue] = await pageTel.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(large <= vue, `pas de défilement de côté (${large} > ${vue})`);
    await tel.close();

    // Le carnet de Lea : la section des défis, la carte relevée et celle qui court.
    await poster('/do/eb', { sid: sidLea, b: '0a0201030000000000000000' });       // (sa bouille : pas d'atelier au premier passage)
    const ctxLea = await navigateur.newContext({ viewport: { width: 1180, height: 860 }, locale: 'fr-FR' });
    const pageLea = await ctxLea.newPage();
    pageLea.on('pageerror', (e) => erreurs.push('light : ' + e.message));
    await pageLea.goto(BASE + '/light?sid=' + sidLea);
    await pageLea.waitForFunction(() => window.QuetesLight && document.getElementById('tuile-quetes') && document.getElementById('tuile-quetes').style.display !== 'none', null, { timeout: 40000 });
    await pageLea.evaluate(() => document.getElementById('tuile-quetes').click());
    await pageLea.waitForSelector('.qt-defis .qt-defi', { timeout: 15000 });
    assert.match(await pageLea.textContent('.qt-defis'), /Les défis de Gromelin/);
    const cartes = await pageLea.$$eval('.qt-defis .qt-defi', (l) => l.map((x) => x.textContent.replace(/\s+/g, ' ')));
    assert.strictEqual(cartes.length, 2, JSON.stringify(cartes));
    assert.ok(cartes.some((x) => x.includes('Traverse Zibal en moins de 1 min 40 s') && x.includes('pas encore de résultat depuis le défi') && x.includes('20')), JSON.stringify(cartes));
    assert.ok(cartes.some((x) => x.includes(defiLea.titre) && /relevé/i.test(x)), JSON.stringify(cartes));
    await ctxLea.close();

    // La carte de l'admin : les défis en cours, la réserve, le journal.
    const pageAdmin = await (await navigateur.newContext({ viewport: { width: 1200, height: 900 }, locale: 'fr-FR' })).newPage();
    pageAdmin.on('pageerror', (e) => erreurs.push('admin : ' + e.message));
    await pageAdmin.goto(BASE + '/admin.html');
    await pageAdmin.fill('#adminKey', CLE);
    await pageAdmin.evaluate(() => window.switchTab('quetes'));
    await pageAdmin.waitForFunction(() => /Défis en cours/.test(document.querySelector('#costumes-admin').textContent), null, { timeout: 10000 });
    const texte = (await pageAdmin.textContent('#costumes-admin')).replace(/\s+/g, ' ');
    assert.match(texte, /110 réservés pour des défis/);
    assert.match(texte, /Lea\s*Traverse Zibal en moins de 1 min 40 s/);
    assert.match(texte, /ronchon lance un défi à Lea : « Traverse Zibal en moins de 1 min 40 s » \(20 kikooz\), jusqu’au \d{4}-\d{2}-\d{2}/);
    assert.match(texte, /l’admin retire le défi « Traverse Zibal en moins de 1 min 30 s » \(15 kikooz\) de Zoe \(lancé par ronchon\)/);
    assert.match(texte, /Lea relève le défi « .+ » \(30 kikooz\) — lancé par ronchon, payé/);
    // Retirer depuis la carte (deux défis de Tom et celui de Lea en cours) : il en reste deux.
    pageAdmin.once('dialog', (d) => d.accept());
    await pageAdmin.click('#costumes-admin button[data-id="' + defisTom[1].id + '"]');
    await pageAdmin.waitForFunction(() => document.querySelectorAll('#costumes-admin button[data-id]').length === 2, null, { timeout: 10000 });
    assert.strictEqual((await vueAdmin()).semaine.engage, 90);
    assert.deepStrictEqual(erreurs, []);
  } finally {
    await navigateur.close().catch(() => {});
  }
});

test('le délai passé : au redémarrage, le défi échu tombe — raté, la réserve rendue, le journal le dit', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  if (lea) lea.fermer();
  const v0 = await vueAdmin();
  const zibalTom = v0.defis.find((x) => x.id === defisTom[0].id);
  assert.ok(zibalTom, 'le défi Zibal de Tom court encore');
  await arreter();
  // Le serveur dormait quand l'échéance est passée : on la recule dans l'état rangé.
  const fichier = path.join(donnees, 'costumes.json');
  const etat = JSON.parse(fs.readFileSync(fichier, 'utf8'));
  const x = etat.gromelin.defis.find((d) => d.id === defisTom[0].id);
  assert.strictEqual(x.statut, 'cours');
  // (son échéance : aujourd'hui, finie à l'instant)
  x.echeance = auj;
  x.fin = Date.now() - 1000;
  // Et un défi raté LA SEMAINE DERNIÈRE : le lundi est passé depuis.
  const vieux = Q.jourPlus(auj, -7);
  etat.gromelin.defis.push(Object.assign({}, x, { id: 'gd-vieux', statut: 'rate', echeance: vieux,
    fin: Date.parse(vieux + 'T23:00:00Z'), finA: Date.parse(vieux + 'T23:00:00Z'), semaine: Q.lundiDe(vieux) }));
  fs.writeFileSync(fichier, JSON.stringify(etat));
  await demarrer();
  assert.ok(pret, 'le serveur repart');
  const v = await vueAdmin();
  assert.ok(!v.defis.some((d) => d.id === defisTom[0].id), 'il ne court plus');
  assert.strictEqual(v.semaine.engage, 90 - 40, 'sa réserve retourne à l’enveloppe');
  const rate = v.journal.find((j) => j.type === 'defiRate');
  assert.ok(rate, 'le journal le dit');
  assert.deepStrictEqual([rate.cible, rate.gain, rate.titre], ['tom', 40, defisTom[0].titre]);
  const relu = JSON.parse(fs.readFileSync(fichier, 'utf8')).gromelin.defis.find((d) => d.id === defisTom[0].id);
  assert.strictEqual(relu.statut, 'rate');
  assert.ok(relu.finA > 0);
  // Le carnet de Tom : le défi raté cette semaine y reste, « délai passé »,
  // jusqu'au lundi ; celui de la semaine dernière en est parti.
  // (le redémarrage a fermé sa session, et les réglages des quêtes ne survivent
  // pas sans base : on rouvre les quêtes, il se reconnecte)
  assert.ok((await poster('/api/admin/quetes', { ouverture: 'tous', mode: 'individuelles' }, ADMIN).then(json)).ok);
  sidTom = await inscrire('tom');
  const c = await carnet(sidTom);
  assert.ok(Array.isArray(c.defis), 'le carnet répond : ' + JSON.stringify(c).slice(0, 200));
  const rateIci = (c.defis || []).find((d) => d.id === defisTom[0].id);
  assert.ok(rateIci, 'le défi raté cette semaine reste au carnet');
  assert.strictEqual(rateIci.statut, 'rate');
  assert.ok(!(c.defis || []).some((d) => d.id === 'gd-vieux'), 'celui de la semaine dernière a quitté le carnet');
});
