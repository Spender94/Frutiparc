/*
 * Kit bande-annonce — section « teasers » : la boîte à outils du montage.
 *
 * Un TEASER, c'est une publicité courte pour les réseaux (TikTok, Reels,
 * Shorts) : 15 à 20 secondes, en VERTICAL 1080 × 1920, le jeu dès la première
 * image, des textes d'accroche, du son. Les plans du kit (section jeux-a) sont
 * des rushes à monter soi-même ; ici, le montage est fait — caméra, ralentis,
 * textes, carton final —, et la vidéo sort prête à publier.
 *
 * Comment c'est filmé : le vrai jeu tourne dans une page de STUDIO (même
 * origine que le site local, pour ses dessins et ses fontes), dessiné dans
 * une toile hors écran ; la scène du teaser (un script par jeu, côté page)
 * pilote la partie image par image et compose chaque image 1080 × 1920 dans
 * une toile visible. Ici, côté Node, on demande une image, on la capture
 * (Page.captureScreenshot, sans perte), on la pousse dans ffmpeg — rien
 * n'est écrit sur le disque entre les deux. Le temps est celui des images
 * demandées (60 par seconde de vidéo), pas celui de la machine.
 *
 * Le SON : la scène note chaque bruitage que le jeu joue (et ceux qu'elle
 * ajoute), à son instant dans la vidéo. On les mixe ici, en Node, sur la
 * musique — échantillon par échantillon, à 48 kHz —, puis ffmpeg écrit le
 * fichier final : H.264 (High, yuv420p) + AAC, index en tête. C'est ce que
 * TikTok, Instagram et YouTube acceptent tels quels.
 *
 * Réutilise le serveur local, le navigateur et la capture de jeux-a/lib/commun.js.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const K = require('../../jeux-a/lib/commun');

const SORTIE = process.env.KIT_TEASERS || path.join(path.dirname(K.SORTIE), 'teasers');
const LARGEUR = 1080, HAUTEUR = 1920, FPS = 60;
const FREQ = 48000;

/*
 * La page de studio : la toile du teaser, les fontes du jeu, et ses scripts.
 * On se place d'abord sur une page du site (le même dossier que le jeu), puis
 * on remplace son contenu : les chemins relatifs du jeu se résolvent comme
 * dans sa vraie page, et rien de ce que la vraie page démarre ne tourne.
 *
 * Math.random y est remplacé, AVANT les scripts du jeu, par un tirage à
 * graine (o.hasard) : les particules, les secousses et le choix des sons
 * d'un jeu en dépendent. Le teaser devient reproductible à l'image près —
 * et le son refait seul (--remixer) tombe exactement sur l'image tournée.
 */
async function ouvrirStudio(nav, o) {
  const page = await K.nouvellePage(nav, { largeur: LARGEUR, hauteur: HAUTEUR, horloge: false, journal: !!o.journal });
  await page.goto(K.BASE + o.dossier + (o.ancre || 'PLAN.md'));
  const fontes = (o.fontes || []).map(([nom, fichier]) =>
    `@font-face{font-family:"${nom}";src:url("${fichier}") format("woff");font-display:block}`).join('\n');
  const graine = (o.hasard == null ? 20261220 : o.hasard) >>> 0;
  const hasard = `<script>(function(){var a=${graine};Math.random=function(){a=(a+0x6D2B79F5)>>>0;var t=a;`
    + 't=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};})();</script>';
  const scripts = [hasard].concat((o.scripts || []).map((s) => `<script src="${s}"></script>`)).join('\n');
  await page.setContent(`<!doctype html><html lang="fr"><head><meta charset="utf-8">
<style>${fontes}
html,body{margin:0;background:#000;overflow:hidden}
canvas#teaser{display:block;width:${LARGEUR}px;height:${HAUTEUR}px}</style></head>
<body><canvas id="teaser" width="${LARGEUR}" height="${HAUTEUR}"></canvas>
${scripts}</body></html>`, { waitUntil: 'load' });
  for (const f of o.code || []) await page.addScriptTag({ content: fs.readFileSync(f, 'utf8') });
  // Les fontes : chargées pour de bon avant la première image (une fonte
  // de repli sur la première seconde se verrait).
  await page.evaluate(async (noms) => {
    await Promise.all(noms.map((n) => document.fonts.load('64px "' + n + '"')));
    await document.fonts.ready;
  }, (o.fontes || []).map((f) => f[0]));
  return page;
}

/*
 * L'ENCODAGE. Les PNG sont en RVB : sans consigne, ffmpeg les convertit avec
 * la matrice BT.601 et n'écrit rien dans le fichier — or un lecteur prend une
 * vidéo HD sans étiquette pour du BT.709 : les rouges et les verts glissent.
 * On convertit donc en BT.709 et on le dit.
 */
const ENCODAGE = {
  fps: FPS,
  filtre: 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
  codec: ['-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-threads', '3',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'],
};

/*
 * LE TOURNAGE À PLUSIEURS. Une scène dont `image(i, true)` avance sans
 * dessiner peut être filmée en morceaux, une page par morceau : chacune
 * avance vite jusqu'à son début, puis filme. `coupes` : les images où
 * commencent les morceaux — à prendre sur un CHANGEMENT DE PLAN (les petits
 * hasards du dessin, une secousse, y repartent autrement). `ouvrir()` rend
 * une page prête (studio ouvert, scène préparée). Même résultat que
 * filmerScene.
 */
async function filmerMorceaux(ouvrir, fichier, coupes, total) {
  const t0 = Date.now();
  const clip = { x: 0, y: 0, width: LARGEUR, height: HAUTEUR };
  const affiches = {};
  let bilan = null;
  const debuts = [0].concat(coupes);
  const morceaux = await Promise.all(debuts.map(async (a, n) => {
    const b = n + 1 < debuts.length ? debuts[n + 1] : total;
    const page = await ouvrir();
    const tmp = fichier.replace(/\.mp4$/, `.morceau${n}.mp4`);
    const enc = K.encodeur(tmp, Object.assign({}, ENCODAGE, { codec: ENCODAGE.codec.map((x, k, l) => (l[k - 1] === '-threads' ? '1' : x)) }));
    await page.evaluate((k) => { for (let i = 0; i < k; i++) window.SCENE.image(i, true); }, a);
    for (let i = a; i < b; i++) {
      const r = await page.evaluate((k) => window.SCENE.image(k), i);
      if (!r || r.fin) throw new Error(`le morceau ${n} finit trop tôt (image ${i})`);
      const png = await K.capture(page, clip);
      await enc.ecrire(png);
      if (r.affiche) affiches[r.affiche] = png;
    }
    await enc.fermer();
    if (n === debuts.length - 1) {
      const r = await page.evaluate((k) => window.SCENE.image(k), b);
      if (r && !r.fin) throw new Error('la scène continue après la dernière image attendue');
      bilan = await page.evaluate(() => ({ sons: window.SCENE.sons, reperes: window.SCENE.reperes || {} }));
    }
    await page.close();
    return tmp;
  }));
  // Bout à bout, sans ré-encoder (mêmes réglages partout).
  const liste = fichier.replace(/\.mp4$/, '.morceaux.txt');
  const video = fichier.replace(/\.mp4$/, '.video.mp4');
  fs.writeFileSync(liste, morceaux.map((f) => `file '${f}'`).join('\n') + '\n');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', liste, '-c', 'copy', video]);
  for (const f of morceaux.concat(liste)) fs.unlinkSync(f);
  console.log(`  ✔ images : ${total} (${(total / FPS).toFixed(2)} s) en ${((Date.now() - t0) / 1000).toFixed(0)} s, ${debuts.length} pages`);
  return { video, images: total, sons: bilan.sons, reperes: bilan.reperes, affiches };
}

/**
 * Filme la scène : `window.SCENE.image(i)` compose l'image i et rend false
 * quand le teaser est fini. Rend { images, sons, reperes } — les sons notés
 * par la scène ([instant s, nom, volume]) et ses repères (pour l'affiche).
 */
async function filmerScene(page, fichier, o) {
  const opts = o || {};
  const tmp = fichier.replace(/\.mp4$/, '.video.mp4');
  const enc = K.encodeur(tmp, ENCODAGE);
  const clip = { x: 0, y: 0, width: LARGEUR, height: HAUTEUR };
  const t0 = Date.now();
  const affiches = {};
  for (let i = 0; ; i++) {
    const r = await page.evaluate((k) => window.SCENE.image(k), i);
    if (!r || r.fin) break;
    const png = await K.capture(page, clip);
    await enc.ecrire(png);
    if (r.affiche) affiches[r.affiche] = png;
    if (i % 120 === 0) process.stdout.write(`  … ${(i / FPS).toFixed(1)} s (${r.etape || ''})\n`);
    if (i > FPS * 120) throw new Error('teaser sans fin');
  }
  await enc.fermer();
  const bilan = await page.evaluate(() => ({ sons: window.SCENE.sons, reperes: window.SCENE.reperes || {} }));
  console.log(`  ✔ images : ${enc.images} (${(enc.images / FPS).toFixed(2)} s) en ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  return { video: tmp, images: enc.images, sons: bilan.sons, reperes: bilan.reperes, affiches };
}

// ─── Le son ────────────────────────────────────────────────────────────────

// Un fichier son décodé en flottants 48 kHz stéréo entrelacés.
const cacheSons = new Map();
function decoder(fichier) {
  if (cacheSons.has(fichier)) return cacheSons.get(fichier);
  const brut = execFileSync('ffmpeg', ['-v', 'error', '-i', fichier, '-f', 'f32le', '-ac', '2', '-ar', String(FREQ), '-'], { maxBuffer: 1 << 30 });
  const f = new Float32Array(brut.buffer, brut.byteOffset, brut.byteLength / 4);
  const copie = new Float32Array(f);         // alignée, à nous
  cacheSons.set(fichier, copie);
  return copie;
}

// Un son (stéréo entrelacée) à l'envers — une copie : le cache garde l'endroit.
function inverser(s) {
  const n = s.length / 2, r = new Float32Array(s.length);
  for (let i = 0; i < n; i++) { r[2 * i] = s[2 * (n - 1 - i)]; r[2 * i + 1] = s[2 * (n - 1 - i) + 1]; }
  return r;
}

/*
 * Le mix. `pistes` : [{ fichier, debut (s), volume, boucle?, fin? (s),
 * fondu? (s, entrée), sortie? (s, durée du fondu de sortie avant `fin`),
 * enveloppe?: [[t, gain]…] (gain de la piste, linéaire entre les points),
 * inverse? (le son joué à l'envers : un rembobinage), calerFin? (le son
 * est placé pour FINIR à `fin` ; on n'en entend que la queue, depuis
 * `debut`), depart? (s : où commencer DANS le fichier) }].
 * La somme passe ensuite dans un LIMITEUR (voir limiter) : les rafales de
 * bruitages d'une cascade restent sous le plafond sans grésiller, et le
 * reste du teaser garde son volume.
 */
function mixer(pistes, duree, sortieWav) {
  const n = Math.ceil(duree * FREQ);
  const mix = new Float32Array(n * 2);
  for (const p of pistes) {
    const s = p.inverse ? inverser(decoder(p.fichier)) : decoder(p.fichier);
    const len = s.length / 2;
    const debut = Math.round(p.debut * FREQ);
    const d0 = (p.calerFin ? Math.round(p.fin * FREQ) - len : debut) - Math.round((p.depart || 0) * FREQ);
    const fin = Math.min(n, p.fin != null ? Math.round(p.fin * FREQ) : (p.boucle ? n : d0 + len));
    const env = p.enveloppe || null;
    let k = 0;
    const gainA = (t) => {
      if (!env) return 1;
      while (k < env.length - 2 && env[k + 1][0] <= t) k++;
      const [ta, ga] = env[k], [tb, gb] = env[Math.min(k + 1, env.length - 1)];
      if (t <= ta) return ga;
      if (t >= tb) return gb;
      return ga + (gb - ga) * (t - ta) / (tb - ta);
    };
    for (let i = Math.max(0, d0, debut); i < fin; i++) {
      let j = i - d0;
      if (p.boucle) j %= len; else if (j >= len) break;
      const t = i / FREQ;
      let g = p.volume == null ? 1 : p.volume;
      if (p.fondu && t - p.debut < p.fondu) g *= Math.max(0, (t - p.debut) / p.fondu);
      if (p.sortie && p.fin != null && p.fin - t < p.sortie) g *= Math.max(0, (p.fin - t) / p.sortie);
      if (env) g *= gainA(t);
      mix[2 * i] += s[2 * j] * g;
      mix[2 * i + 1] += s[2 * j + 1] * g;
    }
  }
  const bilan = limiter(mix, n);
  console.log(`  mix : crête ${bilan.creteDb.toFixed(1)} dB avant limiteur, ${bilan.reductionDb.toFixed(1)} dB retirés au plus fort`);
  const pcm = Buffer.alloc(n * 2 * 2);
  for (let i = 0; i < mix.length; i++) {
    pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(mix[i] * 32767))), 2 * i);
  }
  const entete = Buffer.alloc(44);
  entete.write('RIFF', 0); entete.writeUInt32LE(36 + pcm.length, 4); entete.write('WAVE', 8);
  entete.write('fmt ', 12); entete.writeUInt32LE(16, 16); entete.writeUInt16LE(1, 20); entete.writeUInt16LE(2, 22);
  entete.writeUInt32LE(FREQ, 24); entete.writeUInt32LE(FREQ * 4, 28); entete.writeUInt16LE(4, 32); entete.writeUInt16LE(16, 34);
  entete.write('data', 36); entete.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(sortieWav, Buffer.concat([entete, pcm]));
  return sortieWav;
}

/*
 * LE LIMITEUR. Un gain commun aux deux canaux, qui ne laisse aucun
 * échantillon dépasser PLAFOND (−1,5 dB : la marge que l'AAC mange en
 * débordant un peu au décodage).
 *   1. pour chaque échantillon, le gain qu'il faudrait (PLAFOND / crête) ;
 *   2. le plus petit sur les 5 ms qui VIENNENT (anticipation : le gain est
 *      déjà baissé quand le pic arrive) ;
 *   3. lissé sur ces mêmes 5 ms (une rampe, pas une marche : pas de clic) —
 *      la moyenne d'un creux reste sous le gain voulu au pic ;
 *   4. une remontée lente (≈ 150 ms) après le pic, pour que le gain ne
 *      « pompe » pas d'un pop à l'autre.
 * Rend la crête d'entrée et la plus forte baisse, en dB.
 */
function limiter(mix, n) {
  const PLAFOND = 0.84, ANTICIPE = Math.round(0.005 * FREQ);
  const remonte = 1 - Math.exp(-1 / (0.15 * FREQ));
  const voulu = new Float32Array(n);
  let crete = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(Math.abs(mix[2 * i]), Math.abs(mix[2 * i + 1]));
    crete = Math.max(crete, a);
    voulu[i] = a > PLAFOND ? PLAFOND / a : 1;
  }
  // 2. minimum glissant sur [i, i + ANTICIPE] (file monotone).
  const creux = new Float32Array(n);
  const file = new Int32Array(n + ANTICIPE + 1);
  let tete = 0, queue = 0, j = 0;
  for (let i = 0; i < n; i++) {
    const fin = Math.min(n - 1, i + ANTICIPE);
    for (; j <= fin; j++) {
      while (queue > tete && voulu[file[queue - 1]] >= voulu[j]) queue--;
      file[queue++] = j;
    }
    while (file[tete] < i) tete++;
    creux[i] = voulu[file[tete]];
  }
  // 3 et 4. moyenne sur [i − ANTICIPE + 1, i], puis remontée lente.
  let somme = 0, g = 1, pire = 1;
  for (let i = 0; i < n; i++) {
    somme += creux[i];
    if (i >= ANTICIPE) somme -= creux[i - ANTICIPE];
    const moyenne = somme / Math.min(i + 1, ANTICIPE);
    g = Math.min(moyenne, g + (1 - g) * remonte);
    pire = Math.min(pire, g);
    let l = mix[2 * i] * g, r = mix[2 * i + 1] * g;
    mix[2 * i] = Math.max(-PLAFOND, Math.min(PLAFOND, l));          // filet : jamais au-dessus
    mix[2 * i + 1] = Math.max(-PLAFOND, Math.min(PLAFOND, r));
  }
  return { creteDb: 20 * Math.log10(crete || 1e-9), reductionDb: 20 * Math.log10(pire) };
}

/*
 * Les bruitages notés, éclaircis : d'une même famille (« sound_pop1 » et
 * « sound_pop2 » en sont une), un seul par `ecart` secondes. Le jeu en
 * accéléré en lance des dizaines à la seconde ; le reste est inaudible,
 * il ne ferait que du bruit.
 */
function espacer(sons, ecart) {
  const dernier = new Map();
  const gardes = [];
  for (const s of [...sons].sort((a, b) => a[0] - b[0])) {
    const famille = String(s[1]).replace(/\d+$/, '');
    const avant = dernier.get(famille);
    if (avant != null && s[0] - avant < ecart) continue;
    dernier.set(famille, s[0]);
    gardes.push(s);
  }
  return gardes;
}

/** La vidéo (déjà encodée) et le son mixé, réunis : H.264 + AAC, index en tête. */
function reunir(video, wav, sortie) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-i', wav, '-map', '0:v', '-map', '1:a',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', sortie]);
  return sortie;
}

/** Une image PNG de l'affiche (couverture de la vidéo). */
function ecrireAffiche(png, fichier) { fs.mkdirSync(path.dirname(fichier), { recursive: true }); fs.writeFileSync(fichier, png); }

// ─── Le manifeste de la section ────────────────────────────────────────────

function ecrireManifeste(jeu, elements) {
  const dossier = path.join(SORTIE, jeu);
  fs.mkdirSync(dossier, { recursive: true });
  const els = elements.map((e) => Object.assign({ jeu }, e, { fichier: path.posix.join(jeu, e.fichier) },
    e.affiche ? { affiche: path.posix.join(jeu, e.affiche) } : {}));
  fs.writeFileSync(path.join(dossier, 'manifest-partiel.json'), JSON.stringify(els, null, 2) + '\n');
  const tous = [];
  for (const nom of fs.readdirSync(SORTIE)) {
    const f = path.join(SORTIE, nom, 'manifest-partiel.json');
    if (fs.existsSync(f)) tous.push(...JSON.parse(fs.readFileSync(f, 'utf8')));
  }
  fs.writeFileSync(path.join(SORTIE, 'manifest.json'), JSON.stringify({
    section: 'teasers',
    titre: 'Teasers — publicités verticales prêtes à publier',
    texte: 'Des publicités courtes (15 à 20 s) pour TikTok, Instagram Reels et YouTube Shorts : 1080 × 1920, ' +
      '60 i/s, H.264 + AAC, son compris. Filmées dans le vrai jeu : une vraie partie (jouée par l’IA du jeu), ' +
      'rejouée image par image — rien n’est truqué dans le jeu, seul le rythme est monté (ralentis, accélérés), ' +
      'avec la caméra, les textes et le carton final.',
    elements: tous,
  }, null, 2) + '\n');
}

module.exports = { K, SORTIE, LARGEUR, HAUTEUR, FPS, FREQ, ouvrirStudio, filmerScene, filmerMorceaux, mixer, limiter, espacer, reunir, ecrireAffiche, ecrireManifeste, decoder };
