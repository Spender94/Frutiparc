/*
 * LE COSTUME DE GROMELIN — un vrai frutiz derrière le ronchon (server.js,
 * « LE COSTUME » ; la page du porteur : public/loge/).
 *
 * Gromelin passe quatre fois par jour, de lui-même. Entre ses passages, un
 * joueur que l'admin autorise peut l'incarner au chat. Ce qu'on tient ici,
 * contre le vrai serveur (en mémoire) et de vraies connexions de chat :
 *
 *   · L'AUTORISATION : rien sans la clé maître de l'admin ; un joueur à qui
 *     le costume n'est pas confié ne voit rien et n'obtient rien ;
 *   · LE TICKET N'EST PAS UNE SESSION : il identifie une connexion de chat, et
 *     aucune route HTTP ne le connaît — Gromelin n'a toujours pas de compte
 *     où l'on se connecte ;
 *   · AU CHAT, IL EST GROMELIN : le salon le voit entrer et parler sous son
 *     nom ; un seul porteur à la fois ; ce qui agit sur un compte (bouille,
 *     salon privé, salon à créer) ou relève de la modération est refusé ;
 *   · LES DÉFIS À LA MAIN : /don dans une enveloppe à lui, avec un plafond
 *     par don, et jamais pour le porteur ; /bricole confie la quête de plus,
 *     une par joueur et par jour ; les points et les dés des animateurs ;
 *   · L'AUTOMATE ET LE PORTEUR SE CONJUGUENT : l'automate ne passe pas tant
 *     que le costume est porté, et sort si le porteur arrive en pleine
 *     visite ; le costume rendu, il repasse ;
 *   · LE JOURNAL dit qui était derrière ; le costume se rend seul quand la
 *     connexion ne revient pas, et l'admin peut le reprendre ;
 *   · LA LOGE (public/loge/), dans un vrai Chromium : fermée à qui n'a pas le
 *     costume ; le vestiaire, la scène, la parole, les outils, le rendu — et
 *     la carte de l'admin.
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
const PORT = 4421;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-admin-costume';
// (En tenue de Noël — NOEL_PNJ, cf. test/noelPnj.test.js — ses trois dernières couleurs teignent son bonnet.)
const BOUILLE = '0d00000100000000000m0Q0Q';
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

let proc = null, donnees = null, pret = false;
before(async () => {
  donnees = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-costume-'));
  proc = spawn(process.execPath, ['server.js'], {
    cwd: RACINE,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', CORRIDOR_ANCIEN_CLASSEMENT: '1', XMLSOCKET_PORT: String(PORT + 1), FRUTISCORE_PORT: String(PORT + 2),
      FRUTI_DATA_DIR: donnees, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000', ADMIN_KEY: CLE,
      // (le temps de grâce d'une connexion tombée, raccourci : on n'attend pas douze secondes)
      CHAT_GRACE_LIGHT_MS: '1500', CHAT_REJOIN_LIGHT_MS: '800',
    }),
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  for (let i = 0; i < 240 && !pret; i++) {
    try { pret = (await fetch(BASE + '/api/jeux-invites')).ok; } catch { /* pas encore */ }
    if (!pret) await attendre(250);
  }
});
after(() => {
  if (proc) proc.kill('SIGKILL');
  if (donnees) fs.rmSync(donnees, { recursive: true, force: true });
});

const json = (r) => r.json();
const poster = (chemin, corps, entetes) => fetch(BASE + chemin, { method: 'POST',
  headers: Object.assign({ 'Content-Type': 'application/json' }, entetes || {}), body: JSON.stringify(corps) });
const ADMIN = { 'x-admin-key': CLE };
const admin = (corps) => poster('/api/admin/costumes', Object.assign({ pnj: 'gromelin' }, corps), ADMIN).then(json);
const vueAdmin = async () => (await fetch(BASE + '/api/admin/costumes', { headers: ADMIN }).then(json)).costumes[0];
const etat = (sid) => fetch(BASE + '/api/costume/etat?sid=' + sid).then(json);
const endosser = (sid) => poster('/api/costume/endosser', { sid, pnj: 'gromelin' });
const rendre = (sid) => poster('/api/costume/rendre', { sid, pnj: 'gromelin' }).then(json);
const kikooz = async (sid) => (await fetch(BASE + '/api/light/kikooz?sid=' + sid).then(json)).solde;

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
  let tampon = '', ferme = false;
  ws.on('message', (d) => {
    tampon += d.toString('utf8');
    const bouts = tampon.split('\0');
    tampon = bouts.pop();
    for (const b of bouts) if (b.trim()) trames.push(b.trim());
  });
  ws.on('close', () => { ferme = true; });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  ws.send(`<k l="" s="${cle}" lc="1" la="fr" />\0`);
  const c = {
    nom, ws, trames,
    estFermee: () => ferme,
    envoyer: (xml) => ws.send(xml + '\0'),
    dire: (texte, salon) => ws.send(`<t g="${salon || 'pomme'}" t="m" p="">${texte}</t>\0`),
    // La première trame qui convient, parmi celles reçues depuis `depuis`.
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
  c.accuse = await c.attendre((t) => t.startsWith('<k'), 'la réponse à l’identification');
  return c;
}
const de = (qui, salon) => (t) => t.startsWith('<t ') && t.includes(`u="${qui}"`) && t.includes(`g="${salon || 'pomme'}"`);
const arrivee = (qui) => (t) => t.startsWith('<v ') && t.includes(`u="${qui}"`) && t.includes('g="pomme"');
const depart = (qui) => (t) => t.startsWith('<u ') && t.includes(`u="${qui}"`) && t.includes('g="pomme"');
const prive = (motif) => (t) => t.startsWith('<t ') && t.includes('u="admin"') && motif.test(t);

/** Le porteur entre en scène : un ticket, une connexion de chat, le salon. */
async function enScene(sid, nom) {
  const r = await endosser(sid);
  const j = await r.json();
  assert.strictEqual(r.status, 200, JSON.stringify(j));
  const c = await chat(nom || 'costume', j.ticket);
  assert.match(c.accuse, /^<k l="Gromelin" /, 'identifié sous le nom du personnage : ' + c.accuse);
  c.ticket = j.ticket;
  c.envoyer('<o g="pomme" />');
  await c.attendre((t) => t.startsWith('<o ') && t.includes('g="pomme"'), 'l’entrée au salon');
  return c;
}

function chromium() {
  for (const p of ['playwright', '/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright']) {
    try { return require(p).chromium; } catch { /* suivant */ }
  }
  return null;
}

let sidPorteur = '', sidDoublure = '', sidTemoin = '', sidPassant = '';
let temoin = null;

test('le costume se confie : clé maître pour l’admin, rien pour qui ne l’a pas reçu', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  sidPorteur = await inscrire('ronchonneur');
  sidDoublure = await inscrire('doublure');
  sidTemoin = await inscrire('temoin');
  sidPassant = await inscrire('passant');

  // L'admin : la clé maître, et rien d'autre.
  assert.strictEqual((await fetch(BASE + '/api/admin/costumes')).status, 403);
  assert.strictEqual((await poster('/api/admin/costumes', { pnj: 'gromelin', ajouter: 'passant' })).status, 403);
  let v = await vueAdmin();
  assert.deepStrictEqual([v.pnj, v.nom, v.porteurs, v.enveloppe, v.plafond, v.enCours], ['gromelin', 'Gromelin', [], 1000, 100, null]);

  // Sans autorisation : la loge est vide, et l'on n'endosse rien.
  assert.strictEqual((await fetch(BASE + '/api/costume/etat')).status, 401);
  assert.deepStrictEqual(await etat(sidPassant), { ok: true, costumes: [] });
  assert.strictEqual((await endosser(sidPassant)).status, 403);
  assert.strictEqual((await endosser('')).status, 401);

  // On ne confie le costume qu'à un vrai compte — pas à un inconnu, pas à un personnage.
  assert.strictEqual((await poster('/api/admin/costumes', { pnj: 'gromelin', ajouter: 'personne-de-ce-nom' }, ADMIN)).status, 400);
  assert.strictEqual((await poster('/api/admin/costumes', { pnj: 'gromelin', ajouter: 'gaspard' }, ADMIN)).status, 400);
  assert.strictEqual((await poster('/api/admin/costumes', { pnj: 'constructor', ajouter: 'passant' }, ADMIN)).status, 400);
  assert.ok((await admin({ ajouter: 'Ronchonneur' })).ok);
  v = (await admin({ ajouter: 'doublure' })).costume;
  assert.deepStrictEqual(v.porteurs.map((p) => p.pseudo), ['ronchonneur', 'doublure']);

  // La loge du porteur : le costume, l'enveloppe de la semaine, les bricoles, l'automate.
  const e = (await etat(sidPorteur)).costumes;
  assert.strictEqual(e.length, 1);
  assert.deepStrictEqual([e[0].pnj, e[0].nom, e[0].bouille, e[0].salon, e[0].porte], ['gromelin', 'Gromelin', BOUILLE, 'pomme', null]);
  assert.deepStrictEqual(e[0].enveloppe, { total: 1000, plafond: 100, reste: 1000, engage: 0 });
  assert.ok(e[0].bricoles.length >= 5 && e[0].bricoles.every((b) => /^grom-/.test(b.cle) && b.titre), 'les bricoles à confier');
  assert.strictEqual(e[0].automate.passages, 4);
  assert.ok(e[0].automate.prochain === null || /^\d\d:\d\d$/.test(e[0].automate.prochain));
  assert.deepStrictEqual(await etat(sidPassant), { ok: true, costumes: [] }, 'toujours rien pour les autres');
});

test('le ticket n’est pas une session : il ouvre le chat sous le nom de Gromelin, et aucune route du site', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const { ticket } = await (await endosser(sidPorteur)).json();
  assert.match(ticket, /^c[0-9a-f]{48}$/);
  // Aucune route HTTP ne le prend pour quelqu'un.
  assert.strictEqual((await fetch(BASE + '/api/costume/etat?sid=' + ticket)).status, 401);
  assert.strictEqual((await endosser(ticket)).status, 401);
  assert.strictEqual((await poster('/api/corridor/partie', { sid: ticket }).then(json)).error, 'session');
  const k = await fetch(BASE + '/api/light/kikooz?sid=' + ticket);
  assert.ok(k.status === 401 || (await k.json()).ok === false, 'pas de porte-monnaie derrière un ticket');
  // Et le compte de Gromelin n'a toujours pas de mot de passe où se connecter.
  for (const password of ['', ticket, 'gromelin']) {
    assert.strictEqual((await poster('/api/auth/login', { username: 'gromelin', password })).status, 401);
  }
  // Un ticket inventé n'identifie personne.
  const faux = await chat('faux', 'c' + '0'.repeat(48));
  assert.match(faux.accuse, /^<k k="401"/);
  faux.fermer();
});

test('au chat, il EST Gromelin : le salon le voit entrer et parler ; un seul porteur ; rien qui touche à un compte', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  temoin = await chat('temoin', sidTemoin);
  temoin.envoyer('<o g="pomme" />');
  await temoin.attendre((x) => x.startsWith('<o ') && x.includes('g="pomme"'), 'son entrée au salon');

  const g = await enScene(sidPorteur);
  await temoin.attendre(arrivee('Gromelin'), 'l’arrivée de Gromelin au salon');
  g.dire('Grumpf. Encore du monde ici ?');
  const ligne = await temoin.attendre(de('Gromelin'), 'la ligne de Gromelin');
  assert.match(ligne, />Grumpf\. Encore du monde ici \?<\/t>$/);
  assert.ok(!/ronchonneur/i.test(temoin.trames.join(' ')), 'rien, au salon, ne dit qui est derrière');

  // Côté loge et côté admin : il est porté — par moi, ou par un autre.
  assert.strictEqual((await etat(sidPorteur)).costumes[0].porte, 'moi');
  assert.strictEqual((await etat(sidDoublure)).costumes[0].porte, 'autre');
  const r = await endosser(sidDoublure);
  assert.deepStrictEqual([r.status, (await r.json()).error], [409, 'porte']);
  const v = await vueAdmin();
  assert.deepStrictEqual([v.enCours.porteur, v.enCours.salons, v.enCours.messages], ['ronchonneur', ['pomme'], 1]);

  // Ce qui agit sur un COMPTE est avalé : sa bouille ne bouge pas.
  g.envoyer('<ae f="0a0000000000000000000000" />');
  g.envoyer('<af s="1" />');
  // Un salon privé, un salon à créer : non.
  let n = g.trames.length;
  g.envoyer('<o g="pm_gromelin_temoin" />');
  await g.attendre((x) => /^<a k="403"/.test(x), 'le refus du salon privé', 6000, n);
  n = g.trames.length;
  g.envoyer('<o g="salonneuf" />');
  await g.attendre((x) => /^<a k="403"/.test(x), 'le refus du salon à créer', 6000, n);
  // La modération, le mot à l'oreille, le sujet du salon, le cri : pas sous le costume.
  for (const commande of ['/kick temoin', '/! temoin psst', '/sujet Chez Gromelin', '/donne 10 temoin', '/status away', '/invite temoin']) {
    n = g.trames.length;
    g.dire(commande);
    await g.attendre(prive(/n’existe pas sous le costume/), 'le refus de ' + commande, 6000, n);
  }
  n = g.trames.length;
  g.envoyer('<t g="pomme" t="w" p="">TOUS DEHORS</t>');
  await g.attendre(prive(/on parle — rien d’autre/), 'le refus du cri', 6000, n);
  await attendre(300);
  assert.strictEqual((await etat(sidPorteur)).costumes[0].bouille, BOUILLE, 'la bouille de Gromelin n’a pas changé');
  assert.ok(!temoin.trames.some((x) => /TOUS DEHORS|psst|Chez Gromelin/.test(x)), 'rien de tout cela n’est arrivé au salon');
  const salons = await fetch(BASE + '/api/admin/costumes', { headers: ADMIN }).then(json);
  assert.deepStrictEqual(salons.costumes[0].enCours.salons, ['pomme'], 'il n’est entré nulle part ailleurs');

  // Redevenir quelqu'un d'autre sur cette connexion : non plus.
  n = g.trames.length;
  g.envoyer(`<k l="" s="${sidPorteur}" lc="1" />`);
  await g.attendre((x) => /^<k k="401"/.test(x), 'le refus de changer d’identité', 6000, n);
  g.dire('Je suis toujours là.');
  await temoin.attendre((x) => de('Gromelin')(x) && x.includes('toujours là'), 'il parle encore sous son nom');
  temoin.costume = g;
});

test('les défis à la main : /don dans son enveloppe (plafonné, jamais pour soi), /bricole, les points et les dés', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const g = temoin.costume;
  const avant = await kikooz(sidTemoin);

  // Un don : l'annonce au salon, les kikooz chez le gagnant, l'enveloppe entamée.
  let n = temoin.trames.length;
  g.dire('/don temoin 30');
  const annonce = await temoin.attendre((x) => de('Gromelin')(x) && /offre 30 kikooz à temoin/i.test(x), 'l’annonce du don', 6000, n);
  assert.match(annonce, / t="c" /, 'dans le bleu des animations');
  assert.strictEqual(await kikooz(sidTemoin), avant + 30);
  assert.deepStrictEqual((await etat(sidPorteur)).costumes[0].enveloppe, { total: 1000, plafond: 100, reste: 970, engage: 0 });

  // Le plafond par don ; rien pour le compte du porteur.
  n = g.trames.length;
  g.dire('/don temoin 101');
  await g.attendre(prive(/Pas plus de 100 kikooz par don/), 'le plafond par don', 6000, n);
  n = g.trames.length;
  g.dire('/don ronchonneur 10');
  await g.attendre(prive(/Pas à toi-même/), 'rien pour soi', 6000, n);
  assert.strictEqual(await kikooz(sidTemoin), avant + 30);

  // L'enveloppe de la semaine se règle dans l'admin : 50, dont 30 déjà versés.
  assert.strictEqual((await admin({ enveloppe: 50, plafond: 40 })).costume.semaine.reste, 20);
  n = g.trames.length;
  g.dire('/don temoin 30');
  await g.attendre(prive(/Quota hebdo dépassé : il te reste 20 kikooz/), 'l’enveloppe épuisée', 6000, n);
  g.dire('/don temoin 20');
  await temoin.attendre((x) => /offre 20 kikooz à temoin/i.test(x), 'le dernier don de la semaine');
  assert.strictEqual(await kikooz(sidTemoin), avant + 50);
  assert.strictEqual((await admin({ enveloppe: '', plafond: '' })).costume.enveloppe, 1000, 'vide : la valeur d’origine');

  // /aide dit ce qu'on peut faire sous le costume.
  n = g.trames.length;
  g.dire('/aide');
  const aide = await g.attendre(prive(/Sous le costume/), 'l’aide du costume', 6000, n);
  for (const mot of ['/don pseudo montant', '/bricole pseudo', '/point pseudo', '/d6']) assert.ok(aide.includes(mot), mot);

  // LA BRICOLE : la quête de plus, donnée à la main. Les quêtes doivent être ouvertes.
  const q = await poster('/api/admin/quetes', { ouverture: 'tous', mode: 'individuelles' }, ADMIN).then(json);
  assert.ok(q.ok, JSON.stringify(q));
  n = g.trames.length;
  g.dire('/bricole');
  const liste = await g.attendre(prive(/grom-salons/), 'la liste des bricoles', 6000, n);
  assert.match(liste, /Papote dans les salons : cinq messages/);
  n = g.trames.length;
  g.dire('/bricole temoin pas-une-bricole');
  await g.attendre(prive(/Bricole inconnue/), 'la clé inconnue', 6000, n);
  n = g.trames.length;
  g.dire('/bricole passant');
  await g.attendre(prive(/n’est pas dans ce salon/), 'un absent', 6000, n);

  n = temoin.trames.length;
  g.dire('/bricole temoin grom-salons');
  const confie = await temoin.attendre((x) => de('Gromelin')(x) && /une bricole pour toi/.test(x), 'la bricole, dite au salon', 6000, n);
  assert.match(confie, /Papote dans les salons : cinq messages/);
  assert.match(confie, / mn="temoin"/i, 'la ligne s’adresse à lui : son onglet clignote');
  assert.match(confie, /\d+ kikooz si c'est fait avant dimanche minuit/);
  // Elle est dans son carnet, comme celles de l'automate — et c'est une par jour.
  const carnet = await fetch(BASE + '/api/quetes/etat?sid=' + sidTemoin).then(json);
  const b = (carnet.quetes || []).find((x) => x.gromelin);
  assert.ok(b && /Papote dans les salons/.test(b.titre) && !b.fait, 'la bricole au carnet : ' + JSON.stringify(carnet).slice(0, 300));
  n = g.trames.length;
  g.dire('/bricole temoin');
  await g.attendre(prive(/a déjà eu sa bricole aujourd’hui/), 'une seule par jour', 6000, n);

  // Rien pour soi non plus : le porteur, présent au salon sous son propre nom.
  const moi = await chat('ronchonneur', sidPorteur);
  moi.envoyer('<o g="pomme" />');
  await temoin.attendre(arrivee('ronchonneur'), 'le porteur, sous son nom');
  n = g.trames.length;
  g.dire('/bricole ronchonneur');
  await g.attendre(prive(/Pas à toi-même/), 'pas de bricole pour soi', 6000, n);
  moi.fermer();

  // Le jeu des points et les dés des animateurs.
  n = temoin.trames.length;
  g.dire('/point temoin 2');
  await temoin.attendre((x) => x.startsWith('<t ') && x.includes('t="c"') && /temoin/i.test(x) && /2/.test(x), 'les points', 6000, n);
  n = temoin.trames.length;
  g.dire('/d6');
  await temoin.attendre((x) => x.startsWith('<t ') && /Gromelin/.test(x) && /[1-6]/.test(x), 'le dé', 6000, n);

  // LE JOURNAL (clé maître) dit qui était derrière, et quoi.
  const v = await vueAdmin();
  const types = v.journal.map((j) => j.type);
  for (const type of ['autorise', 'endosse', 'don', 'bricole']) assert.ok(types.includes(type), type + ' au journal : ' + types.join(','));
  const don = v.journal.filter((j) => j.type === 'don').pop();
  assert.deepStrictEqual([don.porteur, don.cible, don.montant, don.salon], ['ronchonneur', 'temoin', 30, 'pomme']);
  const bricole = v.journal.find((j) => j.type === 'bricole');
  assert.deepStrictEqual([bricole.porteur, bricole.cible, bricole.titre], ['ronchonneur', 'temoin', 'Papote dans les salons : cinq messages']);
  assert.deepStrictEqual([v.semaine.donne, v.semaine.reste], [50, 950]);
});

test('l’automate et le porteur se conjuguent : pas de passage tant que le costume est porté ; rendu, Gromelin repasse', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const g = temoin.costume;
  // Porté : « faire passer Gromelin » ne fait rien, et le dit.
  let r = await poster('/api/admin/quetes/gromelin', {}, { 'x-admin-key': CLE });
  assert.deepStrictEqual([r.status, (await r.json()).error], [409, 'costume']);

  // Le porteur rend le costume : Gromelin sort du salon tout de suite, sa connexion tombe, son ticket ne vaut plus rien.
  let n = temoin.trames.length;
  assert.deepStrictEqual(await rendre(sidPorteur), { ok: true, rendu: true });
  await temoin.attendre(depart('Gromelin'), 'la sortie de Gromelin', 6000, n);
  for (let i = 0; i < 50 && !g.estFermee(); i++) await attendre(40);
  assert.ok(g.estFermee(), 'la connexion costumée est fermée');
  const revenant = await chat('revenant', g.ticket);
  assert.match(revenant.accuse, /^<k k="401"/, 'le ticket rendu n’identifie plus personne');
  revenant.fermer();
  assert.strictEqual((await etat(sidPorteur)).costumes[0].porte, null);
  assert.deepStrictEqual(await rendre(sidPorteur), { ok: true, rendu: false });
  let v = await vueAdmin();
  assert.strictEqual(v.enCours, null);
  const rendu = v.journal.find((j) => j.type === 'rendu');
  assert.deepStrictEqual([rendu.porteur, rendu.motif, rendu.messages], ['ronchonneur', 'rendu', 2]);

  // L'automate reprend : il entre au salon de lui-même et ronchonne (« Grumpf », avec ou sans bricole à confier).
  n = temoin.trames.length;
  r = await poster('/api/admin/quetes/gromelin', {}, { 'x-admin-key': CLE });
  assert.notStrictEqual(r.status, 409);
  await temoin.attendre(arrivee('Gromelin'), 'l’automate entre au salon', 6000, n);
  await temoin.attendre((x) => de('Gromelin')(x) && />Grumpf\.?<\/t>$/.test(x), 'sa première réplique', 8000, n);

  // Le porteur arrive EN PLEINE VISITE : l'automate sort, et se tait — c'est le porteur qui entre.
  n = temoin.trames.length;
  const g2 = await enScene(sidDoublure, 'doublure');
  await temoin.attendre(depart('Gromelin'), 'l’automate sort', 6000, n);
  await temoin.attendre(arrivee('Gromelin'), 'le porteur entre', 6000, n);
  g2.dire('Me revoilà. En personne.');
  await temoin.attendre((x) => de('Gromelin')(x) && x.includes('En personne'), 'sa ligne', 6000, n);
  const apres = temoin.trames.length;
  await attendre(6500);          // les répliques de l'automate tombaient toutes les 2,5 à 5 secondes
  assert.deepStrictEqual(temoin.trames.slice(apres).filter(de('Gromelin')), [], 'l’automate ne finit pas sa tirade par-dessus le porteur');
  assert.ok(!temoin.trames.slice(apres).some(depart('Gromelin')), 'et sa sortie différée ne met pas le porteur dehors');
  temoin.costume = g2;
});

test('le costume se rend seul quand la connexion ne revient pas ; l’admin peut le reprendre, ou retirer l’autorisation', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const g = temoin.costume;
  // La page se recharge : le MÊME porteur reprend un ticket, sa séance continue, l'ancienne connexion tombe.
  const g2 = await enScene(sidDoublure, 'doublure-2');
  for (let i = 0; i < 50 && !g.estFermee(); i++) await attendre(40);
  assert.ok(g.estFermee(), 'l’ancienne connexion du même porteur est fermée');
  let v = await vueAdmin();
  assert.deepStrictEqual([v.enCours.porteur, v.journal.filter((j) => j.type === 'endosse').length], ['doublure', 2], 'la même séance : pas de nouvelle prise au journal');
  await attendre(2800);            // passé le temps de grâce de l'ancienne connexion
  assert.deepStrictEqual((await vueAdmin()).enCours.salons, ['pomme'], 'il est toujours au salon');

  // La connexion tombe pour de bon : passé le temps de grâce, le costume est rendu et Gromelin sort.
  let n = temoin.trames.length;
  g2.fermer();
  await temoin.attendre(depart('Gromelin'), 'la sortie de Gromelin, faute de connexion', 8000, n);
  v = await vueAdmin();
  assert.strictEqual(v.enCours, null);
  assert.deepStrictEqual([v.journal[0].type, v.journal[0].motif, v.journal[0].porteur], ['rendu', 'parti', 'doublure']);

  // L'admin reprend le costume en pleine séance.
  let g3 = await enScene(sidPorteur);
  n = temoin.trames.length;
  assert.strictEqual((await admin({ reprendre: true })).costume.enCours, null);
  await temoin.attendre(depart('Gromelin'), 'la sortie de Gromelin, repris par l’admin', 6000, n);
  assert.strictEqual((await vueAdmin()).journal[0].motif, 'repris');

  // Retirer l'autorisation : la séance tombe avec, et la loge se vide.
  g3 = await enScene(sidPorteur);
  n = temoin.trames.length;
  v = (await admin({ retirer: 'ronchonneur' })).costume;
  assert.deepStrictEqual([v.porteurs.map((p) => p.pseudo), v.enCours], [['doublure'], null]);
  await temoin.attendre(depart('Gromelin'), 'la sortie de Gromelin, autorisation retirée', 6000, n);
  assert.deepStrictEqual(await etat(sidPorteur), { ok: true, costumes: [] });
  assert.strictEqual((await endosser(sidPorteur)).status, 403);
  const tard = await chat('tard', g3.ticket);
  assert.match(tard.accuse, /^<k k="401"/);
  tard.fermer();

  // Ce qui est réglé se relit après un redémarrage : c'est écrit.
  const ecrit = JSON.parse(fs.readFileSync(path.join(donnees, 'costumes.json'), 'utf8'));
  assert.deepStrictEqual(ecrit.gromelin.porteurs, ['doublure']);
  assert.ok(ecrit.gromelin.journal.length >= 8);
  temoin.fermer();
});

test('la loge, dans un navigateur : fermée sans costume ; le vestiaire, la scène, la parole, les outils, le rendu ; la carte de l’admin', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const c = chromium();
  let navigateur = null;
  if (c) { try { navigateur = await c.launch(); } catch { navigateur = null; } }
  if (!navigateur) return t.skip('Chromium absent');
  try {
    const sidMeneur = await inscrire('meneur');
    const sidPublic = await inscrire('spectateur');
    const erreurs = [];
    // La loge s'ouvre avec la session du light, relue dans le stockage du navigateur.
    const contexte = await navigateur.newContext({ viewport: { width: 1000, height: 820 }, locale: 'fr-FR' });
    await contexte.addInitScript(([sid]) => { try { localStorage.setItem('fp_light_session', JSON.stringify({ sid, user: 'meneur' })); } catch (e) { /* sans stockage */ } }, [sidMeneur]);
    const page = await contexte.newPage();
    page.on('pageerror', (e) => erreurs.push(e.message));
    const requetes = [];
    page.on('request', (r) => requetes.push(r.url().replace(`http://127.0.0.1:${PORT}`, '')));
    await page.goto(BASE + '/loge/');
    await page.waitForSelector('#porte:not([hidden])');
    assert.match(await page.textContent('#porte-texte'), /Aucun costume ne t’a été confié/);
    assert.ok(await page.isHidden('#vestiaire') && await page.isHidden('#scene'));

    // Le costume confié : le vestiaire dit l'enveloppe et l'automate.
    assert.ok((await admin({ ajouter: 'meneur' })).ok);
    await page.reload();
    await page.waitForSelector('#vestiaire:not([hidden])');
    assert.match(await page.textContent('#v-nom'), /Le costume de Gromelin/);
    assert.match(await page.textContent('#v-enveloppe'), /Il reste \d+ kikooz à verser cette semaine, sur 1000 — 100 au plus par don\./);
    assert.match(await page.textContent('#v-automate'), /4 fois par jour.*l’automate ne vient pas/);

    // Un spectateur au salon, par une vraie connexion de chat.
    const spectateur = await chat('spectateur', sidPublic);
    spectateur.envoyer('<o g="pomme" />');
    await spectateur.attendre((x) => x.startsWith('<o ') && x.includes('g="pomme"'), 'son entrée au salon');

    // Il endosse : la scène, le salon des animations, les présents.
    await page.click('#endosser');
    await page.waitForSelector('#scene:not([hidden])');
    await spectateur.attendre(arrivee('Gromelin'), 'Gromelin entre au salon');
    await page.waitForFunction(() => window.__loge.etat().presents.includes('spectateur'), null, { timeout: 10000 });
    assert.strictEqual(await page.textContent('#s-nom'), 'Gromelin');
    assert.strictEqual(await page.inputValue('#salon'), 'pomme');
    assert.ok((await page.$$eval('#presents button', (l) => l.map((b) => b.textContent))).includes('spectateur'));
    // Le ticket ne traîne ni dans l'adresse, ni dans le stockage, ni dans une requête.
    assert.ok(!/c[0-9a-f]{48}/.test(page.url() + ' ' + requetes.join(' ')), 'le ticket ne passe par aucune adresse');
    assert.ok(!/c[0-9a-f]{48}/.test(await page.evaluate(() => JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(Object.assign({}, sessionStorage)))), 'ni par le stockage');

    // Il parle ; le salon l'entend sous le nom de Gromelin.
    await page.fill('#texte', 'Grumpf. Qui veut une corvée ?');
    await page.press('#texte', 'Enter');
    await spectateur.attendre((x) => de('Gromelin')(x) && x.includes('Qui veut une corvée'), 'sa ligne au salon');
    await page.waitForFunction(() => [...document.querySelectorAll('#fil .moi')].some((l) => /Qui veut une corvée/.test(l.textContent)));
    // Le spectateur l'appelle : la ligne est surlignée dans son fil.
    spectateur.dire('Moi, Gromelin !');
    await page.waitForFunction(() => [...document.querySelectorAll('#fil .appel')].some((l) => /Moi, Gromelin/.test(l.textContent)));

    // Les outils : un pseudo touché se pose dans les champs ; verser ; un grognement tout prêt.
    await page.click('#presents button:has-text("spectateur")');
    assert.deepStrictEqual(await page.$$eval('#don-qui, #bricole-qui, #point-qui', (l) => l.map((x) => x.value)), ['spectateur', 'spectateur', 'spectateur']);
    const avant = await kikooz(sidPublic);
    await page.fill('#don-combien', '15');
    await page.click('#o-don button');
    await spectateur.attendre((x) => /offre 15 kikooz à spectateur/i.test(x), 'l’annonce du don');
    assert.strictEqual(await kikooz(sidPublic), avant + 15);
    await page.waitForFunction(() => /Il reste \d+ kikooz/.test(document.querySelector('#s-enveloppe').textContent) && [...document.querySelectorAll('#fil .anim')].length >= 1);
    await page.click('#grognements button:has-text("Du balai")');
    await spectateur.attendre((x) => de('Gromelin')(x) && x.includes('Du balai'), 'le grognement');
    await page.click('[data-commande="/d6"]');
    await spectateur.attendre((x) => x.startsWith('<t ') && /lance un dé/.test(x), 'le dé');

    // La carte de l'admin : qui le porte, qui peut le porter, le journal.
    const pageAdmin = await (await navigateur.newContext({ viewport: { width: 1200, height: 900 }, locale: 'fr-FR' })).newPage();
    pageAdmin.on('pageerror', (e) => erreurs.push('admin : ' + e.message));
    await pageAdmin.goto(BASE + '/admin.html');
    await pageAdmin.fill('#adminKey', CLE);
    await pageAdmin.evaluate(() => window.switchTab('quetes'));
    await pageAdmin.waitForFunction(() => /Porté par meneur/.test(document.querySelector('#costumes-admin').textContent), null, { timeout: 10000 });
    const carte = (await pageAdmin.textContent('#costumes-admin')).replace(/\s+/g, ' ');
    assert.match(carte, /Qui peut le porter : .*meneur/);
    assert.match(carte, /meneur verse 15 kikooz à spectateur \(salon pomme\)/);
    assert.match(carte, /meneur endosse le costume/);

    // Il rend le costume : Gromelin sort, la loge revient au vestiaire.
    const n = spectateur.trames.length;
    await page.click('#rendre');
    await spectateur.attendre(depart('Gromelin'), 'la sortie de Gromelin', 6000, n);
    await page.waitForSelector('#vestiaire:not([hidden])');
    assert.match(await page.textContent('#v-etat'), /Il est au vestiaire/);
    // L'admin retire l'autorisation : au rechargement, la porte est fermée.
    assert.ok((await admin({ retirer: 'meneur' })).ok);
    await page.reload();
    await page.waitForSelector('#porte:not([hidden])');
    assert.deepStrictEqual(erreurs, []);
    spectateur.fermer();
  } finally {
    await navigateur.close().catch(() => {});
  }
});

test('au bureau : le menu de l’onglet Bureau gagne une entrée « Gromelin » pour qui a le costume — et pour lui seul ; elle ouvre la loge', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const c = chromium();
  let navigateur = null;
  if (c) { try { navigateur = await c.launch(); } catch { navigateur = null; } }
  if (!navigateur) return t.skip('Chromium absent');
  try {
    const sidCostumier = await inscrire('costumier');
    const sidBadaud = await inscrire('badaud');
    // (une bouille posée : sans elle, l'éditeur s'ouvre par-dessus le bureau)
    for (const sid of [sidCostumier, sidBadaud]) await fetch(BASE + '/do/eb?sid=' + sid + '&b=' + encodeURIComponent('00030507020f0m09020t0a00'));
    assert.ok((await admin({ ajouter: 'costumier' })).ok);

    // Le profil du light dit les costumes confiés — et n'en dit rien aux autres.
    const profil = (sid) => fetch(BASE + '/api/light/profile?sid=' + sid).then(json);
    assert.deepStrictEqual((await profil(sidCostumier)).costumes, [{ pnj: 'gromelin', nom: 'Gromelin' }]);
    assert.ok(!('costumes' in (await profil(sidBadaud))), 'rien dans le profil de qui n’a pas le costume');

    const erreurs = [];
    // Le bureau du light, en grand écran ; puis le menu de l'onglet Bureau (l'index 0 est en bas).
    async function bureau(sid) {
      const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 860 }, locale: 'fr-FR' });
      const page = await contexte.newPage();
      page.on('pageerror', (e) => erreurs.push(e.message));
      await page.goto(BASE + '/light?sid=' + sid);
      await page.waitForFunction(() => window.BureauFrutiz && BureauFrutiz.actif() && !document.getElementById('fb-chargement')
        && window.state && window.state.costumes !== undefined && document.querySelector('.fb-onglet[data-slot="bureau"] .fb-onglet-ico'), null, { timeout: 40000 });
      // (le profil est lu : on attend que la liste des costumes soit celle du serveur)
      await page.waitForFunction(async () => {
        const d = await (await fetch('/api/light/profile?sid=' + encodeURIComponent(window.state.sid))).json();
        return (d.costumes || []).length === (window.state.costumes || []).length;
      }, null, { timeout: 15000 });
      await page.click('.fb-onglet[data-slot="bureau"] .fb-onglet-ico');
      await page.waitForSelector('.ot-menu button');
      return { contexte, page, menu: await page.$$eval('.ot-menu button', (l) => l.map((b) => b.textContent)) };
    }
    const b = await bureau(sidBadaud);
    assert.deepStrictEqual(b.menu, ['Se déconnecter', 'Mode Flash', 'Mode rapide', 'Recherche'], 'les quatre entrées de tout le monde');
    await b.contexte.close();

    const a = await bureau(sidCostumier);
    assert.deepStrictEqual(a.menu, ['Se déconnecter', 'Mode Flash', 'Mode rapide', 'Recherche', 'Gromelin'], 'une entrée de plus, tout en haut');
    // L'entrée tient dans la plaque du menu, au-dessus de « Recherche ».
    const places = await a.page.$$eval('.ot-menu button', (l) => l.map((x) => Math.round(x.getBoundingClientRect().top)));
    assert.ok(places[4] < places[3] && places[3] - places[4] === places[2] - places[3], 'posée comme les autres, un cran plus haut : ' + places.join(','));
    // Elle ouvre la loge dans sa fenêtre ; le bureau reste où il est, et rien ne passe par l'adresse.
    const [loge] = await Promise.all([a.contexte.waitForEvent('page'), a.page.click('.ot-menu button:has-text("Gromelin")')]);
    await loge.waitForSelector('#vestiaire:not([hidden])', { timeout: 15000 });
    assert.strictEqual(new URL(loge.url()).pathname + new URL(loge.url()).search, '/loge/');
    assert.match(await loge.textContent('#v-nom'), /Le costume de Gromelin/);
    assert.match(a.page.url(), /\/light/);
    await a.contexte.close();
    assert.ok((await admin({ retirer: 'costumier' })).ok);
    assert.ok(!('costumes' in (await profil(sidCostumier))), 'l’autorisation retirée, l’entrée disparaît au prochain profil');
    assert.deepStrictEqual(erreurs, []);
  } finally {
    await navigateur.close().catch(() => {});
  }
});
