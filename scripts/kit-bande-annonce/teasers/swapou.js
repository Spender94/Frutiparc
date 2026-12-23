#!/usr/bin/env node
/*
 * Kit bande-annonce — TEASER SWAPOU (section « teasers »).
 *
 *   node scripts/kit-bande-annonce/teasers/swapou.js                 # la vidéo (publication normale)
 *   node scripts/kit-bande-annonce/teasers/swapou.js --pub           # la version publicitaire
 *   node scripts/kit-bande-annonce/teasers/swapou.js --appel="" --adresse="…"   # le bas du carton final
 *   node scripts/kit-bande-annonce/teasers/swapou.js --apercu=0,120,300   # des images PNG, pour régler
 *   node scripts/kit-bande-annonce/teasers/swapou.js --remixer       # refaire le son seul
 *   node scripts/kit-bande-annonce/teasers/swapou.js --musique=boss  # une autre musique (voir MUSIQUES)
 *   node scripts/kit-bande-annonce/teasers/swapou.js --remixer --musique=swapou --variante=swapou
 *                       # le son refait sur l'image tournée, dans swapou-tiktok-swapou.mp4 (pour comparer)
 *
 * Sortie : kit-bande-annonce/teasers/swapou/swapou-tiktok.mp4 (ou
 * swapou-tiktok-pub.mp4 ; 1080 × 1920, 60 i/s, H.264 + AAC), sa couverture,
 * et le manifeste de la section. Deux VERSIONS du même film, au cadrage près
 * (GABARITS dans swapou-scene.js) : la publication normale finit sur « Lien
 * en bio » et tient aussi sur Reels et Shorts, dont l'interface recouvre
 * moins ; la publicité, où TikTok ajoute un bouton cliquable, laisse le bas
 * libre et finit sur « À toi de jouer ! ».
 *
 * LA PARTIE. Une vraie partie de Challenge (graine 20261128), jouée par
 * l'IA du jeu (public/swapou/analyse.js, celle qui conseille les joueurs),
 * avec Dimitri. Ses quarante premiers coups sont écrits ici, au format du
 * journal des parties ; le teaser s'ouvre sur le quarantième, (8, 9) vers le
 * bas : une ligne monte, sept colonnes touchent le plafond. Puis vient le
 * coup qu'on montre, et que l'IA, elle, n'a pas joué : (1, 12) vers la
 * droite — le gros combo, onze phases, +2 140 points… qui laisse la colonne
 * de droite pleine : la ligne suivante ne peut plus monter, c'est perdu. Le
 * même fruit poussé vers le BAS faisait seize phases, +2 740, et la partie
 * continuait.
 *
 * CE QUE LE TEASER AFFIRME EST VRAI. La position a été cherchée (des parties
 * de l'IA, position par position), puis chacun de ses 258 échanges possibles
 * a été joué dans le vrai jeu : 62 sauvent la partie (`sauvent`), le coup
 * montré la perd. Le journal redonne toujours la même partie (c'est ce que
 * vérifie le rejeu du serveur) : on le garde tel quel.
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
const VERSIONS = {
  normal: { nom: 'swapou-tiktok', appel: 'Lien en bio', titre: 'publication', usage: 'TikTok, publication normale (cadrage calibré pour ses boutons et sa légende) ; tient aussi sur Reels et Shorts.' },
  pub: { nom: 'swapou-tiktok-pub', appel: 'À toi de *jouer* !', titre: 'publicité', usage: 'TikTok, publicité avec bouton cliquable (le bas de l’image reste libre pour la légende et le bouton).' },
};
const PLAN = {
  graine: 20261128,
  perso: 0,                      // Dimitri
  coups: [
    's1,11,1@600;s9,12,1@600;s8,13,0@600;s10,12,0@600;s8,10,0@600;s10,13,0@600;s7,6,0@600;s8,6,0@600;',
    's7,7,0@600;s5,13,0@600;s4,11,0@600;s0,7,0@600;s10,11,0@600;s8,12,0@600;s6,12,1@600;s2,9,0@600;',
    's10,13,0@600;s2,12,1@600;s5,9,1@600;s10,13,0@600;s6,13,0@600;s7,7,0@600;s4,12,1@600;s0,9,0@600;',
    's9,12,1@600;s5,12,1@600;s9,13,0@600;s11,9,1@600;s0,9,1@600;s10,11,1@600;s6,13,0@600;s2,12,1@600;',
    's4,9,0@600;s9,6,1@600;s2,12,0@600;s9,7,0@600;s7,1,1@600;s0,3,1@600;s7,1,0@600;s8,9,1@600;',
    's1,12,0@600',
  ].join(''),
  ouverture: 39,                 // le coup qui mène à la crise (indice dans le journal)
  colonne: 11,                   // la colonne que le gros combo ne touche pas
  phases: 11,                    // les phases du coup perdant
  gain: 2140,                    // et ses points
  // Les coups qui sauvaient la partie (sur 258, joués un à un) : ce qui
  // rend VRAI le « Tu aurais pu sauver la partie ? » de la fin.
  sauvent: 62,
  // Le curseur hésite : le BON coup (le même fruit, vers le bas), un autre
  // coup qui sauvait, puis il revient sur le fruit — et le pousse à droite.
  leurres: [{ x: 1, y: 12, sens: 1 }, { x: 5, y: 6, sens: 0 }, { x: 1, y: 12, sens: 1 }],
};
const SONS = path.join(K.RACINE, 'public/swapou/sounds');

/*
 * LA MUSIQUE. Celle du Challenge de Swapou est trop gentille pour une
 * partie qui se perd : on en prend une plus tendue dans le stock de
 * Frutiparc — les jeux du site, mêmes auteurs, même univers. Choisies à
 * l'analyse (tempo, mode, densité des attaques), à départager à l'oreille :
 *   rock    Burning Kiwi, « Fruity Rock » (bk04) : rock en ré mineur,
 *           guitares, basse lourde, sans intro (52 s, pas besoin de boucle) ;
 *   boss    Motion Ball 2, la boucle du boss : la mineur, sombre, dense
 *           (6,4 s, bouclée) ;
 *   swapou  celle du Challenge (sol majeur, 81 battements par minute).
 * `volume` met les trois au même niveau moyen (mesuré). `frappe` : l'instant,
 * dans le morceau, d'une attaque forte — calée sur l'entrée du carton final :
 * l'appel à jouer tombe sur le riff, pas au milieu d'une phrase.
 */
const MUSIQUES = {
  rock: { fichier: 'Games/burningKiwi/bk04.mp3', volume: 1.3, frappe: 4.98 },
  boss: { fichier: 'Games/motionBall2/sounds/boss_loop.wav', volume: 0.9, frappe: 0 },
  swapou: { fichier: 'public/swapou/sounds/sound_game.mp3', volume: 1.5, frappe: 0 },
};
const MUSIQUE = 'rock';

// Les bruitages pris ailleurs dans le parc (Kaluga) : le choc de la crise, le
// gong de « Game over » — métallique, il passe sur un haut-parleur de
// téléphone, où un coup sourd disparaît.
const EMPRUNTS = { impact: 'public/kaluga/sons/sGroundHit1.wav', gong: 'public/kaluga/sons/sGong.mp3' };
const fichierSon = (nom) => (EMPRUNTS[nom] ? path.join(K.RACINE, EMPRUNTS[nom]) : path.join(SONS, nom + '.mp3'));

function option(nom) {
  const a = process.argv.find((x) => x === '--' + nom || x.startsWith('--' + nom + '='));
  if (!a) return null;
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : true;
}

async function main() {
  const gabarit = option('pub') ? 'pub' : 'normal';
  const NOM = VERSIONS[gabarit].nom;
  const appel = option('appel') != null ? (option('appel') === true ? '' : option('appel')) : VERSIONS[gabarit].appel;
  const adresse = option('adresse') || 'frutiparc-revival.com';
  const apercu = option('apercu');
  await K.serveur();
  const nav = await K.navigateur();
  try {
    const ouvrir = async () => {
      const page = await M.ouvrirStudio(nav, {
        dossier: '/swapou/',
        fontes: [['PT Banana Split', 'fontes/banana.woff'], ['Impact SW', 'fontes/impact.woff']],
        scripts: ['engine.js', 'assets.js', 'ui.js', 'data.js', 'game.js', 'screens.js', 'revoir.js'],
        code: [path.join(__dirname, 'lib/studio.js'), path.join(__dirname, 'swapou-scene.js')],
        journal: !!option('journal'),
      });
      await page.evaluate(() => SwapouAssets.loadImages());   // eslint-disable-line no-undef
      await page.evaluate((o) => window.SCENE.preparer(o), Object.assign({}, PLAN, { gabarit, appel, adresse, affiches: true }));
      return page;
    };
    const page = await ouvrir();

    if (apercu) {
      // Quelques images, en PNG, pour régler la mise en scène.
      const voulues = String(apercu).split(',').map(Number).sort((a, b) => a - b);
      const dest = option('dossier') || path.join(K.DOSSIER_TEMP, 'teaser-swapou');
      fs.mkdirSync(dest, { recursive: true });
      for (let i = 0, k = 0; k < voulues.length; i++) {
        const r = await page.evaluate(([n, sauter]) => window.SCENE.image(n, sauter), [i, i !== voulues[k]]);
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
    const sortie = path.join(DOSSIER, NOM + '.mp4');

    // Un tour à blanc, sans dessiner : les bruitages, les repères, la durée.
    const scene = await page.evaluate(() => {
      let i = 0;
      for (;;) { const r = window.SCENE.image(i, true); if (!r || r.fin) break; if (++i > 7200) throw new Error('teaser sans fin'); }
      return { images: i, sons: window.SCENE.sons, reperes: window.SCENE.reperes };
    });
    await page.close();
    console.log('  repères :', JSON.stringify(scene.reperes));
    verifierRecit(scene.reperes);

    if (option('remixer')) {
      // Le son seul, sur l'image déjà tournée (la scène est déterministe :
      // mêmes bruitages, mêmes instants).
      if (!fs.existsSync(sortie)) throw new Error('pas encore de vidéo à remixer : ' + sortie);
      const variante = option('variante');
      const dest = variante ? path.join(DOSSIER, `${NOM}-${variante}.mp4`) : sortie;
      const video = path.join(K.DOSSIER_TEMP, 'teaser-swapou-image.mp4');
      fs.mkdirSync(K.DOSSIER_TEMP, { recursive: true });
      require('child_process').execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', sortie, '-map', '0:v', '-c', 'copy', video]);
      if (K.sonder(video).images && K.sonder(video).images !== scene.images) throw new Error('l’image tournée ne dure plus ce que dure la scène : à retourner');
      sonoriser({ video, images: scene.images, sons: scene.sons, reperes: scene.reperes }, dest);
      fs.unlinkSync(video);
      console.log(`  ✔ son refait : ${dest}`);
      return;
    }

    // Quatre morceaux de tailles voisines, coupés sur des changements de plan.
    const coupes = ['cascade', 'sauf', 'defi'].map((k) => Math.round(scene.reperes[k] * M.FPS));
    const film = await M.filmerMorceaux(ouvrir, sortie, coupes, scene.images);
    if (JSON.stringify(film.reperes) !== JSON.stringify(scene.reperes)) throw new Error('le tournage ne retombe pas sur le tour à blanc');
    sonoriser(film, sortie);
    fs.unlinkSync(film.video);

    for (const [nom, png] of Object.entries(film.affiches)) M.ecrireAffiche(png, path.join(DOSSIER, `${NOM}-${nom}.png`));
    const p = K.sonder(sortie);
    // Le manifeste liste les versions déjà tournées.
    M.ecrireManifeste(JEU, Object.values(VERSIONS).filter((v) => fs.existsSync(path.join(DOSSIER, v.nom + '.mp4'))).map((v) => {
      const q = K.sonder(path.join(DOSSIER, v.nom + '.mp4'));
      return {
        fichier: v.nom + '.mp4', type: 'video', titre: `Swapou — teaser « Tu as 3 secondes pour sauver cette partie » (${v.titre})`,
        description: '« Tu as 3 secondes pour sauver cette partie », 3 · 2 · 1 : le plateau touche le plafond, les fruits du haut '
          + 'tremblent, Dimitri a peur. « Suspense… » : le gros combo (' + PLAN.phases + ' phases, +'
          + PLAN.gain.toLocaleString('fr-FR') + ' points, la fin au ralenti) laisse une colonne pleine : « Game over ». Rembobinage jusqu’à '
          + 'la position critique : « Tu aurais pu sauver la partie ? » (' + PLAN.sauvent + ' coups la sauvaient). '
          + 'Carton final : « Prouve-le », gratuit, sans inscription, ' + adresse + ', « ' + v.appel.replace(/\*/g, '') + ' ».',
        usage: v.usage,
        duree: Math.round(q.duree * 100) / 100, fps: Math.round(q.fps), largeur: q.largeur, hauteur: q.hauteur, alpha: false,
        affiche: fs.existsSync(path.join(DOSSIER, v.nom + '-question.png')) ? v.nom + '-question.png' : undefined,
      };
    }));
    console.log(`  ✔ ${sortie} — ${p.largeur}×${p.hauteur}, ${p.duree.toFixed(2)} s`);
  } finally {
    await nav.close();
    K.arreterServeur();
  }
}

/*
 * Le teaser dit des choses précises (« onze phases », « +2 140 », « perdu ») :
 * le tournage doit les avoir montrées. Sinon (le jeu a changé, le journal
 * aussi), on s'arrête plutôt que de publier un récit faux.
 */
function verifierRecit(r) {
  const faux = [];
  if (r.phases !== PLAN.phases) faux.push(`phases : ${r.phases} au lieu de ${PLAN.phases}`);
  if (r.gain !== PLAN.gain) faux.push(`points : ${r.gain} au lieu de ${PLAN.gain}`);
  if (r.finie !== true) faux.push('la partie n’est pas perdue après le coup');
  if (r.retour !== PLAN.ouverture + 1) faux.push('le rembobinage ne revient pas juste avant le coup perdant');
  for (const k of ['crise', 'montee', 'derniere', 'rembobine', 'gong', 'defi', 'carton']) {
    if (typeof r[k] !== 'number') faux.push(`repère « ${k} » absent`);
  }
  if (faux.length) throw new Error('le tournage ne raconte pas le PLAN — ' + faux.join(' ; '));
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
  const nom = option('musique') || MUSIQUE;
  const mus = MUSIQUES[nom];
  if (!mus) throw new Error(`musique inconnue « ${nom} » (connues : ${Object.keys(MUSIQUES).join(', ')})`);
  console.log(`  musique : ${nom} (${mus.fichier})`);
  const pistes = [{
    fichier: path.join(K.RACINE, mus.fichier), debut: 0, boucle: true, fin: r.sauf + 0.15, volume: mus.volume, sortie: 0.12,
    // Elle attaque avec la première image, se retire après la crise (on
    // entend le compte à rebours), revient d'un coup au clic, baisse pendant
    // la montée (le suspense) et SE TAIT sur la colonne.
    enveloppe: [[0, 1], [r.crise, 1], [r.crise + 0.4, 0.6], [r.clic - 0.02, 0.5], [r.clic + 0.05, 0.9],
      [r.montee, 0.9], [r.derniere, 0.4], [r.sauf, 0.3]],
  }, {
    // Elle REPART au défi, et le carton tombe sur sa frappe : l'appel à
    // jouer est le moment le plus plein de la fin (avant, la musique y
    // finissait plus bas que partout ailleurs).
    fichier: path.join(K.RACINE, mus.fichier), debut: r.defi, boucle: true, fin: duree, volume: mus.volume, sortie: 0.35, fondu: 0.03,
    depart: Math.max(0, (mus.frappe || 0) - (r.carton + 0.05 - r.defi)),
    enveloppe: [[r.defi, 0.75], [r.carton, 0.75], [r.carton + 0.05, 1.1], [duree, 1.1]],
  }, {
    // Sous la montée, le vent du jeu : la tension monte pendant que la
    // musique se retire. Il tient pendant la colonne et s’en va avec la chute.
    fichier: path.join(SONS, 'loop_wind.mp3'), debut: r.montee, boucle: true, fin: r.rembobine + 0.1,
    volume: 1.7, fondu: 1.2, sortie: 0.4,
  }, {
    // Le rembobinage : le jingle du combo à l'envers, qui culmine au retour.
    fichier: path.join(SONS, 'sound_combo.mp3'), inverse: true, calerFin: true,
    debut: r.rembobine, fin: r.defi + 0.05, volume: 0.9, fondu: 0.15,
  }];
  const absents = new Set();
  const sons = M.espacer(film.sons, 0.06);
  console.log(`  bruitages : ${sons.length} gardés sur ${film.sons.length}`);
  for (const [instant, nom, volume] of sons) {
    const f = fichierSon(nom);
    if (!fs.existsSync(f)) { absents.add(nom); continue; }
    // Le gong résonne trois secondes : le rembobinage lui coupe la parole.
    const coupe = nom === 'gong' ? { fin: r.rembobine + 0.15, sortie: 0.2 } : null;
    pistes.push(Object.assign({ fichier: f, debut: instant, volume: 0.85 * volume }, coupe));
  }
  if (absents.size) console.warn('  sons introuvables : ' + [...absents].join(', '));
  const wav = path.join(K.DOSSIER_TEMP, 'teaser-swapou.wav');
  fs.mkdirSync(path.dirname(wav), { recursive: true });
  M.mixer(pistes, duree, wav);
  M.reunir(film.video, wav, sortie);
  fs.unlinkSync(wav);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
