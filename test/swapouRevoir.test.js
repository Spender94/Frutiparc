'use strict';
/*
 * SWAPOU — REVOIR UNE PARTIE, ET EN FAIRE UNE VIDÉO
 * ═════════════════════════════════════════════════
 *
 * La page d'admin /swapou/revoir.html rejoue une partie déjà finie dans le
 * VRAI client du jeu, image par image, avec ses animations, un curseur qui va
 * cliquer, et les temps de réflexion du joueur — puis sait l'enregistrer en
 * MP4. Trois promesses, et ce fichier les tient :
 *
 *   1. LE PILOTE NE TRAHIT PAS LA PARTIE. Rejouée à pas d'une image (25 ms,
 *      celui de l'écran), avec les attentes réelles ou raccourcies, elle
 *      finit au score que trouve le rejeu du serveur, tous les coups joués.
 *      C'est ce qui permet à la page d'afficher « ✓ le score enregistré ».
 *
 *   2. LE SAUT EST HONNÊTE. Aller au coup N (la frise, ⏮ ⏭) repart de la
 *      graine et rejoue vite le début : on arrive au même plateau, et la
 *      partie, continuée de là, finit au même score.
 *
 *   3. LE FICHIER EST UN VRAI MP4. Le fabricant (public/swapou/mp4.js) range
 *      chaque échantillon là où son index le dit, l'index avant les données ;
 *      et quand ffmpeg est là, de vraies images H.264 (avec images B) et un
 *      vrai son passent par ffprobe et se décodent à l'identique. Sans
 *      ffmpeg, cette dernière partie est sautée — la structure, elle, est
 *      toujours vérifiée.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const DOSSIER = path.join(ROOT, 'public', 'swapou');
const R = require(path.join(ROOT, 'swapouRejeu.js'));
const Revoir = require(path.join(DOSSIER, 'revoir.js'));
const Mp4 = require(path.join(DOSSIER, 'mp4.js'));

// Un « navigateur » à part, dont l'horloge est la nôtre : le journal note des
// temps de réflexion réalistes sans que le test les attende vraiment.
function navigateur(horloge) {
  const sb = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    setTimeout, clearTimeout, URLSearchParams,
    performance: { now: () => horloge.t }, Date, Math, JSON,
  };
  sb.self = sb; sb.window = sb;
  vm.createContext(sb);
  for (const f of ['engine.js', 'assets.js', 'ui.js', 'data.js', 'game.js', 'screens.js', 'bot.js']) {
    vm.runInContext(fs.readFileSync(path.join(DOSSIER, f), 'utf8'), sb, { filename: f });
  }
  sb.SW.Manager.init('');
  return sb;
}

function hasard(g) {
  let a = g >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Une partie du bot, jouée à l'écran (une image = 25 ms), qui réfléchit de
// 0,3 à 2,8 s avant chaque coup et défend quand il le peut.
function partieDuBot(graine, perso, alea) {
  const h = { t: 0 };
  const sb = navigateur(h);
  const SW = sb.SW, M = SW.Manager, Bot = sb.SwapouBot, E = sb.SwapouEngine;
  SW.Data.gameMode = SW.Data.CHALLENGE;
  SW.Data.players = [perso, -1];
  M.mode.destroy();
  M.client.partie = { id: 'essai', graine };
  M.mode = new SW.Challenge();
  const chal = M.mode;
  let attente = null, images = 0;
  while (M.mode === chal && images++ < 3000000) {
    if (!chal.lock && !chal.pause.activated()) {
      if (attente === null) attente = h.t + 300 + Math.floor(alea() * 2500);
      if (h.t >= attente) {
        const etat = {
          charId: perso, stars: chal.player.star_counter, ncoups: chal.ncoups,
          canDefend: chal.player.canDefend() && chal.interf.pl[0].power >= E.DEFENSE_STARS[perso],
        };
        const mv = Bot.choose(chal.player.level, etat);
        if (mv.type === 'none') break;
        if (mv.type === 'defend') chal.interf.defend();
        else {
          const p = Revoir.pointDeLaPaire(chal.player.animator.getInfos(),
            { x: mv.pair.x, y: mv.pair.y, sens: mv.pair.dx === 1 ? 0 : 1 });
          SW.handleMouseMove(p.x, p.y);
          chal.onClickDown();
        }
        attente = null;
      }
    }
    h.t += 25;
    M.main(1, 0.025);
  }
  const pf = M.client.partieFinie;
  assert.ok(pf, 'la partie laisse son récit au client');
  return { graine, perso, coups: pf.coups, score: chal.player.score };
}

// Le pilote jusqu'au bout de l'écran de fin.
function jusquAuBout(rj) {
  let n = 0;
  while (rj.pas() && rj.imagesFin < 160) n++;
  return n;
}

const alea = hasard(20261220);
const parties = [];
for (let g = 0; g < 3; g++) parties.push(partieDuBot((alea() * 4294967296) >>> 0, g * 3, alea));
const page = navigateur({ t: 0 });

test('le journal et le point visé par le curseur', () => {
  const c = Revoir.lireCoups('s3,5,0@812;d@40!;s1,2,3@0');
  assert.deepEqual(c, [
    { t: 's', x: 3, y: 5, sens: 0, ms: 812, ia: false },
    { t: 'd', ms: 40, ia: true },
    { t: 's', x: 1, y: 2, sens: 3, ms: 0, ia: false },
  ]);
  assert.equal(Revoir.lireCoups('s3,5,4@1'), null, 'un sens inconnu rend le journal illisible');
  const info = { px: 100, py: 50, sx: 35, sy: 35 };
  // Le milieu du bord commun des deux cases — le clic du joueur.
  assert.deepEqual(Revoir.pointDeLaPaire(info, { x: 2, y: 3, sens: 0 }), { x: 100 + 70 + 30, y: 50 + 105 + 17 });
  assert.deepEqual(Revoir.pointDeLaPaire(info, { x: 2, y: 3, sens: 1 }), { x: 100 + 70 + 17, y: 50 + 105 + 30 });
  // Vers la gauche ou vers le haut : la même paire, prise par l'autre case.
  assert.deepEqual(Revoir.pointDeLaPaire(info, { x: 3, y: 3, sens: 2 }), Revoir.pointDeLaPaire(info, { x: 2, y: 3, sens: 0 }));
  assert.deepEqual(Revoir.pointDeLaPaire(info, { x: 2, y: 4, sens: 3 }), Revoir.pointDeLaPaire(info, { x: 2, y: 3, sens: 1 }));
});

test('le pilote, image par image et aux temps du joueur, retrouve le score du serveur', () => {
  let defenses = 0;
  for (const p of parties) {
    const serveur = R.rejouer(p);
    assert.ok(serveur.ok, `graine ${p.graine} : ${serveur.raison}`);
    assert.equal(serveur.score, p.score);
    const rj = new Revoir.Rejeu(page.SW, p);
    jusquAuBout(rj);
    assert.equal(rj.erreur, null, `graine ${p.graine}`);
    assert.ok(rj.fini(), 'la partie est allée jusqu’à son écran de fin');
    assert.equal(rj.i, rj.coups.length, 'tous les coups joués, pas un de plus');
    assert.equal(rj.score(), serveur.score, `graine ${p.graine} : même score`);
    // Les attentes réelles : la partie dure au moins la somme des réflexions.
    const ms = rj.coups.reduce((s, c) => s + c.ms, 0);
    assert.ok(rj.images * Revoir.IMAGE_MS >= ms, 'les temps de réflexion sont respectés');
    defenses += rj.coups.filter((c) => c.t === 'd').length;
  }
  assert.ok(defenses > 0, 'des défenses ont été jouées et revues');
});

test('les réflexions raccourcies ne changent pas la partie', () => {
  const p = parties[0];
  const rj = new Revoir.Rejeu(page.SW, p, { attente: (ms) => Math.min(ms, 300) / Revoir.IMAGE_MS });
  jusquAuBout(rj);
  assert.equal(rj.erreur, null);
  assert.equal(rj.score(), p.score);
});

test('aller au coup N : le même plateau, puis la même fin', () => {
  const p = parties[1];
  const n = Math.floor(Revoir.lireCoups(p.coups).length / 2);
  // Le plateau de référence : la partie revue sans saut, arrêtée avant le coup N.
  const ref = new Revoir.Rejeu(page.SW, p, { attente: () => 0 });
  while (!(ref.i >= n - 1 && ref.libre()) && ref.pas());
  // Chaque case : la sorte du fruit et ses marques (armure, glace…) — pas
  // son numéro, qui compte les fruits créés depuis le chargement du jeu.
  const plateau = (rj) => JSON.stringify(rj.chal.player.level.fruits.map((col) => col.map((f) => (f ? [f.save_t, f.flags] : null))));
  const avant = { score: ref.score(), plateau: plateau(ref) };

  const rj = new Revoir.Rejeu(page.SW, p);
  rj.allerAuCoup(n);
  assert.equal(rj.i, n - 1, 'le prochain coup est le N-ième');
  assert.ok(rj.libre(), 'le plateau attend ce coup');
  assert.equal(rj.score(), avant.score);
  assert.equal(plateau(rj), avant.plateau);
  jusquAuBout(rj);
  assert.equal(rj.erreur, null);
  assert.equal(rj.score(), p.score, 'continuée après le saut, la partie finit au même score');
  // Et l'on revient en arrière comme on avance.
  rj.allerAuCoup(1);
  assert.equal(rj.i, 0);
  assert.equal(rj.score(), 0);
});

test('un journal où un coup ne se joue pas : le pilote s’arrête et le dit', () => {
  const p = Object.assign({}, parties[2], { coups: 's0,0,1@0;s0,0,1@0;s0,0,1@0;s0,0,1@0;s0,0,1@0' });
  const rj = new Revoir.Rejeu(page.SW, p, { attente: () => 0 });
  jusquAuBout(rj);
  assert.ok(rj.erreur, 'une erreur est rendue');
  assert.throws(() => new Revoir.Rejeu(page.SW, Object.assign({}, p, { coups: 'n’importe quoi' })));
  assert.throws(() => new Revoir.Rejeu(page.SW, Object.assign({}, p, { perso: 99 })));
});

// ── Le MP4 ─────────────────────────────────────────────────────────────────

// Les boîtes d'un fichier ISO : { type, debut, taille, corps } — récursif
// pour les conteneurs.
const CONTENEURS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'dinf']);
function boites(b, debut = 0, fin = b.length) {
  const out = [];
  let i = debut;
  while (i + 8 <= fin) {
    let taille = b.readUInt32BE(i);
    const type = b.toString('latin1', i + 4, i + 8);
    let entete = 8;
    if (taille === 1) { taille = Number(b.readBigUInt64BE(i + 8)); entete = 16; }
    assert.ok(taille >= entete && i + taille <= fin, `boîte ${type} : taille ${taille}`);
    const bx = { type, debut: i, taille, corps: i + entete };
    if (CONTENEURS.has(type)) bx.enfants = boites(b, i + entete, i + taille);
    if (type === 'stsd') bx.enfants = boites(b, i + entete + 8, i + taille);
    out.push(bx);
    i += taille;
  }
  assert.equal(i, fin, 'les boîtes remplissent exactement leur parent');
  return out;
}
const trouver = (liste, chemin) => {
  let ici = liste;
  let bx = null;
  for (const t of chemin.split('/')) {
    bx = (ici || []).find((x) => x.type === t);
    if (!bx) return null;
    ici = bx.enfants;
  }
  return bx;
};

// La table d'une piste : où est chaque échantillon, et combien il pèse.
function table(b, trak) {
  const stbl = trouver(trak.enfants, 'mdia/minf/stbl');
  const t = (n) => trouver(stbl.enfants, n);
  const stsz = t('stsz'), stsc = t('stsc'), stco = t('stco') || t('co64');
  const n = b.readUInt32BE(stsz.corps + 8);
  const tailles = [];
  for (let i = 0; i < n; i++) tailles.push(b.readUInt32BE(stsz.corps + 12 + 4 * i));
  const regles = [];
  for (let i = 0, k = b.readUInt32BE(stsc.corps + 4); i < k; i++) {
    const o = stsc.corps + 8 + 12 * i;
    regles.push({ premier: b.readUInt32BE(o), nb: b.readUInt32BE(o + 4) });
  }
  const nbMorceaux = b.readUInt32BE(stco.corps + 4);
  const morceaux = [];
  for (let i = 0; i < nbMorceaux; i++) {
    morceaux.push(stco.type === 'co64' ? Number(b.readBigUInt64BE(stco.corps + 8 + 8 * i)) : b.readUInt32BE(stco.corps + 8 + 4 * i));
  }
  const positions = [];
  let s = 0;
  for (let m = 0; m < nbMorceaux; m++) {
    let r = regles[0];
    for (const x of regles) if (x.premier <= m + 1) r = x;
    let o = morceaux[m];
    for (let k = 0; k < r.nb; k++) { positions.push(o); o += tailles[s++]; }
  }
  assert.equal(positions.length, n, 'stsc et stco couvrent tous les échantillons');
  return { tailles, positions, stbl: (nom) => t(nom) };
}

test('le MP4 : l’index d’abord, chaque échantillon à sa place', () => {
  const al = hasard(7);
  const octets = (n) => Buffer.from(Array.from({ length: n }, () => Math.floor(al() * 256)));
  // 3 s de vidéo à 40 i/s, avec un décalage d'affichage (une « image B »
  // sur deux), et 3 s de son Opus en trames de 20 ms.
  const ordre = [0, 2, 1, 4, 3];
  const video = [];
  for (let i = 0; i < 120; i++) {
    const bloc = Math.floor(i / 5) * 5, pts = (bloc + ordre[i % 5]) * 25000;
    video.push({ donnees: octets(200 + Math.floor(al() * 800)), pts, duree: 25000, cle: i % 40 === 0 });
  }
  const son = [];
  for (let i = 0; i < 150; i++) son.push({ donnees: octets(60 + Math.floor(al() * 100)), pts: i * 20000, duree: 20000 });
  const opusHead = Buffer.concat([Buffer.from('OpusHead', 'latin1'), Buffer.from([1, 2, 0x38, 1, 0x80, 0xBB, 0, 0, 0, 0, 0])]);
  const avcC = Buffer.from([1, 0x64, 0, 0x28, 0xFF, 0xE1, 0, 4, 0x67, 0x64, 0, 0x28, 1, 0, 2, 0x68, 0xEE]);
  const r = Mp4.fabriquer({
    video: { largeur: 700, hauteur: 480, description: avcC, echantillons: video },
    audio: { codec: 'opus', frequence: 48000, canaux: 2, description: opusHead, echantillons: son },
  });
  const b = Buffer.concat(r.parties);
  assert.equal(b.length, r.taille);
  assert.ok(Math.abs(r.duree - 3) < 0.05, `durée ${r.duree}`);
  const racine = boites(b);
  assert.deepEqual(racine.map((x) => x.type), ['ftyp', 'moov', 'mdat'], 'l’index avant les données');
  const mdat = racine[2];
  const traks = racine[1].enfants.filter((x) => x.type === 'trak');
  assert.equal(traks.length, 2);
  const genres = traks.map((t) => b.toString('latin1', trouver(t.enfants, 'mdia/hdlr').corps + 8, trouver(t.enfants, 'mdia/hdlr').corps + 12));
  assert.deepEqual(genres, ['vide', 'soun']);
  for (const [trak, ech] of [[traks[0], video], [traks[1], son]]) {
    const tb = table(b, trak);
    assert.equal(tb.tailles.length, ech.length);
    ech.forEach((e, i) => {
      assert.equal(tb.tailles[i], e.donnees.length);
      assert.ok(tb.positions[i] >= mdat.corps && tb.positions[i] + e.donnees.length <= mdat.debut + mdat.taille, 'dans mdat');
      assert.ok(b.subarray(tb.positions[i], tb.positions[i] + e.donnees.length).equals(e.donnees), `échantillon ${i} à sa place`);
    });
  }
  const tv = table(b, traks[0]);
  assert.ok(tv.stbl('ctts'), 'le décalage d’affichage est écrit');
  const stss = tv.stbl('stss');
  assert.equal(b.readUInt32BE(stss.corps + 4), 3, 'trois images clés');
  assert.equal(trouver(traks[0].enfants, 'mdia/minf/stbl/stsd/avc1') && true, true);
  assert.equal(trouver(traks[1].enfants, 'mdia/minf/stbl/stsd/Opus') && true, true);
  assert.throws(() => Mp4.fabriquer({ video: { largeur: 1, hauteur: 1, echantillons: [] } }));
});

function aFfmpeg() {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); return true; } catch (e) { return false; }
}

test('le MP4 de vraies images H.264 et d’un vrai son se lit et se décode à l’identique', { skip: !aFfmpeg() && 'ffmpeg absent' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swapou-mp4-'));
  try {
    const f = (n) => path.join(dir, n);
    const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    // La référence : 2 s à 40 i/s, AVEC images B, encodées par ffmpeg.
    run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=40:duration=2', '-c:v', 'libx264', '-bf', '2', '-g', '40', '-pix_fmt', 'yuv420p', f('ref.mp4')]);
    run('ffmpeg', ['-v', 'error', '-i', f('ref.mp4'), '-c', 'copy', '-bsf:v', 'h264_mp4toannexb,h264_metadata=aud=insert', '-f', 'h264', f('ref.h264')]);
    run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2:sample_rate=48000', '-ac', '2', '-c:a', 'libopus', '-b:a', '64k', f('son.ogg')]);
    // Annexe B → unités d'accès au format « avc » (longueur sur 4 octets),
    // comme les rend VideoEncoder.
    const brut = fs.readFileSync(f('ref.h264'));
    const nals = [];
    let debut = -1;
    for (let i = 0; i + 3 <= brut.length;) {
      const sc4 = brut[i] === 0 && brut[i + 1] === 0 && brut[i + 2] === 0 && brut[i + 3] === 1;
      const sc3 = !sc4 && brut[i] === 0 && brut[i + 1] === 0 && brut[i + 2] === 1;
      if (sc3 || sc4) { if (debut >= 0) nals.push(brut.subarray(debut, i)); i += sc4 ? 4 : 3; debut = i; } else i++;
    }
    nals.push(brut.subarray(debut));
    let sps, pps;
    const unites = [];
    for (const n of nals) {
      const t = n[0] & 31;
      if (t === 9) { unites.push({ nals: [], cle: false }); continue; }
      if (t === 7) { sps = sps || n; continue; }
      if (t === 8) { pps = pps || n; continue; }
      if (t === 6) continue;
      if (t === 5) unites[unites.length - 1].cle = true;
      unites[unites.length - 1].nals.push(n);
    }
    const pts = run('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts', '-of', 'csv=p=0', f('ref.mp4')]).toString().trim().split('\n').map(Number);
    const base = run('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=time_base', '-of', 'csv=p=0', f('ref.mp4')]).toString().trim().split('/').map(Number);
    const video = unites.filter((u) => u.nals.length);
    assert.equal(video.length, pts.length);
    const p0 = Math.min(...pts);
    const echantillons = video.map((u, i) => ({
      donnees: Buffer.concat(u.nals.map((n) => { const l = Buffer.alloc(4); l.writeUInt32BE(n.length); return Buffer.concat([l, n]); })),
      pts: Math.round((pts[i] - p0) * base[0] / base[1] * 1e6), duree: 25000, cle: u.cle,
    }));
    const avcC = Buffer.concat([Buffer.from([1, sps[1], sps[2], sps[3], 0xFF, 0xE1, sps.length >> 8, sps.length & 255]), sps,
      Buffer.from([1, pps.length >> 8, pps.length & 255]), pps]);
    // Ogg → paquets Opus, le premier étant l'en-tête OpusHead.
    const ogg = fs.readFileSync(f('son.ogg'));
    const paquets = [];
    let cur = [];
    for (let i = 0; i < ogg.length;) {
      assert.equal(ogg.toString('latin1', i, i + 4), 'OggS');
      const nseg = ogg[i + 26];
      let o = i + 27 + nseg;
      for (const s of ogg.subarray(i + 27, i + 27 + nseg)) { cur.push(ogg.subarray(o, o + s)); o += s; if (s < 255) { paquets.push(Buffer.concat(cur)); cur = []; } }
      i = o;
    }
    const r = Mp4.fabriquer({
      video: { largeur: 320, hauteur: 240, description: avcC, echantillons },
      audio: { codec: 'opus', frequence: 48000, canaux: 2, description: paquets[0],
        echantillons: paquets.slice(2).map((d, i) => ({ donnees: d, pts: i * 20000, duree: 20000 })) },
    });
    fs.writeFileSync(f('nous.mp4'), Buffer.concat(r.parties));
    const sonde = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', f('nous.mp4')]).toString());
    const v = sonde.streams.find((s) => s.codec_type === 'video'), a = sonde.streams.find((s) => s.codec_type === 'audio');
    assert.equal(v.codec_name, 'h264');
    assert.equal(v.avg_frame_rate, '40/1');
    assert.equal(Number(v.nb_frames), 80);
    assert.ok(Math.abs(Number(v.duration) - 2) < 0.01, `durée vidéo ${v.duration}`);
    assert.equal(a.codec_name, 'opus');
    assert.equal(Number(a.sample_rate), 48000);
    const decode = (fichier) => execFileSync('ffmpeg', ['-v', 'error', '-i', fichier, '-map', '0:v', '-f', 'framemd5', '-'], { stdio: ['ignore', 'pipe', 'pipe'] })
      .toString().split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split(',').pop().trim());
    const nous = decode(f('nous.mp4')), ref = decode(f('ref.mp4'));
    assert.equal(nous.length, 80);
    assert.deepEqual(nous, ref, 'les images décodées sont celles de la référence, dans l’ordre d’affichage');
    const erreurs = execFileSync('ffmpeg', ['-v', 'error', '-i', f('nous.mp4'), '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
    assert.equal(erreurs.trim(), '');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
