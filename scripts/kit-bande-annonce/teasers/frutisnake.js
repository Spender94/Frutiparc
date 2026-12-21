#!/usr/bin/env node
/*
 * Kit bande-annonce — TEASER FRUTISNAKE (section « teasers »).
 *
 *   node scripts/kit-bande-annonce/teasers/frutisnake.js                 # la vidéo
 *   node scripts/kit-bande-annonce/teasers/frutisnake.js --appel="frutiparc.fr"
 *   node scripts/kit-bande-annonce/teasers/frutisnake.js --apercu=0,120,300   # des images PNG, pour régler
 *   node scripts/kit-bande-annonce/teasers/frutisnake.js --remixer       # refaire le son seul
 *   node scripts/kit-bande-annonce/teasers/frutisnake.js --musique=rock  # une autre musique (voir MUSIQUES)
 *   node scripts/kit-bande-annonce/teasers/frutisnake.js --remixer --musique=boss --variante=boss
 *                       # le son refait sur l'image tournée, dans frutisnake-teaser-boss.mp4 (pour comparer)
 *
 * Sortie : kit-bande-annonce/teasers/frutisnake/frutisnake-teaser.mp4
 * (1080 × 1920, 60 i/s, H.264 + AAC), ses deux affiches, et le manifeste de
 * la section.
 *
 * LA SITUATION. Un serpent de plus de deux cents anneaux remplit l'arène en
 * allées serrées ; la seule allée libre, au milieu, est fermée au bout par
 * le serpent lui-même. Il s'y engage (trois baguettes magiques y brillent) :
 * sans rien faire, il meurt contre le mur. Avec la bombe, posée à l'entrée,
 * la queue saute — près de deux cents anneaux — et la tête passe, une
 * demi-seconde avant le choc ; les fruits géants des baguettes l'attendent.
 *
 * CE QUE LE TEASER MONTRE EST JOUÉ PAR LE VRAI MOTEUR (public/snake3), avec
 * ses vraies règles ; seuls la position de départ, la place des fruits géants
 * et le temps (ralenti, accéléré) sont montés — le détail est dans
 * frutisnake-scene.js. Avant de tourner, la scène REJOUE la situation sans
 * bombe : le serpent doit y mourir (sinon, ce n'est pas un cul-de-sac). Le
 * tournage relit ensuite ses repères (verifierRecit) : la bombe a coupé, la
 * tête a passé, rien n'est mort.
 *
 * Le scénario est dans frutisnake-scene.js (côté page), les gestes de
 * montage dans lib/studio.js, le tournage et le son dans lib/montage.js.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const M = require('./lib/montage');
const K = M.K;

const JEU = 'frutisnake';
const DOSSIER = path.join(M.SORTIE, JEU);
const PLAN = {
  // La tête part à 4,3 s de route du point de pose : 2 s d'accroche, puis la
  // question pendant qu'elle remonte le bord et entre dans l'allée.
  avant: 4.3,
  // Le score de la partie (le bandeau du jeu) : celui d'un serpent de cette
  // taille, à peu près — le teaser n'en dit rien d'autre.
  score: 52740,
  festin: 4.6,                   // la durée du festin, après le souffle (s)
};
const SONS = path.join(K.RACINE, 'public/snake3/sons');

/*
 * LA MUSIQUE. Celle de la partie de Frutisnake (game_loop : 172 battements
 * par minute, do majeur, basse lourde) : rapide, nerveuse, c'est le jeu. Les
 * deux plus tendues du teaser de Swapou, à départager à l'oreille :
 *   rock  Burning Kiwi, « Fruity Rock » (bk04) : rock en ré mineur ;
 *   boss  Motion Ball 2, la boucle du boss : la mineur, sombre, dense.
 * `volume` met les trois au même niveau moyen (mesuré à l'EBU R128 : −15,5 LUFS
 * environ ; plus haut que dans le teaser de Swapou, parce qu'ici la musique
 * reste en dessous des secondes de la mèche pendant six secondes).
 */
const MUSIQUES = {
  frutisnake: { fichier: 'public/snake3/sons/game_loop.mp3', volume: 0.87 },
  rock: { fichier: 'Games/burningKiwi/bk04.mp3', volume: 1.1 },
  boss: { fichier: 'Games/motionBall2/sounds/boss_loop.wav', volume: 0.8 },
};
const MUSIQUE = 'frutisnake';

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
      dossier: '/snake3/',
      fontes: [['PT Banana Split', '/swapou/fontes/banana.woff'], ['Impact SW', '/swapou/fontes/impact.woff'],
        ['Lithograph', '/snake3/fontes/lithograph.woff']],
      scripts: ['const.js', 'lots.js', 'serpent.js', 'niveau.js', 'bonus.js', 'partie.js', 'bataille.js', 'sons.js',
        'dessin.js', 'plateforme.js', 'rendu.js', 'menu.js', 'encyclo.js', 'pack.js', 'game.js'],
      code: [path.join(__dirname, 'lib/studio.js'), path.join(__dirname, 'frutisnake-scene.js')],
      journal: !!option('journal'),
    });
    const prep = await page.evaluate((o) => window.SCENE.preparer(o), Object.assign({}, PLAN, { appel, affiches: true }));
    console.log('  départ :', JSON.stringify(prep));

    if (apercu) {
      const voulues = String(apercu).split(',').map(Number).sort((a, b) => a - b);
      const dest = option('dossier') || path.join(K.DOSSIER_TEMP, 'teaser-frutisnake');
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
    const sortie = path.join(DOSSIER, 'frutisnake-teaser.mp4');

    if (option('remixer')) {
      // Le son seul, sur l'image déjà tournée (la scène est déterministe :
      // mêmes bruitages, mêmes instants).
      if (!fs.existsSync(sortie)) throw new Error('pas encore de vidéo à remixer : ' + sortie);
      const variante = option('variante');
      const dest = variante ? path.join(DOSSIER, `frutisnake-teaser-${variante}.mp4`) : sortie;
      let i = 0;
      while (!(await page.evaluate((n) => { const r = window.SCENE.image(n); return !r || r.fin; }, i))) i++;
      const scene = await page.evaluate(() => ({ sons: window.SCENE.sons, reperes: window.SCENE.reperes }));
      const video = path.join(K.DOSSIER_TEMP, 'teaser-frutisnake-image.mp4');
      fs.mkdirSync(K.DOSSIER_TEMP, { recursive: true });
      require('child_process').execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', sortie, '-map', '0:v', '-c', 'copy', video]);
      console.log('  repères :', JSON.stringify(scene.reperes));
      verifierRecit(scene.reperes);
      sonoriser({ video, images: i, sons: scene.sons, reperes: scene.reperes }, dest);
      fs.unlinkSync(video);
      console.log(`  ✔ son refait : ${dest}`);
      return;
    }

    const film = await M.filmerScene(page, sortie);
    console.log('  repères :', JSON.stringify(film.reperes));
    verifierRecit(film.reperes);
    sonoriser(film, sortie);
    fs.unlinkSync(film.video);

    for (const [nom, png] of Object.entries(film.affiches)) M.ecrireAffiche(png, path.join(DOSSIER, `frutisnake-teaser-${nom}.png`));
    const r = film.reperes;
    const p = K.sonder(sortie);
    M.ecrireManifeste(JEU, [{
      fichier: 'frutisnake-teaser.mp4', type: 'video', titre: 'Frutisnake — teaser « Comment t’en sortirais-tu ? »',
      description: '« La situation est critique » : un serpent de ' + r.longueur + ' anneaux remplit l’arène, et s’engage '
        + 'dans la seule allée libre — fermée au bout par lui-même. « Comment t’en sortirais-tu ? » ESPACE : la bombe, '
        + '« Suspens… », cinq secondes de mèche, des fruits géants tombent ; la dernière seconde au ralenti. « BOUM ! » : '
        + (r.avant - r.apres) + ' anneaux sautent, la tête passe. « Jackpot ! » : le festin des fruits géants. Rembobinage : '
        + '« Tu aurais trouvé ? » Carton final : « Prouve-le », « ' + appel + ' ».',
      usage: 'TikTok, Instagram Reels, YouTube Shorts (vertical, son compris).',
      duree: Math.round(p.duree * 100) / 100, fps: Math.round(p.fps), largeur: p.largeur, hauteur: p.hauteur, alpha: false,
      affiche: film.affiches.boum ? 'frutisnake-teaser-boum.png' : undefined,
    }]);
    console.log(`  ✔ ${sortie} — ${p.largeur}×${p.hauteur}, ${p.duree.toFixed(2)} s`);
  } finally {
    await nav.close();
    K.arreterServeur();
  }
}

/*
 * Le teaser montre des choses précises : un cul-de-sac (sans bombe, on y
 * meurt), un serpent immense, une bombe qui en emporte presque tout, une tête
 * qui passe, des fruits géants mangés. Le tournage doit les avoir montrées —
 * sinon (le moteur a changé), on s'arrête plutôt que de publier un récit faux.
 */
function verifierRecit(r) {
  const faux = [];
  if (typeof r.sansBombe !== 'number') faux.push('sans la bombe, le serpent ne meurt pas : ce n’est pas un cul-de-sac');
  else if (r.sansBombe > PLAN.avant + 6) faux.push(`sans la bombe, la mort vient trop tard (${r.sansBombe} s)`);
  if (!(r.longueur >= 200)) faux.push(`serpent de ${r.longueur} anneaux (200 au moins)`);
  if (typeof r.pose !== 'number') faux.push('la bombe n’a pas été posée');
  if (typeof r.boum !== 'number') faux.push('la bombe n’a pas explosé');
  if (!(r.avant - r.apres >= 150)) faux.push(`la bombe n’emporte que ${r.avant - r.apres} anneaux`);
  if (!(r.coupe >= 2)) faux.push('la bombe a touché la tête');
  if (r.mortEn) faux.push(`le serpent meurt pendant « ${r.mortEn} »`);
  if (!(r.geantsManges >= 2)) faux.push(`${r.geantsManges || 0} fruit(s) géant(s) mangé(s)`);
  for (const k of ['accroche', 'question', 'meche', 'ralenti', 'jackpot', 'rembobine', 'defi', 'carton']) {
    if (typeof r[k] !== 'number') faux.push(`repère « ${k} » absent`);
  }
  if (faux.length) throw new Error('le tournage ne raconte pas le PLAN — ' + faux.join(' ; '));
}

/*
 * LE SON : la musique, et les bruitages du jeu notés par la scène. Le souffle
 * fait sauter ~35 anneaux dans la même image du jeu : la scène les égrène en
 * crépitement, et le grand bruit (dynamite) part dessous.
 */
function sonoriser(film, sortie) {
  const duree = film.images / M.FPS;
  const r = film.reperes;
  const nom = option('musique') || MUSIQUE;
  const mus = MUSIQUES[nom];
  if (!mus) throw new Error(`musique inconnue « ${nom} » (connues : ${Object.keys(MUSIQUES).join(', ')})`);
  console.log(`  musique : ${nom} (${mus.fichier})`);
  const pistes = [{
    fichier: path.join(K.RACINE, mus.fichier), debut: 0, boucle: true, fin: duree, volume: mus.volume, sortie: 0.8,
    // La musique se retire pendant la question (on entend le compte à
    // rebours) et la mèche (on entend les secondes), SE TAIT sur la dernière
    // seconde (le ralenti : il ne reste que le jeu), revient d'un coup au
    // souffle, se tait sous le rembobinage et revient pour le défi.
    enveloppe: [[0, 1], [r.question, 1], [r.question + 0.3, 0.55], [r.meche, 0.55], [r.meche + 0.4, 0.72],
      [r.ralenti, 0.72], [r.ralenti + 0.25, 0], [r.boum - 0.01, 0], [r.boum + 0.05, 1.15],
      [r.rembobine, 1.05], [r.rembobine + 0.12, 0], [r.defi, 0], [r.defi + 0.25, 0.6],
      [r.carton, 0.6], [r.carton + 0.3, 1], [duree, 1]],
  }, {
    // Le rembobinage : le grand bruit du souffle, à l'envers, qui culmine au retour.
    fichier: path.join(SONS, 'dynamite.mp3'), inverse: true, calerFin: true,
    debut: r.rembobine, fin: r.defi + 0.05, volume: 1.0, fondu: 0.15,
  }];
  const absents = new Set();
  const sons = M.espacer(film.sons, 0.025);
  console.log(`  bruitages : ${sons.length} gardés sur ${film.sons.length}`);
  for (const [instant, n, volume] of sons) {
    const f = path.join(SONS, n + '.mp3');
    if (!fs.existsSync(f)) { absents.add(n); continue; }
    pistes.push({ fichier: f, debut: instant, volume: 1.1 * volume });
  }
  if (absents.size) console.warn('  sons introuvables : ' + [...absents].join(', '));
  const wav = path.join(K.DOSSIER_TEMP, 'teaser-frutisnake.wav');
  fs.mkdirSync(path.dirname(wav), { recursive: true });
  M.mixer(pistes, duree, wav);
  M.reunir(film.video, wav, sortie);
  fs.unlinkSync(wav);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
