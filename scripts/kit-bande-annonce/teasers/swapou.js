#!/usr/bin/env node
/*
 * Kit bande-annonce — TEASER SWAPOU (section « teasers »).
 *
 *   node scripts/kit-bande-annonce/teasers/swapou.js                 # la vidéo
 *   node scripts/kit-bande-annonce/teasers/swapou.js --appel="frutiparc.fr"
 *   node scripts/kit-bande-annonce/teasers/swapou.js --apercu=0,120,300   # des images PNG, pour régler
 *   node scripts/kit-bande-annonce/teasers/swapou.js --remixer       # refaire le son seul
 *
 * Sortie : kit-bande-annonce/teasers/swapou/swapou-teaser.mp4 (1080 × 1920,
 * 60 i/s, H.264 + AAC), ses deux affiches, et le manifeste de la section.
 *
 * LA PARTIE. Une vraie partie de Challenge, jouée par l'IA du jeu
 * (public/swapou/analyse.js, celle qui conseille les joueurs) sur la graine
 * du kit, avec Monsieur Sel. Ses douze premiers coups sont écrits ici, au
 * format du journal des parties : l'IA laisse le plateau se remplir onze
 * fois, jusqu'à la dernière ligne, puis joue la paire (10, 3) — tout en haut
 * à droite — qui déclenche 26 phases d'explosions en chaîne : 0 → 5 395
 * points en un coup. L'IA réfléchit avec un budget de temps : rejouée sur une
 * autre machine, elle pourrait choisir autrement. Le journal, lui, redonne
 * toujours la même partie (c'est ce que vérifie le rejeu du serveur) : on le
 * garde tel quel.
 *
 * Le scénario est dans swapou-scene.js (côté page), les gestes de montage
 * dans lib/studio.js, le tournage et le son dans lib/montage.js.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const M = require('./lib/montage');
const K = M.K;

const JEU = 'swapou';
const DOSSIER = path.join(M.SORTIE, JEU);
const PLAN = {
  graine: 20261126,
  perso: 2,                      // Monsieur Sel
  coups: 's8,12,1@600;s7,13,0@600;s0,10,1@600;s1,10,1@600;s1,12,0@600;s5,8,1@600;s5,12,1@600;'
    + 's0,9,0@600;s3,13,0@600;s10,12,1@600;s10,10,0@600;s10,3,0@600',
  heros: 11,                     // l'indice du coup qui fait tout sauter
  phases: 26,
  score: 5395,
};
const SONS = path.join(K.RACINE, 'public/swapou/sounds');

function option(nom) {
  const a = process.argv.find((x) => x === '--' + nom || x.startsWith('--' + nom + '='));
  if (!a) return null;
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : true;
}

async function main() {
  const appel = option('appel') || 'Lien en bio';
  const apercu = option('apercu');
  await K.serveur();
  const nav = await K.navigateur();
  try {
    const page = await M.ouvrirStudio(nav, {
      dossier: '/swapou/',
      fontes: [['PT Banana Split', 'fontes/banana.woff'], ['Impact SW', 'fontes/impact.woff']],
      scripts: ['engine.js', 'assets.js', 'ui.js', 'data.js', 'game.js', 'screens.js', 'revoir.js'],
      code: [path.join(__dirname, 'lib/studio.js'), path.join(__dirname, 'swapou-scene.js')],
      journal: !!option('journal'),
    });
    await page.evaluate(() => SwapouAssets.loadImages());   // eslint-disable-line no-undef
    await page.evaluate((o) => window.SCENE.preparer(o), Object.assign({}, PLAN, { appel, affiches: true }));

    if (apercu) {
      // Quelques images, en PNG, pour régler la mise en scène.
      const voulues = String(apercu).split(',').map(Number).sort((a, b) => a - b);
      const dest = option('dossier') || path.join(K.DOSSIER_TEMP, 'teaser-swapou');
      fs.mkdirSync(dest, { recursive: true });
      for (let i = 0, k = 0; k < voulues.length; i++) {
        const r = await page.evaluate((n) => window.SCENE.image(n), i);
        if (!r || r.fin) { console.log('  fin à l’image ' + i); break; }
        if (i === voulues[k]) {
          const f = path.join(dest, `image-${String(i).padStart(4, '0')}.png`);
          fs.writeFileSync(f, await K.capture(page, { x: 0, y: 0, width: M.LARGEUR, height: M.HAUTEUR }));
          console.log(`  ${f} (${r.etape})`);
          k++;
        }
      }
      console.log('  repères :', JSON.stringify(await page.evaluate(() => window.SCENE.reperes)));
      return;
    }

    fs.mkdirSync(DOSSIER, { recursive: true });
    const sortie = path.join(DOSSIER, 'swapou-teaser.mp4');

    if (option('remixer')) {
      // Le son seul, sur l'image déjà tournée : la scène est rejouée sans
      // être filmée (elle est déterministe : mêmes bruitages, mêmes
      // instants), l'image est reprise telle quelle de la vidéo existante.
      if (!fs.existsSync(sortie)) throw new Error('pas encore de vidéo à remixer : ' + sortie);
      let i = 0;
      while (!(await page.evaluate((n) => { const r = window.SCENE.image(n); return !r || r.fin; }, i))) i++;
      const scene = await page.evaluate(() => ({ sons: window.SCENE.sons, reperes: window.SCENE.reperes }));
      const video = path.join(K.DOSSIER_TEMP, 'teaser-swapou-image.mp4');
      fs.mkdirSync(K.DOSSIER_TEMP, { recursive: true });
      require('child_process').execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', sortie, '-map', '0:v', '-c', 'copy', video]);
      console.log('  repères :', JSON.stringify(scene.reperes));
      sonoriser({ video, images: i, sons: scene.sons, reperes: scene.reperes }, sortie);
      fs.unlinkSync(video);
      console.log(`  ✔ son refait : ${sortie}`);
      return;
    }

    const film = await M.filmerScene(page, sortie);
    console.log('  repères :', JSON.stringify(film.reperes));
    sonoriser(film, sortie);
    fs.unlinkSync(film.video);

    for (const [nom, png] of Object.entries(film.affiches)) M.ecrireAffiche(png, path.join(DOSSIER, `swapou-teaser-${nom}.png`));
    const p = K.sonder(sortie);
    M.ecrireManifeste(JEU, [{
      fichier: 'swapou-teaser.mp4', type: 'video', titre: 'Swapou — teaser « Tu jouerais où ? »',
      description: 'Le plateau se remplit jusqu’en haut, la question, puis le coup qui déclenche 26 phases d’explosions : '
        + '0 → ' + PLAN.score.toLocaleString('fr-FR') + ' points en un seul coup. Carton final : « ' + appel + ' ».',
      usage: 'TikTok, Instagram Reels, YouTube Shorts (vertical, son compris).',
      duree: Math.round(p.duree * 100) / 100, fps: Math.round(p.fps), largeur: p.largeur, hauteur: p.hauteur, alpha: false,
      affiche: film.affiches.question ? 'swapou-teaser-question.png' : undefined,
    }]);
    console.log(`  ✔ ${sortie} — ${p.largeur}×${p.hauteur}, ${p.duree.toFixed(2)} s`);
  } finally {
    await nav.close();
    K.arreterServeur();
  }
}

/*
 * LE SON : la musique du Challenge, et les bruitages notés par la scène.
 * Pendant la cascade, le jeu tourne six fois plus vite : il lance des
 * dizaines de « pop » par seconde, qui s'empilent en un mur de bruit. On
 * n'en garde qu'un par instant (M.espacer), et le limiteur du mix tient le
 * reste sous le plafond.
 */
function sonoriser(film, sortie) {
  const duree = film.images / M.FPS;
  const r = film.reperes;
  const pistes = [{
    fichier: path.join(SONS, 'sound_game.mp3'), debut: 0, boucle: true, fin: duree, volume: 0.95, sortie: 0.8,
    // La musique se retire pendant la question (on entend le compte à
    // rebours), revient d'un coup au clic.
    enveloppe: [[0, 1], [r.question, 1], [r.question + 0.3, 0.35], [r.clic - 0.02, 0.35], [r.clic + 0.05, 1.1], [duree, 1.1]],
  }];
  const absents = new Set();
  const sons = M.espacer(film.sons, 0.06);
  console.log(`  bruitages : ${sons.length} gardés sur ${film.sons.length}`);
  for (const [instant, nom, volume] of sons) {
    const f = path.join(SONS, nom + '.mp3');
    if (!fs.existsSync(f)) { absents.add(nom); continue; }
    pistes.push({ fichier: f, debut: instant, volume: 1.1 * volume });
  }
  if (absents.size) console.warn('  sons introuvables : ' + [...absents].join(', '));
  const wav = path.join(K.DOSSIER_TEMP, 'teaser-swapou.wav');
  fs.mkdirSync(path.dirname(wav), { recursive: true });
  M.mixer(pistes, duree, wav);
  M.reunir(film.video, wav, sortie);
  fs.unlinkSync(wav);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
