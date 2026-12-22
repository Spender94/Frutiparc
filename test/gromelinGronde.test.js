/*
 * GROMELIN GRONDE — un mot interdit dans un salon public (server.js,
 * `gromelinGronde`). Contre le vrai serveur, en mémoire :
 *   · il entre, gronde le fautif par son nom, le salon apprend la totoche,
 *     puis il s'en va ; la ligne fautive n'est jamais montrée ;
 *   · déjà là, il n'entre pas une seconde fois ;
 *   · ni en discussion privée, ni pour un message `/!` : la totoche tombe,
 *     mais sans lui ;
 *   · joué par une vraie personne, ses phrases sortent quand même, et on ne
 *     la fait pas quitter le salon.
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
const PORT = 4431;
const BASE = `http://127.0.0.1:${PORT}`;
const CLE = 'cle-admin-gronde';
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

let journal = '';
let proc = null, donnees = null, pret = false;
before(async () => {
  donnees = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-gronde-'));
  proc = spawn(process.execPath, ['server.js'], {
    cwd: RACINE,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', XMLSOCKET_PORT: String(PORT + 1), FRUTISCORE_PORT: String(PORT + 2),
      FRUTI_DATA_DIR: donnees, REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000', ADMIN_KEY: CLE,
      // (le temps de grâce d'une connexion tombée, raccourci : on n'attend pas douze secondes)
      CHAT_GRACE_LIGHT_MS: '1500', CHAT_REJOIN_LIGHT_MS: '800',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const f of [proc.stdout, proc.stderr]) f.on('data', (d) => { journal += d; });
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
const endosser = (sid) => poster('/api/costume/endosser', { sid, pnj: 'gromelin' });

async function inscrire(pseudo) {
  const corps = { username: pseudo, password: 'secret123' };
  await poster('/api/auth/register', corps);
  const j = await poster('/api/auth/login', corps).then(json);
  assert.ok(j.sid, 'session ouverte pour ' + pseudo);
  return j.sid;
}

/** Une connexion de chat : identifiée par un sid de session… ou par un ticket de costume. */
async function chat(nom, cle, langue = 'fr') {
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
  ws.send(`<k l="" s="${cle}" lc="1" la="${langue}" />\0`);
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


const DEBUT = 'Gromelin: Grumpf! Que lis-je ?!<';
const PHRASE = (nom) => `<font color="#C10000"><b>Gromelin: ${nom}, va réfléchir 10 minutes à ce que tu viens de dire ! Que je ne t'y reprenne plus !</b></font>`;
const clair = (t) => t.replace(/&apos;|&#39;/g, "'");
// Le rouge gras d'un « !message » : `st="r"`, et l'auteur dans `au`.
const cri = (t) => t.startsWith('<t ') && t.includes('g="pomme"') && t.includes('st="r"') && t.includes('au="Gromelin"');
const gronde = (nom) => (t) => cri(t) && clair(t).includes(PHRASE(nom));
const totoche = (nom) => (t) => t.includes(`${nom} a été totoché`);
async function auSalon(pseudo, salon = 'pomme') {
  const c = await chat(pseudo, await inscrire(pseudo));
  c.envoyer(`<o g="${salon}" />`);
  await c.attendre((t) => t.startsWith('<o ') && t.includes(`g="${salon}"`), 'l’entrée au salon');
  return c;
}
let temoin = null;

test('il entre, gronde, la totoche est annoncée, il repart', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  temoin = await auSalon('temoin');
  const [un, deux] = [await auSalon('fautif'), await auSalon('second')];
  let n = temoin.trames.length;
  un.dire('quelle PÉTASSE');
  await temoin.attendre(totoche('fautif'), 'l’annonce', 6000, n);
  // Pendant qu'il est là, un deuxième.
  deux.dire('salope');
  await temoin.attendre(gronde('second'), 'la seconde gronderie', 6000, n);
  await temoin.attendre(depart('Gromelin'), 'sa sortie', 12000, n);
  const vues = temoin.trames.slice(n);
  const rang = (p) => vues.findIndex(p);
  assert.ok(rang(arrivee('Gromelin')) < rang(gronde('fautif')), 'il entre avant de parler');
  assert.ok(rang((x) => cri(x) && x.includes(DEBUT)) >= 0 && rang((x) => cri(x) && x.includes(DEBUT)) < rang(gronde('fautif')), 'deux cris, dans l’ordre');
  assert.ok(rang(gronde('fautif')) < rang(totoche('fautif')), 'il parle avant l’annonce');
  assert.ok(rang(gronde('second')) < rang(depart('Gromelin')), 'il reste pour le second');
  assert.equal(vues.filter(arrivee('Gromelin')).length, 1, 'une seule entrée');
  assert.equal(vues.filter(depart('Gromelin')).length, 1, 'une seule sortie');
  assert.ok(!vues.some((x) => /p[ée]tasse|salope/i.test(x)), 'la ligne fautive ne se lit pas');
  // Le fautif est bien muet.
  n = temoin.trames.length;
  un.dire('je peux encore parler');
  await attendre(500);
  assert.ok(!temoin.trames.slice(n).some((x) => x.includes('encore parler')));
});

test('en anglais, le direct et l’historique se disent dans sa langue', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const c = await chat('anglais', await inscrire('anglais'), 'en');
  c.envoyer('<o g="pomme" />');
  await c.attendre((x) => x.startsWith('<o ') && x.includes('g="pomme"'), 'l’entrée au salon');
  const parleur = await auSalon('parleur');
  parleur.dire('salope');
  await c.attendre((x) => cri(x) && x.includes('parleur, go and spend 10 minutes'), 'le direct');
  await c.attendre((x) => cri(x) && x.includes('Gromelin: Grumpf! What am I reading?!'), 'le premier cri');
  await temoin.attendre(depart('Gromelin'), 'sa sortie', 12000, temoin.trames.length);
  assert.doesNotMatch(journal, /non rejouable dans le moule : gromelin\.totoche/);
  c.fermer(); parleur.fermer();
});

test('en privé et pour un « /! », la totoche tombe sans Gromelin', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const [prive, souffleur] = [await auSalon('prive'), await auSalon('souffleur')];
  prive.envoyer('<o g="pm_prive_temoin" />');
  await prive.attendre((x) => x.startsWith('<o ') && x.includes('pm_prive_temoin'), 'la discussion privée');
  const n = temoin.trames.length, np = prive.trames.length;
  prive.dire('salope', 'pm_prive_temoin');
  souffleur.dire('/! temoin salope');
  await prive.attendre(totoche('prive'), 'l’annonce en privé', 4000, np);
  await temoin.attendre(totoche('souffleur'), 'l’annonce au salon', 4000, n);
  await attendre(3500);
  assert.ok(![...temoin.trames.slice(n), ...prive.trames.slice(np)].some((x) => /\ba?u="Gromelin"/.test(x)));
});

test('joué par une vraie personne : les phrases sortent, et elle reste au salon', async (t) => {
  if (!pret) return t.skip('le serveur ne répond pas');
  const sid = await inscrire('porteur');
  await admin({ ajouter: 'porteur' });
  const j = await (await endosser(sid)).json();
  const g = await chat('costume', j.ticket);
  g.envoyer('<o g="pomme" />');
  await temoin.attendre(arrivee('Gromelin'), 'le porteur entre', 6000, 0);
  const troisieme = await auSalon('troisieme');
  const n = temoin.trames.length;
  troisieme.dire('salope');
  await temoin.attendre(totoche('troisieme'), 'l’annonce', 6000, n);
  await attendre(8500);
  const vues = temoin.trames.slice(n);
  assert.equal(vues.filter(cri).length, 2, 'les deux cris');
  assert.ok(vues.some(gronde('troisieme')));
  assert.ok(!vues.some((x) => arrivee('Gromelin')(x) || depart('Gromelin')(x)), 'ni entrée ni sortie');
  // Le porteur parti, l'automate vient gronder ; le porteur revient en pleine
  // gronderie : la seconde phrase sort, et la sortie prévue ne le met pas dehors.
  let m = temoin.trames.length;
  await poster('/api/costume/rendre', { sid, pnj: 'gromelin' });
  await temoin.attendre(depart('Gromelin'), 'le porteur sort', 6000, m);
  const quatrieme = await auSalon('quatrieme');
  m = temoin.trames.length;
  quatrieme.dire('salope');
  await temoin.attendre((x) => cri(x) && x.includes(DEBUT), 'le premier cri', 4000, m);
  const g2 = await chat('costume-2', (await (await endosser(sid)).json()).ticket);
  g2.envoyer('<o g="pomme" />');
  await g2.attendre((x) => x.startsWith('<o ') && x.includes('g="pomme"'), 'le porteur revient');
  await temoin.attendre(gronde('quatrieme'), 'le second cri', 5000, m);
  await temoin.attendre(totoche('quatrieme'), 'l’annonce', 5000, m);
  m = temoin.trames.length;
  await attendre(8500);
  assert.ok(!temoin.trames.slice(m).some(depart('Gromelin')), 'la vraie personne reste au salon');
  g2.dire('Grumpf, c’est moi.');
  await temoin.attendre((x) => de('Gromelin')(x) && x.includes('c’est moi'), 'il parle toujours', 4000, m);
  for (const c of [quatrieme, g2]) c.fermer();
  for (const c of [temoin, troisieme, g]) c.fermer();
});

test('connecté directement sur le compte Gromelin, on n’est pas sorti du salon non plus', () => {
  const srv = fs.readFileSync(path.join(RACINE, 'server.js'), 'utf8');
  const src = /function npcLeave\(npc\) \{[\s\S]*?\n\}/.exec(srv)[0];
  const essai = (salons) => {
    const npcChannel = { gromelin: 'pomme' }, users = new Set(['gromelin']), dits = [];
    const clients = new Map(salons ? [['s', { channels: new Set(salons) }]] : []);
    new Function('npcChannel', 'channels', 'getSocketsForUsername', 'xmlSocketClients', 'broadcastToChannel', 'CMD', 'escapeXml', 'getDisplayName',
      src + '; npcLeave("gromelin");')(npcChannel, { pomme: { users } }, () => [...clients.keys()], clients, (g, x) => dits.push(x), {}, String, String);
    assert.equal(npcChannel.gromelin, null);
    return { present: users.has('gromelin'), sorties: dits.length };
  };
  assert.deepEqual(essai(['pomme']), { present: true, sorties: 0 }, 'il est dans ce salon : il y reste');
  assert.deepEqual(essai(['kiwi']), { present: false, sorties: 1 }, 'il est ailleurs : l’automate, lui, sort');
  assert.deepEqual(essai(null), { present: false, sorties: 1 });
  assert.match(/function gromelinVisit\([\s\S]*?\n\}/.exec(srv)[0], /pnjIncarne\('gromelin'\)/, 'pas de visite tant qu’on le joue');
});
