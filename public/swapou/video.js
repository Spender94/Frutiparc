/*
 * SWAPOU — LA VIDÉO D'UNE PARTIE REVUE (MP4)
 * ══════════════════════════════════════════
 *
 * « Comme si la partie avait été enregistrée par une capture d'écran
 * vidéo. » Une capture d'écran filme en temps réel ce que l'écran montre ;
 * ici on n'a pas besoin d'attendre : la partie se rejoue (revoir.js) image
 * par image, chaque image est dessinée par le VRAI jeu sur un canevas hors de
 * la page, et le navigateur la compresse aussitôt (WebCodecs, H.264). Une
 * partie de dix minutes se fabrique en une ou deux minutes, sans saccade
 * possible : aucune image n'est sautée, il y en a exactement quarante par
 * seconde — la cadence du jeu.
 *
 * LE SON est celui que le joueur entendait : la musique du Challenge et les
 * bruitages, aux images où le jeu les a joués. Pendant le rendu, on prend la
 * place de SwapouAssets.play / playMusic / stopMusic : rien ne sonne, tout se
 * note (le son, l'instant). Puis on mixe ces sons hors ligne
 * (OfflineAudioContext), dix secondes à la fois — une partie entière d'un
 * coup tiendrait des centaines de mégaoctets en mémoire —, et on les
 * compresse (AudioEncoder : AAC si le navigateur le sait, Opus sinon ; sans
 * l'un ni l'autre, la vidéo part muette).
 *
 * L'EXTRAIT : du coup A au coup B. La partie est rejouée sans rien montrer
 * jusqu'à la réflexion du coup A (Rejeu.allerAuCoup), filmée jusqu'à ce que
 * le coup B ait fini de tomber — plus une seconde —, ou jusqu'à l'écran de
 * fin s'il vient avant. Une première passe, sans dessin, compte les images :
 * de quoi donner une barre d'avancement juste et une taille estimée.
 *
 * Le fichier est écrit par mp4.js. Navigateur seulement (WebCodecs).
 */
(function (root) {
  'use strict';
  const R = root.SwapouRevoir;
  const IPS = 40;                         // la cadence du jeu, et de la vidéo
  const IMAGE_US = 1e6 / IPS;
  const QUEUE = IPS;                      // une seconde après le dernier coup de l'extrait
  const FIN_ECRAN = 4 * IPS;              // l'écran de fin : quatre secondes
  const CLE_TOUTES = 2 * IPS;             // une image clé toutes les deux secondes
  const FREQ = 48000;
  const MORCEAU_S = 10;                   // le son se mixe par morceaux de dix secondes
  // H.264 niveau 4.0 (jusqu'à 1400 × 960 à 40 i/s) : High, Main, puis Baseline.
  const CODECS_VIDEO = ['avc1.640028', 'avc1.4D4028', 'avc1.42E028'];

  const pause = () => new Promise((ok) => setTimeout(ok, 0));
  // Une copie des octets d'un BufferSource (ArrayBuffer ou vue).
  const octets = (b) => (b instanceof ArrayBuffer ? new Uint8Array(b.slice(0))
    : new Uint8Array(b.buffer, b.byteOffset, b.byteLength).slice());

  // Ce que ce navigateur sait faire : { video: codec | null, audio: 'aac' | 'opus' | null }.
  async function possibilites(largeur, hauteur, debit) {
    const r = { video: null, audio: null, raison: '' };
    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
      r.raison = 'ce navigateur ne sait pas fabriquer de vidéo (WebCodecs) — essayez Chrome, Edge ou Safari récents';
      return r;
    }
    for (const codec of CODECS_VIDEO) {
      try {
        const s = await VideoEncoder.isConfigSupported(configVideo(codec, largeur, hauteur, debit));
        if (s && s.supported) { r.video = codec; break; }
      } catch (e) { /* le suivant */ }
    }
    if (!r.video) r.raison = 'ce navigateur ne sait pas compresser en H.264';
    if (typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined' && typeof OfflineAudioContext !== 'undefined') {
      for (const [nom, codec] of [['aac', 'mp4a.40.2'], ['opus', 'opus']]) {
        try {
          const s = await AudioEncoder.isConfigSupported(configAudio(codec));
          if (s && s.supported) { r.audio = nom; break; }
        } catch (e) { /* le suivant */ }
      }
    }
    return r;
  }
  function configVideo(codec, largeur, hauteur, debit) {
    return { codec, width: largeur, height: hauteur, bitrate: debit, framerate: IPS,
      bitrateMode: 'variable', latencyMode: 'quality', avc: { format: 'avc' } };
  }
  function configAudio(codec) {
    return { codec, sampleRate: FREQ, numberOfChannels: 2, bitrate: 128000 };
  }

  /*
   * La fenêtre de l'extrait, image de jeu par image de jeu. `surImage(n)` est
   * appelée après chaque image ; la boucle s'arrête quand l'extrait est fini.
   * La même règle sert à compter (première passe) et à filmer (seconde).
   */
  function parcourir(rejeu, de, a, surImage) {
    rejeu.allerAuCoup(de);
    let n = 0, queue = 0;
    for (;;) {
      if (!rejeu.pas()) break;
      n++;
      if (surImage && surImage(n) === false) break;
      if (rejeu.fini()) { if (rejeu.imagesFin >= FIN_ECRAN) break; }
      else if (rejeu.i >= a && rejeu.libre()) { if (++queue >= QUEUE) break; }
    }
    return n;
  }

  // Le nombre d'images de la vidéo, pour la barre et la taille estimée.
  function mesurer(SW, partie, o) {
    const rejeu = new R.Rejeu(SW, partie, { attente: o.attente });
    const A = SW.A, play = A.play;
    A.play = function () {};
    try {
      const jeu = parcourir(rejeu, o.de, o.a);
      return { imagesJeu: jeu, images: Math.ceil(jeu / o.vitesse), erreur: rejeu.erreur };
    } finally { A.play = play; }
  }

  /**
   * Fabrique la vidéo. `o` :
   *   de, a        l'extrait (numéros de coups, à partir de 1, a compris)
   *   vitesse      1, 2, 4 : images de jeu par image de vidéo
   *   attente      la règle des réflexions (cf. Rejeu, options.attente)
   *   largeur, hauteur, debit
   *   son, souris  booléens
   *   avancement(etape, fait, total), annule() → booléen
   * Rend { blob, duree, taille, audio, codec }.
   */
  async function fabriquer(SW, partie, o) {
    const vitesse = Math.max(1, Math.round(o.vitesse || 1));
    const poss = await possibilites(o.largeur, o.hauteur, o.debit);
    if (!poss.video) throw new Error(poss.raison);
    const avance = o.avancement || function () {};
    const annule = o.annule || function () { return false; };
    const mesure = mesurer(SW, partie, Object.assign({}, o, { vitesse }));
    if (mesure.erreur) throw new Error(mesure.erreur);
    const total = mesure.images;

    // ── Les images ──
    const toile = document.createElement('canvas');
    toile.width = o.largeur; toile.height = o.hauteur;
    const ctx = toile.getContext('2d');
    const k = o.largeur / SW.D.DOCWIDTH;
    const images = [];
    let description = null, erreurVideo = null;
    const enc = new VideoEncoder({
      output: (chunk, meta) => {
        const d = new Uint8Array(chunk.byteLength);
        chunk.copyTo(d);
        images.push({ donnees: d, pts: chunk.timestamp, duree: chunk.duration || IMAGE_US, cle: chunk.type === 'key' });
        if (meta && meta.decoderConfig && meta.decoderConfig.description && !description) {
          description = octets(meta.decoderConfig.description);
        }
      },
      error: (e) => { erreurVideo = e; },
    });
    enc.configure(configVideo(poss.video, o.largeur, o.hauteur, o.debit));

    // Les sons, notés au lieu d'être joués : [instant en s, nom].
    const A = SW.A;
    const sons = [], musiques = [];
    const orig = { play: A.play, playMusic: A.playMusic, stopMusic: A.stopMusic };
    let t = 0;
    A.stopMusic();
    const rejeu = new R.Rejeu(SW, partie, { attente: o.attente });
    let j = 0;                       // l'image de la vidéo
    try {
      // Tout se note, que la page ait coupé son haut-parleur ou non : c'est
      // la case « son » de la vidéo qui décide.
      A.play = function (nom) { sons.push([t, nom]); };
      A.playMusic = function (nom) { musiques.push([t, nom]); };
      A.stopMusic = function () { musiques.push([t, null]); };
      // La musique qui joue déjà : celle du Challenge, depuis le début de la
      // partie. Un extrait qui commence au premier coup l'ouvre comme le jeu,
      // sur un fondu d'une seconde.
      musiques.push([0, A.MUSIC_CHALLENGE, o.de <= 1]);
      let pasDansImage = 0;
      const dessiner = async () => {
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.clearRect(0, 0, SW.D.DOCWIDTH, SW.D.DOCHEIGHT);
        SW.Manager.draw(ctx);
        if (o.souris && !rejeu.fini()) R.dessinerSouris(ctx, rejeu.souris, rejeu.sourisEnfoncee());
        const f = new VideoFrame(toile, { timestamp: Math.round(j * IMAGE_US), duration: Math.round(IMAGE_US) });
        enc.encode(f, { keyFrame: j % CLE_TOUTES === 0 });
        f.close();
        j++;
        // Le compresseur a sa file : on ne la laisse pas grossir sans fin.
        while (enc.encodeQueueSize > 6) await new Promise((ok) => setTimeout(ok, 1));
      };
      let attenteUi = 0;
      // La seconde passe, filmée — la règle de `parcourir`, déroulée à la main
      // pour attendre le compresseur entre deux images. L'instant d'un son est
      // celui de l'image de VIDÉO où il tombe (à vitesse 2, une seconde de jeu
      // en dure une demie).
      rejeu.allerAuCoup(o.de);
      // Le saut a rejoué le début de la partie : ce qu'il a noté (la musique
      // de la nouvelle partie) n'est pas dans l'extrait.
      sons.length = 0;
      musiques.length = 1;
      let queue = 0;
      for (;;) {
        t = j / IPS;
        if (!rejeu.pas()) break;
        pasDansImage++;
        let fin = false;
        if (rejeu.fini()) { if (rejeu.imagesFin >= FIN_ECRAN) fin = true; }
        else if (rejeu.i >= o.a && rejeu.libre()) { if (++queue >= QUEUE) fin = true; }
        if (pasDansImage >= vitesse || fin) {
          pasDansImage = 0;
          await dessiner();
          if (erreurVideo) throw erreurVideo;
          if (++attenteUi >= 8) {
            attenteUi = 0;
            avance('images', j, total);
            await pause();
            if (annule()) throw new Error('annulé');
          }
        }
        if (fin) break;
      }
      if (rejeu.erreur) throw new Error(rejeu.erreur);
      avance('images', j, j);
      await enc.flush();
      if (erreurVideo) throw erreurVideo;
    } finally {
      A.play = orig.play; A.playMusic = orig.playMusic; A.stopMusic = orig.stopMusic;
      try { enc.close(); } catch (e) { /* déjà fermé */ }
    }
    if (!description) throw new Error('le compresseur n’a pas rendu sa configuration (avcC)');
    const duree = j / IPS;

    // ── Le son ──
    let audio = null;
    if (o.son && poss.audio) {
      avance('son', 0, 1);
      audio = await fabriquerSon(SW, sons, musiques, duree, poss.audio, (f, tt) => avance('son', f, tt), annule).catch((e) => {
        console.warn('[Swapou vidéo] son abandonné :', e);
        return null;
      });
    }

    // ── Le fichier ──
    avance('fichier', 0, 1);
    await pause();
    const r = root.SwapouMp4.fabriquer({
      video: { largeur: o.largeur, hauteur: o.hauteur, description, echantillons: images },
      audio,
    });
    const blob = new Blob(r.parties, { type: 'video/mp4' });
    return { blob, duree, taille: r.taille, audio: audio ? audio.codec : null, codec: poss.video, images: j };
  }

  // Les sons du jeu, décodés une fois (et rééchantillonnés à 48 kHz).
  const tampons = {};
  async function tampon(nom) {
    if (tampons[nom]) return tampons[nom];
    const r = await fetch('sounds/' + nom + '.mp3');
    if (!r.ok) throw new Error('son introuvable : ' + nom);
    const brut = await r.arrayBuffer();
    const oc = new OfflineAudioContext(2, FREQ, FREQ);
    tampons[nom] = await new Promise((ok, non) => {
      const p = oc.decodeAudioData(brut, ok, non);
      if (p && p.then) p.then(ok, non);
    });
    return tampons[nom];
  }

  /*
   * Le mixage, morceau par morceau : chaque morceau de dix secondes reçoit
   * les bruitages qui le touchent (y compris ceux partis juste avant, dont la
   * queue déborde), et la musique qui jouait, prise à la bonne position de sa
   * boucle. Puis le compresseur audio, morceau après morceau.
   */
  async function fabriquerSon(SW, sons, musiques, duree, genre, avance, annule) {
    const noms = new Set(sons.map((s) => s[1]));
    for (const m of musiques) if (m[1]) noms.add(m[1]);
    for (const nom of noms) await tampon(nom).catch(() => null);
    // La musique en intervalles : [début, fin, nom, fondu].
    const plages = [];
    for (let i = 0; i < musiques.length; i++) {
      const [d, nom, fondu] = musiques[i];
      const suite = musiques[i + 1];
      if (nom && tampons[nom]) plages.push([d, suite ? suite[0] : Infinity, nom, !!fondu]);
    }
    const sorties = [];
    let description = null, erreur = null;
    const enc = new AudioEncoder({
      output: (chunk, meta) => {
        const d = new Uint8Array(chunk.byteLength);
        chunk.copyTo(d);
        sorties.push({ donnees: d, pts: chunk.timestamp, duree: chunk.duration });
        if (meta && meta.decoderConfig && meta.decoderConfig.description && !description) {
          description = octets(meta.decoderConfig.description);
        }
      },
      error: (e) => { erreur = e; },
    });
    enc.configure(configAudio(genre === 'aac' ? 'mp4a.40.2' : 'opus'));
    const nMorceaux = Math.ceil(duree / MORCEAU_S);
    try {
      for (let c = 0; c < nMorceaux; c++) {
        if (annule()) throw new Error('annulé');
        const s0 = c * MORCEAU_S;
        const long = Math.min(MORCEAU_S, duree - s0);
        const echantillons = Math.max(1, Math.round(long * FREQ));
        const oc = new OfflineAudioContext(2, echantillons, FREQ);
        for (const [ts, nom] of sons) {
          const b = tampons[nom];
          if (!b || ts >= s0 + long || ts + b.duration <= s0) continue;
          const src = oc.createBufferSource();
          src.buffer = b;
          src.connect(oc.destination);
          if (ts >= s0) src.start(ts - s0); else src.start(0, s0 - ts);
        }
        for (const [d, f, nom, fondu] of plages) {
          if (d >= s0 + long || f <= s0) continue;
          const b = tampons[nom];
          const src = oc.createBufferSource();
          src.buffer = b;
          src.loop = true;
          const g = oc.createGain();
          // Le fondu d'entrée d'une seconde de SwapouAssets.playMusic.
          if (fondu && s0 < d + 1) {
            const debut = Math.max(0, d - s0);
            const niveau0 = Math.max(0, Math.min(1, s0 - d));
            g.gain.setValueAtTime(niveau0, debut);
            g.gain.linearRampToValueAtTime(1, d + 1 - s0);
          }
          src.connect(g);
          g.connect(oc.destination);
          const depuis = Math.max(d, s0);
          src.start(depuis - s0, (depuis - d) % b.duration);
          if (f < s0 + long) src.stop(f - s0);
        }
        const rendu = await oc.startRendering();
        const n = rendu.length;
        const plan = new Float32Array(n * 2);
        plan.set(rendu.getChannelData(0), 0);
        plan.set(rendu.numberOfChannels > 1 ? rendu.getChannelData(1) : rendu.getChannelData(0), n);
        adoucir(plan);
        const ad = new AudioData({ format: 'f32-planar', sampleRate: FREQ, numberOfFrames: n, numberOfChannels: 2,
          timestamp: Math.round(s0 * 1e6), data: plan });
        enc.encode(ad);
        ad.close();
        if (erreur) throw erreur;
        avance(c + 1, nMorceaux);
        await pause();
      }
      await enc.flush();
      if (erreur) throw erreur;
    } finally {
      try { enc.close(); } catch (e) { /* déjà fermé */ }
    }
    return { codec: genre, frequence: FREQ, canaux: 2, description, echantillons: sorties, debit: 128000 };
  }

  /*
   * LA SATURATION. La musique et les bruitages s'additionnent à plein volume,
   * comme dans le jeu : sur les gros combos, la somme dépasse 1 — le
   * haut-parleur du joueur l'écrêtait, l'encodeur en ferait un grésillement.
   * Les « pop » des fruits sont déjà à 0 dB, et plusieurs éclatent ensemble.
   * On baisse donc le tout de 4,4 dB (VOLUME), puis on arrondit le haut de la
   * courbe (au-dessus de SEUIL, une tangente hyperbolique qui tend vers 1,
   * raccordée sans cassure) : un geste échantillon par échantillon, sans
   * mémoire, donc sans couture entre deux morceaux de dix secondes — ce
   * qu'un compresseur, lui, laisserait.
   */
  const VOLUME = 0.6, SEUIL = 0.8;
  function adoucir(t) {
    const marge = 1 - SEUIL;
    for (let i = 0; i < t.length; i++) {
      const v = t[i] * VOLUME, a = v < 0 ? -v : v;
      t[i] = v;
      if (a > SEUIL) t[i] = (v < 0 ? -1 : 1) * (SEUIL + marge * Math.tanh((a - SEUIL) / marge));
    }
  }

  root.SwapouVideo = { fabriquer, mesurer, possibilites, IPS };
})(typeof self !== 'undefined' ? self : this);
