/*
 * SWAPOU — LE FICHIER MP4 D'UNE PARTIE REVUE
 * ══════════════════════════════════════════
 *
 * Le navigateur sait COMPRESSER des images et du son (WebCodecs :
 * VideoEncoder, AudioEncoder), pas les ranger dans un fichier. Ce module fait
 * le rangement : il prend les échantillons compressés — des images H.264, des
 * trames AAC ou Opus — et écrit un MP4 (ISO/IEC 14496-12 et -14) qu'un
 * téléphone, un lecteur vidéo ou un réseau social lisent comme une capture
 * d'écran ordinaire.
 *
 * Pourquoi l'écrire plutôt que de prendre une bibliothèque : ce qu'il faut ici
 * tient en quelques boîtes, toujours les mêmes — deux pistes, un seul
 * réglage —, et le dépôt ne sert rien qu'il n'ait pas écrit ou extrait
 * lui-même. Le fichier est « non fragmenté » et son index (`moov`) est posé
 * AVANT les données (`mdat`) : la vidéo a une durée connue, se lit et
 * s'avance dès les premiers octets, comme un fichier passé à
 * « faststart ».
 *
 *   ftyp   la marque du fichier (isom, iso2, avc1, mp41)
 *   moov   l'index : mvhd, puis une `trak` par piste — tkhd, mdia (mdhd,
 *          hdlr, minf : vmhd ou smhd, dinf, stbl). La table d'échantillons
 *          (stbl) dit pour chacun sa taille (stsz), sa durée (stts), son
 *          décalage d'affichage s'il y en a (ctts), s'il est une image clé
 *          (stss), et où le trouver : les échantillons vont par MORCEAUX
 *          (stsc, stco), une seconde de vidéo puis la seconde de son qui va
 *          avec — un lecteur lit le fichier en avançant, sans sauter d'un
 *          bout à l'autre.
 *   mdat   les échantillons, dans l'ordre des morceaux.
 *
 * L'entrée, telle que WebCodecs la rend :
 *   video : { largeur, hauteur, description (avcC : decoderConfig.description,
 *             format « avc »), echantillons: [{ donnees, pts, duree, cle }] }
 *             — dans l'ordre de DÉCODAGE (celui des sorties de l'encodeur) ;
 *   audio : { codec: 'aac' | 'opus', frequence, canaux, description?,
 *             echantillons: [{ donnees, pts, duree }] } (facultatif).
 * Les temps (pts, duree) sont en microsecondes, comme ceux de WebCodecs.
 * La sortie : { parties: Uint8Array[], taille } — à passer à `new Blob(...)`
 * dans le navigateur, à `Buffer.concat` dans Node (les tests).
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.SwapouMp4 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── Les octets ─────────────────────────────────────────────────────────────
  const u8 = (n) => Uint8Array.of(n & 255);
  const u16 = (n) => Uint8Array.of((n >>> 8) & 255, n & 255);
  const u24 = (n) => Uint8Array.of((n >>> 16) & 255, (n >>> 8) & 255, n & 255);
  const u32 = (n) => Uint8Array.of((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
  const u64 = (n) => {
    const haut = Math.floor(n / 4294967296), bas = n - haut * 4294967296;
    const a = new Uint8Array(8);
    a.set(u32(haut), 0); a.set(u32(bas), 4);
    return a;
  };
  const zeros = (n) => new Uint8Array(n);
  const ascii = (s) => Uint8Array.from(String(s), (c) => c.charCodeAt(0) & 255);
  function concat(liste) {
    let n = 0;
    for (const p of liste) n += p.length;
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of liste) { out.set(p, o); o += p.length; }
    return out;
  }
  const aplatir = (parts) => parts.flat(Infinity).filter(Boolean);
  // Une boîte : sa taille (en-tête compris), son type, son contenu.
  function boite(type, ...parts) {
    const corps = concat(aplatir(parts));
    return concat([u32(8 + corps.length), ascii(type), corps]);
  }
  // Une boîte « pleine » : version et drapeaux avant le contenu.
  function pleine(type, version, drapeaux, ...parts) {
    return boite(type, u8(version), u24(drapeaux), ...parts);
  }
  // La matrice identité de l'affichage (16.16, 16.16, 2.30).
  // Les échelles de temps : celle du film (la milliseconde, pour mvhd et
  // tkhd) et celle de la vidéo (90 kHz, l'usage : une image à 40 i/s y fait
  // 2 250 unités tout rond).
  const ECHELLE_FILM = 1000;
  const ECHELLE_VIDEO = 90000;
  const MATRICE = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000].map(u32);
  const LANGUE_UND = 0x55C4;   // « und », trois lettres de cinq bits

  // Plusieurs entrées identiques de suite n'en font qu'une : [[nombre, valeur]].
  function suites(valeurs) {
    const out = [];
    for (const v of valeurs) {
      const der = out[out.length - 1];
      if (der && der[1] === v) der[0]++;
      else out.push([1, v]);
    }
    return out;
  }

  // ── Les temps d'une piste ────────────────────────────────────────────────
  // Les échantillons, en unités de la piste : leur temps de décodage (dts),
  // leur durée, et le décalage d'affichage (pts − dts). L'encodeur rend les
  // images dans l'ordre de décodage ; si l'ordre d'affichage en diffère (des
  // images B), les temps de décodage sont les temps d'affichage TRIÉS — le
  // décalage dit alors où chaque image s'affiche.
  function temps(echantillons, echelle, dureeFixe) {
    const versPiste = (us) => Math.round((Number(us) || 0) * echelle / 1e6);
    const pts = echantillons.map((e) => versPiste(e.pts));
    const tries = pts.slice().sort((a, b) => a - b);
    const t0 = tries.length ? tries[0] : 0;
    const dts = tries.map((t) => t - t0);
    const decal = pts.map((p, i) => p - t0 - dts[i]);
    const durees = echantillons.map((e, i) => {
      if (dureeFixe) return dureeFixe;
      if (i + 1 < dts.length) return Math.max(1, dts[i + 1] - dts[i]);
      return Math.max(1, versPiste(e.duree) || (i > 0 ? dts[i] - dts[i - 1] : 1));
    });
    const total = dts.length ? dts[dts.length - 1] + durees[durees.length - 1] : 0;
    return { dts, durees, decal, total, avecDecal: decal.some((d) => d !== 0) };
  }

  // ── Les boîtes d'une piste ────────────────────────────────────────────────
  function stbl(p, offsets, co64) {
    const t = p.temps;
    const parts = [
      pleine('stsd', 0, 0, u32(1), p.entree),
      pleine('stts', 0, 0, (() => { const s = suites(t.durees); return [u32(s.length), s.map(([n, d]) => [u32(n), u32(d)])]; })()),
    ];
    if (t.avecDecal) {
      // Version 1 : les décalages peuvent être négatifs.
      const s = suites(t.decal);
      parts.push(pleine('ctts', 1, 0, u32(s.length), s.map(([n, d]) => [u32(n), u32(d >>> 0)])));
    }
    if (p.cles) {
      const cles = [];
      p.echantillons.forEach((e, i) => { if (e.cle) cles.push(i + 1); });
      if (cles.length < p.echantillons.length) parts.push(pleine('stss', 0, 0, u32(cles.length), cles.map(u32)));
    }
    // Les morceaux : [premier morceau (à partir de 1), échantillons par morceau, description 1].
    const stsc = [];
    p.morceaux.forEach((m, k) => {
      const der = stsc[stsc.length - 1];
      if (!der || der[1] !== m.length) stsc.push([k + 1, m.length]);
    });
    parts.push(pleine('stsc', 0, 0, u32(stsc.length), stsc.map(([a, n]) => [u32(a), u32(n), u32(1)])));
    parts.push(pleine('stsz', 0, 0, u32(0), u32(p.echantillons.length), p.echantillons.map((e) => u32(e.donnees.length))));
    if (co64) parts.push(pleine('co64', 0, 0, u32(offsets.length), offsets.map(u64)));
    else parts.push(pleine('stco', 0, 0, u32(offsets.length), offsets.map(u32)));
    return boite('stbl', parts);
  }

  function trak(p, id, offsets, co64) {
    const video = p.genre === 'video';
    // La durée de la piste, dans l'échelle du film (la milliseconde).
    const duree = Math.round(p.temps.total * ECHELLE_FILM / p.echelle);
    const tkhd = pleine('tkhd', 0, 3,
      u32(0), u32(0), u32(id), u32(0), u32(duree),
      zeros(8), u16(0), u16(video ? 0 : 1), u16(video ? 0 : 0x0100), u16(0),
      MATRICE,
      u32(video ? p.largeur * 65536 : 0), u32(video ? p.hauteur * 65536 : 0));
    const mdhd = pleine('mdhd', 0, 0, u32(0), u32(0), u32(p.echelle), u32(p.temps.total), u16(LANGUE_UND), u16(0));
    const hdlr = pleine('hdlr', 0, 0, u32(0), ascii(video ? 'vide' : 'soun'), zeros(12),
      ascii(video ? 'VideoHandler' : 'SoundHandler'), u8(0));
    const entete = video ? pleine('vmhd', 0, 1, u16(0), zeros(6)) : pleine('smhd', 0, 0, u16(0), u16(0));
    const dinf = boite('dinf', pleine('dref', 0, 0, u32(1), pleine('url ', 0, 1)));
    return boite('trak', tkhd, boite('mdia', mdhd, hdlr, boite('minf', entete, dinf, stbl(p, offsets, co64))));
  }

  // L'entrée de description d'une piste vidéo H.264 (VisualSampleEntry).
  function entreeAvc1(v) {
    if (!v.description || !v.description.length) throw new Error('vidéo sans description avcC');
    const nom = zeros(32);
    return boite('avc1',
      zeros(6), u16(1),                 // réservé, data_reference_index
      u16(0), u16(0), zeros(12),        // pre_defined, réservé, pre_defined
      u16(v.largeur), u16(v.hauteur),
      u32(0x00480000), u32(0x00480000), // 72 ppp
      u32(0), u16(1), nom,              // réservé, une image par échantillon, nom du compresseur
      u16(0x0018), u16(0xFFFF),         // profondeur 24, pre_defined −1
      boite('avcC', new Uint8Array(v.description)),
      boite('pasp', u32(1), u32(1)));
  }

  // Une longueur de descripteur MPEG-4, sur quatre octets (la forme longue,
  // celle qu'écrivent la plupart des outils).
  const longueur = (n) => Uint8Array.of(0x80, 0x80, 0x80, n & 0x7F);
  function descripteur(tag, ...parts) {
    const corps = concat(aplatir(parts));
    if (corps.length > 127) throw new Error('descripteur trop long');
    return concat([u8(tag), longueur(corps.length), corps]);
  }
  // Les champs communs d'une entrée audio (AudioSampleEntry).
  function champsAudio(a) {
    return [zeros(6), u16(1), zeros(8), u16(a.canaux), u16(16), u16(0), u16(0), u32((a.frequence * 65536) >>> 0)];
  }
  // AAC : la configuration (AudioSpecificConfig) que l'encodeur donne, ou
  // celle de l'AAC-LC à cette fréquence et ces canaux.
  function configAac(a) {
    if (a.description && a.description.length) return new Uint8Array(a.description);
    const FREQ = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
    const f = FREQ.indexOf(a.frequence);
    if (f < 0) throw new Error('fréquence AAC inconnue : ' + a.frequence);
    return Uint8Array.of((2 << 3) | (f >> 1), ((f & 1) << 7) | (a.canaux << 3));
  }
  function entreeMp4a(a, debit) {
    const esds = pleine('esds', 0, 0,
      descripteur(0x03, u16(0), u8(0),
        descripteur(0x04, u8(0x40), u8((0x05 << 2) | 1), u24(0), u32(debit), u32(debit),
          descripteur(0x05, configAac(a))),
        descripteur(0x06, u8(0x02))));
    return boite('mp4a', champsAudio(a), esds);
  }
  // Opus (« Encapsulation of Opus in ISO Base Media File Format ») : la boîte
  // dOps reprend l'en-tête OpusHead, en grand-boutiste.
  function entreeOpus(a) {
    let preSaut = 312, freqEntree = a.frequence, gain = 0, canaux = a.canaux;
    const d = a.description && new Uint8Array(a.description);
    if (d && d.length >= 19 && String.fromCharCode.apply(null, d.subarray(0, 8)) === 'OpusHead') {
      canaux = d[9];
      preSaut = d[10] | (d[11] << 8);
      freqEntree = (d[12] | (d[13] << 8) | (d[14] << 16) | (d[15] << 24)) >>> 0;
      gain = d[16] | (d[17] << 8);
    }
    const dOps = boite('dOps', u8(0), u8(canaux), u16(preSaut), u32(freqEntree), u16(gain), u8(0));
    return boite('Opus', champsAudio(Object.assign({}, a, { frequence: 48000 })), dOps);
  }

  // ── Le fichier ───────────────────────────────────────────────────────────

  function fabriquer(spec) {
    const v = spec.video;
    if (!v || !v.echantillons || !v.echantillons.length) throw new Error('aucune image');
    const pistes = [];
    pistes.push({
      genre: 'video', largeur: v.largeur, hauteur: v.hauteur, echelle: ECHELLE_VIDEO,
      echantillons: v.echantillons, cles: true, entree: entreeAvc1(v),
      temps: temps(v.echantillons, ECHELLE_VIDEO),
    });
    const a = spec.audio;
    if (a && a.echantillons && a.echantillons.length) {
      const aac = a.codec === 'aac';
      if (!aac && a.codec !== 'opus') throw new Error('codec audio inconnu : ' + a.codec);
      // Opus se compte à 48 kHz, quelle que soit la fréquence d'entrée.
      const echelle = aac ? a.frequence : 48000;
      pistes.push({
        genre: 'audio', echelle, echantillons: a.echantillons, cles: false,
        entree: aac ? entreeMp4a(a, a.debit || 128000) : entreeOpus(a),
        temps: temps(a.echantillons, echelle, aac ? 1024 : 0),
      });
    }

    // Les morceaux : une seconde de chaque piste, à tour de rôle.
    for (const p of pistes) p.morceaux = [];
    const ordre = [];          // [piste, indices des échantillons] dans l'ordre du fichier
    const fin = Math.max(...pistes.map((p) => p.temps.total / p.echelle));
    const curseurs = pistes.map(() => 0);
    for (let s = 1; s <= Math.ceil(fin) + 1; s++) {
      pistes.forEach((p, k) => {
        const m = [];
        while (curseurs[k] < p.echantillons.length && p.temps.dts[curseurs[k]] < s * p.echelle) m.push(curseurs[k]++);
        if (m.length) { p.morceaux.push(m); ordre.push([p, m]); }
      });
    }
    pistes.forEach((p, k) => {       // ce qui resterait (des temps au-delà de la fin)
      if (curseurs[k] < p.echantillons.length) {
        const m = [];
        while (curseurs[k] < p.echantillons.length) m.push(curseurs[k]++);
        p.morceaux.push(m); ordre.push([p, m]);
      }
    });

    let donnees = 0;
    for (const p of pistes) for (const e of p.echantillons) donnees += e.donnees.length;
    const co64 = donnees + 1048576 > 0xFFFFFFFF;
    const enteteMdat = co64 ? 16 : 8;
    const ftyp = boite('ftyp', ascii('isom'), u32(0x200), ascii('isom'), ascii('iso2'), ascii('avc1'), ascii('mp41'));
    const dureeFilm = Math.max(...pistes.map((p) => Math.round(p.temps.total * ECHELLE_FILM / p.echelle)));
    const moov = (offsets) => boite('moov',
      pleine('mvhd', 0, 0, u32(0), u32(0), u32(ECHELLE_FILM), u32(dureeFilm),
        u32(0x00010000), u16(0x0100), zeros(10), MATRICE, zeros(24), u32(pistes.length + 1)),
      pistes.map((p, k) => trak(p, k + 1, offsets[k], co64)));
    // Deux passes : la taille de l'index ne dépend pas de la valeur des
    // offsets (des champs de taille fixe) ; on la mesure, puis on les pose.
    const vides = pistes.map((p) => p.morceaux.map(() => 0));
    const tailleMoov = moov(vides).length;
    let o = ftyp.length + tailleMoov + enteteMdat;
    const offsets = pistes.map(() => []);
    for (const [p, m] of ordre) {
      offsets[pistes.indexOf(p)].push(o);
      for (const i of m) o += p.echantillons[i].donnees.length;
    }
    const index = moov(offsets);
    if (index.length !== tailleMoov) throw new Error('index instable');
    const mdat = co64
      ? concat([u32(1), ascii('mdat'), u64(enteteMdat + donnees)])
      : concat([u32(enteteMdat + donnees), ascii('mdat')]);
    const parties = [ftyp, index, mdat];
    for (const [p, m] of ordre) for (const i of m) parties.push(p.echantillons[i].donnees);
    return { parties, taille: o, duree: dureeFilm / ECHELLE_FILM };
  }

  return { fabriquer };
});
