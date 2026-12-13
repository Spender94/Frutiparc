// Mini Corridor — vérification d'une partie côté serveur (Node.js, sans dépendance)
//
// Rejoue une partie à partir des statistiques envoyées par le jeu (stats.seed + stats.replay)
// avec exactement la même logique que src/corridor.js, et renvoie le score recalculé et le
// temps de jeu simulé. À comparer avec le score annoncé et avec le chronomètre du serveur.
//
//   const { replay } = require('./replay.js');
//   const r = replay(stats);   // { score, simTime, frames, result, validatedAt }
//
// Ligne de commande : node replay.js partie.json   (fichier JSON = l'objet stats)
//
// IMPORTANT : si la logique de jeu de src/corridor.js change, ce fichier doit changer pareil.
'use strict';

function hashSeed(s) {
  s = String(s); let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return h >>> 0;
}
function makeRandom(seed) { // mulberry32 — identique au jeu
  let a = hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function replay(stats) {
  const tms = stats.replay.tm, inps = stats.replay.inp;
  if (tms.length !== inps.length) throw new Error('replay incohérent : tm et inp de longueurs différentes');
  const W = 400, h = 100, random = makeRandom(stats.seed);
  const G = {
    ship: { x: 5, y: h, alive: true }, tunnelList: [h, h, h, h, h, h], ecartement: 120, largeur: 100,
    scrollSpeed: 10, level: 30, bord: 5, accelx: 1, friction: 0.95, score: 0, scMod: 0, vitx: 0, vity: 0,
    validate: false, gameover: false,
  };
  const getY = (x) => {
    const t = G.tunnelList, p = (x - G.scMod) / G.ecartement, a = t[Math.floor(p)], b = t[Math.ceil(p)], c = p - Math.floor(p);
    return (a === undefined ? NaN : a) * (1 - c) + (b === undefined ? NaN : b) * c;
  };
  let sum = 0, result = null, validatedAt = null, finalScore = null;
  for (let i = 0; i < tms.length; i++) {
    const tm = tms[i] / 1e4, inp = parseInt(inps[i], 16), sh = G.ship; sum += tms[i];
    if (tm < 0 || !isFinite(tm) || isNaN(inp)) throw new Error('replay invalide à l\'image ' + i);
    if (inp & 8 && !G.validate && !G.gameover) { G.validate = true; validatedAt = i; }
    // general()
    G.largeur -= 0.01 * tm; G.scrollSpeed += 0.001 * tm;
    if (!G.validate && !G.gameover) G.score += (G.vitx / 10) * tm;
    else if (G.validate) {
      if (sh.alive) {
        sh.x *= Math.pow(1.03, tm); const k = Math.pow(0.7, tm); sh.y = sh.y * k + getY(sh.x) * (1 - k);
        if (sh.x > W + 5) { sh.alive = false; result = 'valide'; finalScore = Math.round(G.score); break; }
      }
    } else if (sh.alive) { sh.x -= (G.scrollSpeed + G.vitx) * tm; if (sh.x < 0) sh.alive = false; }
    // scrollTunnel()
    G.scMod -= (G.scrollSpeed + G.vitx) * tm;
    while (G.scMod < -G.ecartement) {
      G.scMod += G.ecartement; const oldY = G.tunnelList[G.tunnelList.length - 1], m = G.largeur / 2 + G.bord;
      G.tunnelList.push(Math.min(200 - m, Math.max(m, oldY + Math.floor(random() * (G.level * 2 + 1)) - G.level)));
      G.tunnelList.shift();
    }
    if (!G.validate && !G.gameover) {
      // control() + moveShip() + checkCol()
      if (inp & 4) G.vitx += G.accelx * tm;
      if (inp & 1) G.vity -= G.accelx * tm;
      if (inp & 2) G.vity += G.accelx * tm;
      const f = Math.pow(G.friction, tm); G.vitx *= f; G.vity *= f;
      sh.x = G.scrollSpeed + G.vitx * 4; sh.y += G.vity * tm;
      const dif = sh.y - getY(sh.x);
      if (Math.abs(dif) + 6 > G.largeur / 2) {
        G.vity = -dif / 8; G.score -= 100;
        if (!(G.score > 0)) { G.gameover = true; result = 'perdu'; finalScore = Math.round(G.score); }
      }
    }
  }
  return {
    result: result || 'incomplet', // 'incomplet' : le replay s'arrête avant la fin de la partie
    score: finalScore !== null ? finalScore : Math.round(G.score),
    simTime: sum / 1e4 / 24, frames: tms.length, validatedAt,
  };
}

module.exports = { replay };

if (require.main === module) {
  const stats = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8'));
  console.log(JSON.stringify(replay(stats), null, 2));
}
