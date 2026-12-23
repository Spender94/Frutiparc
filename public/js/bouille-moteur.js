/*
  FPBouilleMoteur — le lecteur de frutibouilles, en JavaScript.

  Il tient trois rôles que Flash tenait à lui seul :

    · la LISTE D'AFFICHAGE — des clips imbriqués, chacun avec sa pellicule et
      sa tête de lecture (bouille-swf.js lui donne les ordres image par image) ;
    · le DESSIN — un canevas 2D, à la résolution de l'écran ;
    · la BOUILLE elle-même — le décodage de la chaîne de vingt-quatre caractères,
      les teintes, les huit humeurs et les treize animations, portés au mot près
      depuis le script racine des SWF de famille.

  ── LA CHAÎNE D'ÉTAT ──────────────────────────────────────────────────────
  Vingt-quatre caractères, douze paires en base 62 (0-9 puis a-z puis A-Z) :

     0  famille      2  yeux        4  iris        6  cheveux
     8  bouche      10  couleur1   12  couleur2   14  accessoire
    16  accessoire2 18  accCouleur1 20 accCouleur2 22 accCouleur3

  ── L'ARBRE DU VISAGE ─────────────────────────────────────────────────────
    face
      ├ cb .......... cheveux ARRIÈRE, image = cheveux+1
      │   └ c ....... accessoire, image = accessoire+1
      │       ├ col ..... teinte couleur2      ├ acc ... image = accessoire2+1
      │       └ col3 .... teinte couleur1      └ acc2 .. idem (voir plus bas)
      ├ pb.col ...... peau arrière, teinte couleur1
      ├ pa.col ...... peau avant,   teinte couleur1
      ├ b ........... bouche, image = bouche+1
      │   └ b ....... l'animation de bouche, image = humeurBouche+1
      │       └ col.col . teinte couleur1
      ├ oa, ob ...... yeux, image = yeux+1
      │   └ o ....... l'animation d'œil, image = humeurŒil+1
      │       └ p ... iris, image = iris+1
      └ ca .......... cheveux AVANT, même structure que cb

  ── LA TEINTE D'ÉPOQUE ────────────────────────────────────────────────────
  `FEMC.setColor(mc, {r,g,b})` (frutiengine/FEMC.as, lu dans loader_bouille.swf)
  ne pose PAS un aplat : il pose la transformation de couleur

      ra = ga = ba = 100 %        rb = r - 255, gb = g - 255, bb = b - 255

  autrement dit **sortie = source + (couleur − 255)**, canal par canal. Les
  dessins teintés sont donc peints en gris clairs : le blanc devient exactement
  la couleur de la palette, et les gris plus sombres en donnent les ombres. C'est
  ce décalage — et non un remplissage — qui donne son modelé à une bouille. On le
  calcule ici sur la couleur d'origine de chaque tracé : exact, et sans filtre.

  ── UN BOGUE D'ÉPOQUE CONSERVÉ ────────────────────────────────────────────
  `apply()` cale `ca.c.acc`, `ca.c.acc2` et `cb.c.acc` sur l'accessoire
  secondaire, mais OUBLIE `cb.c.acc2`. Le second accessoire de l'arrière-plan
  reste donc sur sa première image. On ne corrige pas : c'est le rendu d'époque.
*/
(function (global) {
  'use strict';

  const Avm = (typeof module === 'object' && module.exports)
    ? require('./bouille-avm.js') : global.FPBouilleAvm;

  // ── Base 62, comme String.prototype.decode62 du SWF ──────────────────────
  function dec62(c) {
    if (c >= '0' && c <= '9') return c.charCodeAt(0) - 48;
    if (c >= 'a' && c <= 'z') return c.charCodeAt(0) - 87;
    if (c >= 'A' && c <= 'Z') return c.charCodeAt(0) - 29;
    return 0;
  }
  function decode62(s) {
    let v = 0;
    for (let i = 0; i < s.length; i++) v = v * 62 + dec62(s.charAt(i));
    return v;
  }
  function encode62(n, larg) {
    let s = '';
    n = Math.max(0, Math.floor(n));
    while (n > 0) {
      const r = n % 62;
      s = (r < 36 ? r.toString(36) : (r - 26).toString(36).toUpperCase()) + s;
      n = (n - r) / 62;
    }
    while (s.length < (larg || 1)) s = '0' + s;
    return s;
  }

  // ── generalPalette (loader_bouille.swf, _global.generalPalette) ──────────
  /*
   * L'ACCESSOIRE « CHAUVE » : type 0 (« Rien ») et cette variante-ci, « ZZ » en
   * base 62 — la plus haute que deux caractères puissent écrire, qu'aucun
   * rouleau n'atteint (l'admin borne les variantes publiées à 61). Le serveur
   * l'offre à tous (CHAUVE_SUFFIX9 = « 0ZZ000000 »).
   */
  const CHAUVE_VARIANTE = 62 * 62 - 1;

  const PALETTE = [
    [255, 231, 206], [252, 220, 216], [251, 200, 190], [250, 180, 164], [230, 155, 80],
    [215, 125, 60], [200, 100, 40], [160, 100, 45], [138, 87, 37], [108, 68, 30],
    [75, 48, 20], [230, 215, 150], [220, 200, 115], [210, 185, 80], [180, 230, 125],
    [150, 215, 55], [130, 200, 32], [120, 185, 25], [110, 170, 20], [230, 125, 125],
    [220, 85, 85], [210, 55, 55], [190, 30, 30], [110, 160, 225], [80, 130, 210],
    [50, 105, 175], [150, 100, 200], [121, 61, 182], [95, 55, 150], [250, 225, 60],
    [230, 200, 10], [215, 183, 9], [250, 160, 50], [230, 120, 10], [200, 100, 9],
    [255, 200, 217], [254, 171, 197], [253, 140, 183], [173, 183, 197], [150, 160, 180],
    [110, 125, 150], [205, 200, 172], [185, 177, 142], [162, 152, 104], [169, 202, 168],
    [143, 185, 142], [113, 167, 112], [147, 179, 210], [117, 158, 198], [96, 142, 189],
    [55, 190, 180], [50, 155, 155], [255, 245, 245],
  ];

  // emoteList et actionList du script racine des familles.
  const HUMEURS = [[0, 0], [1, 2], [2, 1], [0, 3], [3, 4], [1, 4], [2, 3], [2, 6]];
  /*
   * `actionList` s'arrête à « larme » (indice 12) — les treize du parc de 2005.
   * Ce qui suit est de nous, et se range AU BOUT : un indice d'époque garde
   * son sens sur le fil, dans les relevés et sur les planches d'images.
   *
   *   13 beurk    « rougir » avec le visage de la tristesse, le fard en kaki ;
   *   14 jutsu    la chute d'hiko (famille 12) : la tête part en fumée et il
   *               ne reste qu'un chocapic ;
   *   15 tousse   la quinte de la famille 15 : la tête sursaute deux fois,
   *               les yeux fermés.
   *   16 gumm     le chewing-gum d'hiko : la même bulle, mais elle éclate EN
   *               PLEINE FIGURE — un aplat jaune sur toute la tête, là où la
   *               famille 0 ne prend qu'une pastille sur la joue.
   *   17 clin     un œil sur « ferme », l'autre tel quel, la bouche du
   *               Sourire ; l'œil se rouvre, le sourire reste un instant ;
   *   18 bisou    la pellicule de « rougir » (le fard), les yeux clos de
   *               « pleurer », la bouche en bec du sifflote tenue tout du
   *               long.
   *
   * Les deux dernières n'empruntent rien à personne : ce sont des RECETTES,
   * trois dessins que chaque famille a déjà, posés ensemble.
   *
   * Les trois dernières viennent d'AUTRES FAMILLES. Leurs dessins — la fumée
   * et le chocapic du jutsu, le nuage de la toux, l'éclatement du gum d'hiko —
   * sont récoltés dans public/fbouille/emotes.json
   * (scripts/extract-emotes-bouille.js) et greffés par `greffer()`.
   *
   * Leur DÉROULÉ, en revanche, ne se copie pas de la même façon. Le jutsu et
   * la toux sont rejoués ici, ligne à ligne, parce que la pellicule d'hiko
   * n'existe pas dans les autres familles. Le gum, lui, EXISTE PARTOUT et de
   * la même forme : `gum` puis `gumNext` trois images plus loin, douze en
   * tout, et une fin qui pose deux images d'éclatement puis une « tache ». On
   * ne rejoue donc rien — on laisse la pellicule d'accueil tourner et l'on
   * SUBSTITUE les trois dessins de la fin (cf. `remplacements`).
   *
   * Ce qui CHANGE d'une famille à l'autre, ce sont les constantes de la
   * boucle : la famille 0 laisse sa bulle enfler jusqu'à `random(150) + 30`,
   * hiko jusqu'à `random(80)`, la 14 jusqu'à `random(500)`. On n'y touche
   * pas — la bulle garde le RYTHME de la famille ; c'est son DESSIN, et ce
   * qu'elle devient en éclatant, qu'on emprunte. (Sans la bulle d'hiko, on
   * regardait une bulle rose exploser en jaune.)
   */
  const ANIMATIONS = ['stop', 'parle', 'rire', 'mdr', 'langue', 'rougir', 'regard',
    'siffle', 'gum', 'question', 'miam', 'pleure', 'larme', 'beurk', 'jutsu', 'tousse',
    'gumm', 'clin', 'bisou', 'sixsept', 'assomme', 'explose'];
  // Les noms tels que le parc les affiche déjà — ceux du forum (EXPRESSIONS,
  // public/fb/index.html) et de la page de démonstration. Le SWF, lui, ne
  // nomme pas ses humeurs : emoteList n'est qu'un tableau de couples.
  const NOMS_HUMEURS = ['Neutre', 'Colère', 'Triste', 'Sourire', 'Joie',
    'Déterminé', 'Embarrassé', 'Totoché'];
  const NOMS_ANIMATIONS = ['Repos', 'Parler', 'Rire', 'MDR', 'Langue', 'Rougir',
    'Regard', 'Sifflote', 'Chewing-gum', 'Question', 'Miam', 'Pleurer', 'Larme',
    'Beurk', 'Jutsu', 'Tousse', 'Gum d’hiko', 'Clin d’œil', 'Bisou', '67', 'Assommé', 'Explose'];
  // actionList nomme « siffle » et « pleure » ce que la pellicule étiquette
  // « sifflote » et « pleurer ». playAnim() vise les étiquettes.
  const ETIQUETTES = { siffle: 'sifflote', pleure: 'pleurer' };
  /*
   * LES NOMS À L'ÉCRAN, dans la langue du joueur. Les deux tables ci-dessus
   * restent en français : ce sont les noms de référence, ceux du forum, et
   * l'argument de repli de T() (/js/i18n.js ; l'anglais vit dans
   * /i18n/en/widgets.js). `nomHumeur(i)` et `nomAnimation(i)` les traduisent
   * pour l'affichage — un indice, jamais un nom, sert d'identifiant.
   *
   * Sans FPI18n (le serveur, les tests, une page qui ne charge pas i18n.js),
   * on rend le français.
   */
  const CLES_HUMEURS = ['widgets.humeurNeutre', 'widgets.humeurColere', 'widgets.humeurTriste',
    'widgets.humeurSourire', 'widgets.humeurJoie', 'widgets.humeurDetermine', 'widgets.humeurEmbarrasse',
    'widgets.humeurTotoche'];
  const CLES_ANIMATIONS = ['widgets.animRepos', 'widgets.animParler', 'widgets.animRire', 'widgets.animMdr',
    'widgets.animLangue', 'widgets.animRougir', 'widgets.animRegard', 'widgets.animSifflote',
    'widgets.animChewingGum', 'widgets.animQuestion', 'widgets.animMiam', 'widgets.animPleurer',
    'widgets.animLarme', 'widgets.animBeurk', 'widgets.animJutsu', 'widgets.animTousse',
    'widgets.animGumHiko', 'widgets.animClinOeil', 'widgets.animBisou', 'widgets.animSixSept',
    'widgets.animAssomme', 'widgets.animExplose'];
  function traduireNom(cle, fr) {
    const I = global.FPI18n;
    return (I && I.T && cle) ? I.T(cle, fr) : fr;
  }
  function nomHumeur(i) {
    return NOMS_HUMEURS[i] === undefined ? '' : traduireNom(CLES_HUMEURS[i], NOMS_HUMEURS[i]);
  }
  function nomAnimation(i) {
    return NOMS_ANIMATIONS[i] === undefined ? '' : traduireNom(CLES_ANIMATIONS[i], NOMS_ANIMATIONS[i]);
  }

  // ── Transformations de couleur ───────────────────────────────────────────
  const CX_NEUTRE = { mr: 256, mv: 256, mb: 256, ma: 256, ar: 0, av: 0, ab: 0, aa: 0 };
  function composerCx(P, E) {
    if (!P) return E || null;
    if (!E) return P;
    return {
      mr: P.mr * E.mr / 256, mv: P.mv * E.mv / 256,
      mb: P.mb * E.mb / 256, ma: P.ma * E.ma / 256,
      ar: P.mr * E.ar / 256 + P.ar, av: P.mv * E.av / 256 + P.av,
      ab: P.mb * E.ab / 256 + P.ab, aa: P.ma * E.aa / 256 + P.aa,
    };
  }
  /*
   * LE FARD DE « BEURK », OU COMMENT PEINDRE EN KAKI CE QUI EST ROUGE.
   *
   * L'émote « beurk » ne dessine rien de neuf : elle emprunte le FARD de
   * « rougir » — les deux morphs posés sur les joues — et le passe au vert.
   *
   * Ce fard est du ROUGE PUR partout dans le corpus (255, 0, 0, avec l'alpha
   * pour tout modelé : c'est un dégradé radial qui s'efface sur les bords).
   * Une transformation de couleur Flash suffit donc, sans toucher au dessin :
   * `teindre` calcule `canal × m / 256 + a`, et le multiplicateur du rouge à
   * zéro efface la couleur d'origine — il ne reste que les trois décalages,
   * qui posent la teinte à plat. L'alpha, seul porteur de la forme, passe
   * intact : le dégradé garde son modelé, il change de couleur.
   *
   * ET CETTE TEINTE EST LE VERT KAKI DU PARC — #729236, le onzième feutre du
   * chat (public/light.html, table FEUTRES). Un vert PUR donnait un citron
   * vif : lumineux, pas écœuré. Le kaki, lui, dit la nausée — et c'est une
   * couleur que Frutiparc a déjà, pas une de plus.
   *
   * On ne vise pas les morphs par leur NUMÉRO : il change d'une famille à
   * l'autre. On les vise par ce qu'ils sont — un morph, et il n'y en a que
   * deux par bouille, les deux joues (vérifié sur les dix familles du parc).
   */
  const KAKI = [114, 146, 54];                     // #729236, le feutre « Vert kaki »
  const CX_FARD_KAKI = { mr: 0, mv: 0, mb: 0, ma: 256,
    ar: KAKI[0], av: KAKI[1], ab: KAKI[2], aa: 0 };

  // Une teinte FEMC.setColor exprimée en transformation de couleur.
  function cxTeinte(rgb) {
    return { mr: 256, mv: 256, mb: 256, ma: 256,
      ar: rgb[0] - 255, av: rgb[1] - 255, ab: rgb[2] - 255, aa: 0 };
  }
  const borne = (v) => v < 0 ? 0 : (v > 255 ? 255 : v);
  function teindre(rgb, cx) {
    if (!cx) return 'rgb(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ')';
    return 'rgb(' + Math.round(borne(rgb[0] * cx.mr / 256 + cx.ar)) + ','
      + Math.round(borne(rgb[1] * cx.mv / 256 + cx.av)) + ','
      + Math.round(borne(rgb[2] * cx.mb / 256 + cx.ab)) + ')';
  }
  /*
   * Le vert olive de Gromelin, repeint dans une autre couleur en gardant le
   * modelé : du plus sombre (70,80,29) au plus clair (109,124,46), la teinte
   * choisie va de 70 % à 100 % de sa valeur. Tout le reste passe tel quel.
   */
  function repoiler(rgb, vers) {
    const r = rgb[0], g = rgb[1], b = rgb[2];
    if (!(g > r && r > b && g - b >= 45 && g <= 135 && r >= 50)) return rgb;
    const k = 0.7 + 0.3 * Math.max(0, Math.min(1, (g - 80) / 44));
    return [Math.round(vers[0] * k), Math.round(vers[1] * k), Math.round(vers[2] * k)];
  }
  function opacite(a, cx) {
    if (!cx) return a;
    return Math.max(0, Math.min(1, a * cx.ma / 256 + cx.aa / 255));
  }

  // ── Matrices ─────────────────────────────────────────────────────────────
  const IDENTITE = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  function composerM(P, E) {
    return {
      a: P.a * E.a + P.c * E.b, b: P.b * E.a + P.d * E.b,
      c: P.a * E.c + P.c * E.d, d: P.b * E.c + P.d * E.d,
      e: P.a * E.e + P.c * E.f + P.e, f: P.b * E.e + P.d * E.f + P.f,
    };
  }

  // ── L'état d'une pellicule à l'image n ───────────────────────────────────
  //
  // Une image ne fait que MODIFIER la liste d'affichage laissée par la
  // précédente. On résout donc les ordres depuis l'image 1 — une fois pour
  // toutes, le résultat ne dépendant que de la pellicule.
  function etatsDe(def) {
    if (def._etats) return def._etats;
    const etats = [];
    let courant = new Map();
    for (let i = 0; i < def.images.length; i++) {
      courant = new Map(courant);
      for (const ordre of def.images[i]) {
        if (ordre.t === 'retire') courant.delete(ordre.prof);
        else if (ordre.t === 'pose') {
          const avant = courant.get(ordre.prof);
          let ch = ordre.ch, M = ordre.M, nom = ordre.nom,
            masque = ordre.masque, cx = ordre.cx, ratio = ordre.ratio;
          // Un DÉPLACEMENT reprend ce que l'étiquette ne redit pas. L'atelier
          // de Flash écrit aussi « déplacement + caractère » quand une image-clé
          // ne change que le symbole d'un calque : la position déjà en place
          // vaut alors toujours.
          if (ordre.deplace || ch < 0) {
            if (!avant) { if (ch < 0) continue; } else {
              if (ch < 0) ch = avant.ch;
              if (M === null) M = avant.M;
              if (nom === null) nom = avant.nom;
              if (!masque) masque = avant.masque;
              if (cx === null) cx = avant.cx;
              if (ratio === null || ratio === undefined) ratio = avant.ratio;
            }
          }
          if (ch < 0) continue;
          courant.set(ordre.prof, { ch, M: M || IDENTITE, nom: nom || null,
            masque: masque || 0, cx: cx || null, ratio: ratio });
        }
      }
      etats.push(courant);
    }
    def._etats = etats;
    return etats;
  }
  function scriptsDe(def, n) {
    const im = def.images[n - 1];
    if (!im) return null;
    const s = im.filter((o) => o.t === 'script');
    return s.length ? s : null;
  }

  // ── Le clip ──────────────────────────────────────────────────────────────
  function Clip(moteur, def, parent, nom) {
    this.moteur = moteur;
    this.def = def;
    this.parent = parent || null;
    this.nom = nom || null;
    this.frame = 0;
    this.enLecture = true;
    this.neuf = true;
    this.enfants = new Map();          // profondeur → { ch, M, nom, masque, cx, objet }
    this.vars = Object.create(null);
    this.teinte = null;                // {r,g,b} posée par FEMC.setColor
    this.cxPlacement = null;
    this.alpha = 100;
    this.visible = true;
    this.echX = 1; this.echY = 1;      // _xscale/_yscale, en facteur
    this.dx = 0; this.dy = 0;          // décalage de _x/_y par rapport au placement
    this.drot = 0;                     // écart de _rotation, en degrés
    this.tenu = 0;                     // images déjà tenues (pellicule à `tenue`)
    this.M = IDENTITE;
  }

  /*
   * La matrice du clip : son placement, augmenté de ce que les scripts lui ont
   * fait — l'échelle, le décalage, et LA ROTATION.
   *
   * `_rotation` fait tourner le clip dans le repère de son PARENT, autour de sa
   * propre origine : la rotation se compose donc À GAUCHE de la partie linéaire
   * du placement, et la translation n'y touche pas. C'est ce que Flash fait en
   * recomposant a/b/c/d à partir de l'angle et des deux échelles.
   *
   * Elle manquait, et deux accessoires d'époque en dépendent entièrement : la
   * variante 25 de l'accessoire 3 (famille 0) est un moulinet dont les deux
   * pales ne bougent que par script —
   *
   *     image 1 : vit = -(random(5) + 3)          (l'autre pale : random(3) + 2)
   *     image 2 : _parent.col2._rotation += vit
   *     image 3 : gotoAndPlay(_currentframe - 1)
   *
   * — trois images qui posent toutes le même dessin au même endroit. Sans
   * `_rotation`, la pellicule tournait bel et bien, mais l'accessoire restait
   * rigoureusement immobile.
   */
  Clip.prototype.matrice = function () {
    const M = this.M;
    if (this.echX === 1 && this.echY === 1 && !this.dx && !this.dy && !this.drot) return M;
    let a = M.a * this.echX, b = M.b * this.echX, c = M.c * this.echY, d = M.d * this.echY;
    if (this.drot) {
      const r = this.drot * Math.PI / 180, co = Math.cos(r), si = Math.sin(r);
      const a2 = a * co - b * si, b2 = a * si + b * co;
      const c2 = c * co - d * si, d2 = c * si + d * co;
      a = a2; b = b2; c = c2; d = d2;
    }
    return { a, b, c, d, e: M.e + this.dx, f: M.f + this.dy };
  };

  // L'angle DU PLACEMENT, en degrés : ce que `_rotation` vaut avant que le
  // moindre script y touche.
  Clip.prototype.rotationPosee = function () {
    return Math.atan2(this.M.b, this.M.a) * 180 / Math.PI;
  };
  // Flash ramène toujours `_rotation` dans ]-180, 180].
  function angle180(v) {
    v = ((v + 180) % 360 + 360) % 360 - 180;
    return v === -180 ? 180 : v;
  }

  // Boîte englobante LOCALE (avant sa propre matrice) — ce que _width mesure.
  Clip.prototype.boite = function (prof) {
    prof = prof || 0;
    if (prof > 8) return null;
    let b = null;
    for (const e of this.enfants.values()) {
      if (e.masque) continue;
      let sb = null;
      if (e.objet) { const t = e.objet.boite(prof + 1); if (t) sb = t; }
      else {
        const t = this.moteur.formeDe(e.ch, e.ratio);
        if (t) sb = t.f.bounds;
      }
      if (!sb) continue;
      const M = e.objet ? composerM(e.M, ecartClip(e.objet)) : e.M;
      const xs = [sb.x, sb.x + sb.w], ys = [sb.y, sb.y + sb.h];
      for (const x of xs) for (const y of ys) {
        const px = M.a * x + M.c * y + M.e, py = M.b * x + M.d * y + M.f;
        if (!b) b = { x0: px, y0: py, x1: px, y1: py };
        else { b.x0 = Math.min(b.x0, px); b.y0 = Math.min(b.y0, py); b.x1 = Math.max(b.x1, px); b.y1 = Math.max(b.y1, py); }
      }
    }
    return b ? { x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 } : null;
  };
  function ecartClip(c) {
    return { a: c.echX, b: 0, c: 0, d: c.echY, e: c.dx, f: c.dy };
  }

  /*
   * `mc.nom` — LE DERNIER POSÉ GAGNE.
   *
   * Flash range les enfants d'un clip par leur nom d'instance au fur et à
   * mesure des PlaceObject : deux enfants du même nom, et c'est celui de la
   * PLUS HAUTE PROFONDEUR — le dernier posé — que `mc.nom` désigne. Le portage
   * rendait le premier.
   *
   * Un seul endroit s'en soucie dans tout le corpus des familles, mais il
   * existe : `face.ca.c.acc.col3` de l'accessoire 9 variante 5 (famille 0)
   * porte DEUX `col3`. Le portage teignait celui du dessous et laissait celui
   * du dessus dans ses couleurs brutes.
   */
  Clip.prototype.enfantNomme = function (nom) {
    let trouve = null;
    for (const e of this.enfants.values()) if (e.nom === nom && e.objet) trouve = e.objet;
    return trouve;
  };

  // Rejoue les ordres jusqu'à l'image n. Un enfant survit s'il retrouve sa
  // PROFONDEUR avec le MÊME caractère : c'est ainsi que le visage garde ses
  // cheveux et sa bouche pendant les cent-soixante-neuf images d'une animation.
  Clip.prototype.poser = function (n) {
    const etats = etatsDe(this.def);
    const cible = etats[n - 1] || new Map();
    for (const prof of Array.from(this.enfants.keys())) {
      const t = cible.get(prof);
      if (!t || t.ch !== this.enfants.get(prof).ch) this.enfants.delete(prof);
    }
    const neufs = [];
    for (const [prof, p] of cible) {
      let e = this.enfants.get(prof);
      if (!e) {
        e = { ch: p.ch, objet: null };
        const sp = this.moteur.defs.sprites.get(p.ch);
        if (sp) {
          e.objet = new Clip(this.moteur, sp, this, p.nom);
          // Un niveau de couleur qui naît DANS la pellicule d'une variante
          // animée : `apply()` est passé avant lui, il prend la teinte que la
          // pellicule a gardée pour ses enfants à venir.
          if (this.teintesVar && sp.varTeinte) e.objet.teinte = this.teintesVar[sp.varTeinte] || null;
          e.objet.poser(1); neufs.push(e.objet);
        }
        this.enfants.set(prof, e);
      }
      e.M = p.M; e.nom = p.nom; e.masque = p.masque; e.cx = p.cx; e.ratio = p.ratio;
      if (e.objet) { e.objet.nom = p.nom; e.objet.M = p.M; e.objet.cxPlacement = p.cx; }
    }
    this.frame = n;
    // Un clip qui vient d'être posé joue le script de son image 1 : c'est là
    // que dorment les stop() qui figent un accessoire ou une bouche.
    for (const c of neufs) this.moteur.executer(c, 1);
  };

  Clip.prototype.allerImage = function (cadre, jouer) {
    let n;
    if (typeof cadre === 'string' && this.def.labels[cadre]) n = this.def.labels[cadre];
    else {
      n = Math.round(Avm.nombre(cadre));
      if (!(n >= 1)) n = 1;
      if (n > this.def.n) n = this.def.n;
    }
    this.enLecture = !!jouer;
    if (n !== this.frame) this.poser(n);
    this.moteur.executer(this, n);
  };

  /*
   * VRAI si quelque chose, quelque part sous ce clip, a encore une image à
   * jouer.
   *
   * Une tête de lecture arrêtée le RESTE : seule l'exécution d'un script peut
   * la relancer, et un script ne s'exécute qu'au passage d'une image — donc
   * jamais si plus rien n'avance. Un arbre entièrement figé est donc figé pour
   * de bon, tant que personne n'appelle apply(), une humeur ou une animation.
   *
   * C'est ce qui permet de trancher, bouille par bouille, entre l'image fixe
   * (dessinée une fois, au suréchantillonnage plein) et la pellicule vivante.
   */
  Clip.prototype.peutBouger = function (prof) {
    prof = prof || 0;
    if (prof > 12) return false;
    if (this.enLecture && this.def.n > 1) return true;
    for (const e of this.enfants.values()) {
      if (e.objet && e.objet.peutBouger(prof + 1)) return true;
    }
    return false;
  };

  // Rend VRAI si quelque chose a bougé — le lecteur s'en sert pour ne pas
  // redessiner une bouille qui n'a pas changé. Relevé sur les dix familles :
  // une bouille au repos n'a AUCUNE tête de lecture en marche (`apply()` les
  // arrête toutes, une à une) ; seul un accessoire animé en remet une.
  Clip.prototype.avancer = function () {
    let bouge = false;
    if (this.neuf) { this.neuf = false; }
    else if (this.enLecture && this.def.n > 1) {
      /*
       * LA TENUE D'UNE IMAGE. Une pellicule d'époque répète l'image pour la
       * faire durer ; celle d'une variante animée (bouille-variante.js) dit
       * plutôt combien de tics chaque image se tient — à 24 images par seconde,
       * une tenue de 3 fait du 8 images par seconde. Sans `tenue`, une image
       * par tic, comme toujours.
       */
      const tenue = this.def.tenue ? (this.def.tenue[this.frame - 1] || 1) : 1;
      if (tenue > 1 && ++this.tenu < tenue) { /* la même image, encore un tic */ }
      else {
        this.tenu = 0;
        const n = this.frame >= this.def.n ? 1 : this.frame + 1;
        this.poser(n);
        this.moteur.executer(this, n);
        bouge = true;
      }
    }
    for (const e of Array.from(this.enfants.values())) if (e.objet && e.objet.avancer()) bouge = true;
    return bouge;
  };

  // ── Le clip vu par l'interpréteur ────────────────────────────────────────
  Clip.prototype.avmGet = function (nom) {
    switch (nom) {
      case '_parent': return this.parent;
      case '_root': return this.moteur.racine;
      case '_currentframe': return this.frame;
      case '_totalframes': return this.def.n;
      case '_name': return this.nom;
      case '_visible': return this.visible;
      case '_alpha': return this.alpha;
      case '_x': return this.M.e + this.dx;
      case '_y': return this.M.f + this.dy;
      case '_xscale': return this.echX * 100;
      case '_yscale': return this.echY * 100;
      case '_rotation': return angle180(this.rotationPosee() + this.drot);
      case '_width': { const b = this.boite(); return b ? b.w * this.echX : 0; }
      case '_height': { const b = this.boite(); return b ? b.h * this.echY : 0; }
      default: break;
    }
    const enf = this.enfantNomme(nom);
    if (enf) return enf;
    return this.vars[nom];
  };
  Clip.prototype.avmSet = function (nom, v) {
    switch (nom) {
      case '_visible': this.visible = Avm.estVrai(v); return;
      case '_alpha': this.alpha = Avm.nombre(v); return;
      case '_x': this.dx = Avm.nombre(v) - this.M.e; return;
      case '_y': this.dy = Avm.nombre(v) - this.M.f; return;
      case '_xscale': this.echX = Avm.nombre(v) / 100; return;
      case '_yscale': this.echY = Avm.nombre(v) / 100; return;
      case '_rotation': this.drot = Avm.nombre(v) - this.rotationPosee(); return;
      case '_width': { const b = this.boite(); if (b && b.w) this.echX = Avm.nombre(v) / b.w; return; }
      case '_height': { const b = this.boite(); if (b && b.h) this.echY = Avm.nombre(v) / b.h; return; }
      default: this.vars[nom] = v;
    }
  };
  Clip.prototype.avmAppel = function (nom, args) {
    switch (nom) {
      case 'play': this.enLecture = true; return undefined;
      case 'stop': this.enLecture = false; return undefined;
      case 'gotoAndStop': this.allerImage(args[0], false); return undefined;
      case 'gotoAndPlay': this.allerImage(args[0], true); return undefined;
      case 'allerImage': this.allerImage(args[0], args[1]); return undefined;
      case 'nextFrame': this.allerImage(this.frame + 1, false); return undefined;
      case 'prevFrame': this.allerImage(this.frame - 1, false); return undefined;
      default: break;
    }
    const v = this.vars[nom];
    if (typeof v === 'function') return v.apply(this, args);
    return undefined;
  };

  // ── Le moteur ────────────────────────────────────────────────────────────
  function Moteur(defs, options) {
    options = options || {};
    this.defs = defs;
    this.alea = options.alea || Math.random;
    this.toujoursChauve = !!options.chauve;
    this.profondeurScript = 0;
    // Un accessoire « maison » : une liste d'aplats SVG (repère de la scène)
    // qu'un graphiste a dessinés, posée PAR-DESSUS la bouille. Voir
    // exporterAccessoire (la sortie) et bouille-custom.js (l'entrée).
    this.accessoireCustom = options.accessoireCustom || null;
    // Les trois niveaux de couleur d'un accessoire maison (hex) : un tracé marqué
    // slot 1/2/3 se peint avec la couleur correspondante ; les autres gardent la
    // leur. C'est l'analogue des col/col2/col3 des accessoires d'époque.
    this.accessoireCouleurs = options.accessoireCouleurs || null;
    /*
     * LA VARIANTE D'ÉMOTES — « egerie », ou rien.
     *
     * Les modérateurs et les animateurs sifflent et mâchent comme Egerie
     * (famille 14) : même pellicule, dessins à elle, récoltés dans
     * emotes.json. Le site le dit dans la chaîne de la bouille (le suffixe
     * « |…|egerie », cf. bouille-vignette.js) ; pour tout le monde d'autre,
     * la famille 0 garde ses propres émotes.
     */
    this.emotesVariante = options.emotesVariante || null;
    this.colombe = null;                 // la colombe du gum d'Egerie, en vol
    // Les tracés et les morphs calculés se rangent sur la FAMILLE, pas sur le
    // lecteur : une grille de quarante-huit vignettes partage alors un seul jeu
    // de Path2D au lieu d'en reconstruire quarante-huit.
    if (!defs._chemins) defs._chemins = new Map();
    if (!defs._morphsCalcules) defs._morphsCalcules = new Map();
    this.chemins = defs._chemins;
    this.morphsCalcules = defs._morphsCalcules;

    // _root : les variables et les fonctions du script racine des familles.
    const moteur = this;
    this.racine = {
      next: 1, flStop: true, emoteEye: 0, emoteMouth: 0, groumph: 0, s: '',
      face: null, _parent: null,
      avmGet: function (n) {
        if (n === 'face') return this.face;
        if (n === '_root' || n === 'this') return this;
        if (n === '_parent') return null;
        return this[n];
      },
      avmSet: function (n, v) { this[n] = v; },
      avmAppel: function (n, args) {
        if (typeof this[n] === 'function') return this[n].apply(this, args);
        return undefined;
      },
      // endAnim() du SWF remonte à _parent (le porteur, absent ici).
      endAnim: function () { if (moteur.surFinAnim) moteur.surFinAnim(); },
      /*
       * applyColor(mc) — la fonction du script racine (offset 1012 du SWF de
       * famille) :
       *
       *     FEMC.setColor(mc, generalPalette[faceColor])
       *
       * Elle manquait, et c'est elle qui tient tout l'édifice. `apply(s)` ne
       * teinte QU'UNE FOIS, en parcourant l'arbre tel qu'il est à cet instant.
       * Or une pellicule qui change d'image remplace ses pièces : Flash ne
       * garde un enfant que s'il retrouve sa PROFONDEUR avec le MÊME caractère
       * (`Clip.poser` applique la même règle). Dès que la bouche changeait de
       * dessin — une humeur, une animation —, la nouvelle pièce arrivait
       * VIERGE et la bouche perdait sa couleur.
       *
       * L'époque ne rattrape pas le coup après coup : chaque pièce colorée
       * porte, sur SA propre image 1, un script de soixante et onze octets qui
       * rappelle la teinte elle-même —
       *
       *     _parent._parent._parent._parent.applyColor(this.col)
       *
       * soit, depuis `face.b.b.col`, quatre crans jusqu'à la racine. Trente-six
       * pièces le font dans famille0.swf. La teinte revient donc au moment même
       * où la pièce naît, et `Clip.poser` joue déjà le script d'image 1 des
       * clips qu'il vient de créer : il suffisait que la racine sache répondre.
       */
      applyColor: function (mc) {
        if (!mc) return undefined;
        mc.teinte = PALETTE[this.faceColor] || PALETTE[0];
        return undefined;
      },
      playAnim: function (id) { moteur.jouerAnim(id); },
      applyEmote: function (id) { moteur.humeur(id); },
      emote: function () { moteur.appliquerHumeur(); },
      action: function (id) { moteur.action(id); },
      apply: function (s) { moteur.definir(s); },
    };
  }

  Moteur.prototype.executer = function (clip, n) {
    const scripts = scriptsDe(clip.def, n);
    if (!scripts || this.profondeurScript > 12) return;
    this.profondeurScript++;
    try {
      for (const s of scripts) {
        Avm.jouer(s.code, { cible: clip, racine: this.racine, alea: this.alea });
      }
    } finally { this.profondeurScript--; }
  };

  // Le visage : le clip nommé « face » de l'image 2 de la racine.
  Moteur.prototype.creerVisage = function () {
    const etats = etatsDe(this.defs.racine);
    const dernier = etats[etats.length - 1] || new Map();
    let cible = null;
    for (const p of dernier.values()) {
      if (p.nom === 'face') { cible = p; break; }
      if (!cible && this.defs.sprites.has(p.ch)) cible = p;
    }
    if (!cible) throw new Error('pas de clip « face » dans ce SWF de famille');
    const face = new Clip(this, this.defs.sprites.get(cible.ch), this.racine, 'face');
    face.M = cible.M;
    face.poser(1);
    face.enLecture = false;
    this.racine.face = face;
    return face;
  };

  /*
   * Ce clip ne contient-il QUE le marqueur d'atelier ?
   *
   * Le marqueur est un aplat qui couvre exactement la scène — c'est ce qui le
   * distingue d'un accessoire, toujours plus petit que le visage. On le
   * reconnaît donc à sa BOÎTE, sans coder en dur l'identifiant d'une famille.
   * « Que » le marqueur : s'il y a autre chose à côté, on ne touche à rien.
   */
  function couvreLaScene(f, sc) {
    if (!f || !f.bounds || !sc) return false;
    const b = f.bounds, pres = (a, x) => Math.abs(a - x) < 0.51;
    return pres(b.x, sc.x) && pres(b.y, sc.y) && pres(b.w, sc.w) && pres(b.h, sc.h);
  }
  function marqueurSeul(moteur, clip) {
    const sc = moteur.defs.scene;
    if (!clip || !clip.enfants || !clip.enfants.size) return false;
    let marqueur = false, autre = false;
    const regarder = (e, prof) => {
      if (prof > 2) { autre = true; return; }
      const f = moteur.defs.formes.get(e.ch);
      if (f) { if (couvreLaScene(f, sc)) marqueur = true; else autre = true; return; }
      if (e.objet && e.objet.enfants) { e.objet.enfants.forEach((s) => regarder(s, prof + 1)); return; }
      // NI forme NI clip : ce caractère ne dessine rien. C'est le cas du
      // `DefineText` que le lecteur ne sait pas lire (#63 de la famille 0, la
      // seule inscription du fichier) — il accompagne justement le marqueur.
      // Le compter comme du contenu, c'était laisser passer le marqueur.
    };
    clip.enfants.forEach((e) => regarder(e, 0));
    return marqueur && !autre;
  }

  // ── apply(s) — le décodage d'époque, au mot près ─────────────────────────
  Moteur.prototype.definir = function (s) {
    s = String(s || '');
    while (s.length < 24) s += '0';
    const face = this.racine.face || this.creerVisage();
    const P = PALETTE;
    const n = (i) => decode62(s.substring(i, i + 2));
    const eyeId = n(2), eyeSc = n(4), hairId = n(6), mouthId = n(8);
    const faceColor = n(10), secondColor = n(12);
    const accId = n(14), accSecId = n(16);
    const accColor1 = n(18), accColor2 = n(20), accColor3 = n(22);
    this.racine.s = s;
    this.etat = { eyeId, eyeSc, hairId, mouthId, faceColor, secondColor,
      accId, accSecId, accColor1, accColor2, accColor3, famille: n(0) };
    // L'accessoire « Chauve » : type « Rien », variante hors de tout rouleau
    // (cf. CHAUVE_VARIANTE). Le dessin s'en charge — `dessinerClip` tond la
    // coiffure à chaque image, y compris pendant une émote qui la remonte.
    this.chauve = accId === 0 && accSecId === CHAUVE_VARIANTE;
    // LA PILOSITÉ DE LA FAMILLE 13 (Gromelin) se reteint : sa barbe, ses
    // sourcils et ses mèches sont peints en dur, d'un vert olive. Une couleur
    // de cheveux dans l'état (≠ 0) les repeint à la volée — Père Melin les
    // porte en blanc. À 0, rien ne bouge : Gromelin reste vert.
    this.pilosite = (n(0) === 13 && secondColor) ? (P[secondColor] || null) : null;
    // `options.chauve` : la même tonte AVEC un accessoire (l'atelier).
    if (this.toujoursChauve) this.chauve = true;
    // Une variante publiée avec « cache la coiffure » (bouille-variante.js,
    // `injecter`) : une crête, une perruque — elle REMPLACE les cheveux.
    if (this.defs.sansCoiffure && this.defs.sansCoiffure.has(accId + ':' + accSecId)) this.chauve = true;
    // `apply(s)` du SWF pose ces douze valeurs en VARIABLES DE RACINE — c'est
    // là que `applyColor` va chercher `faceColor` quand une pièce se recolore
    // toute seule. Sans elles, la fonction rendait la palette 0 à tout le monde.
    Object.assign(this.racine, this.etat);

    const ca = face.enfantNomme('ca'), cb = face.enfantNomme('cb');
    const oa = face.enfantNomme('oa'), ob = face.enfantNomme('ob');
    const b = face.enfantNomme('b');
    const pa = face.enfantNomme('pa'), pb = face.enfantNomme('pb');
    const aller = (c, i) => { if (c) c.allerImage(i, false); };

    aller(ca, hairId + 1); aller(cb, hairId + 1);
    const caC = ca && ca.enfantNomme('c'), cbC = cb && cb.enfantNomme('c');
    aller(caC, accId + 1); aller(cbC, accId + 1);
    const caAcc = caC && caC.enfantNomme('acc'), caAcc2 = caC && caC.enfantNomme('acc2');
    const cbAcc = cbC && cbC.enfantNomme('acc'), cbAcc2 = cbC && cbC.enfantNomme('acc2');
    aller(caAcc, accSecId + 1); aller(caAcc2, accSecId + 1); aller(cbAcc, accSecId + 1);
    // cb.c.acc2 n'est PAS calé : bogue d'origine, conservé (cf. en-tête).

    /*
     * LE MARQUEUR D'ATELIER, ET LA BOUILLE QUI DISPARAISSAIT.
     *
     * Un rouleau d'accessoires traîne une queue d'images qu'on croyait vides.
     * Elles ne le sont pas : elles posent un MARQUEUR — un clip dont la seule
     * forme est un aplat couvrant EXACTEMENT la scène, dans le vert pâle du parc
     * (#E8F8D3). Il sert de repère d'atelier ; posé sur une bouille, il la
     * recouvre entièrement.
     *
     * On tombe dessus dès qu'un accessoire demande une variante que le rouleau
     * n'a pas : `allerImage` borne à la dernière image, et c'est justement une
     * de ces images-là. Le symptôme est spectaculaire — la bouille disparaît
     * derrière un rectangle — et rien ne le signale.
     *
     * Il n'a rien à faire à l'écran : on ne le dessine pas. Une variante
     * introuvable rend donc une tête SANS accessoire, ce qui se comprend, au
     * lieu d'une tête effacée, qui ne se comprend pas.
     */
    // On ne touche PAS à `visible` : `apply()` s'en sert pour décider quelles
    // couches teinter (`if (face.ca.c.acc._visible)`). Le marqueur porte donc
    // son propre drapeau, que seul le dessin regarde.
    const masquerMarqueur = (c) => { if (c) c.marqueur = marqueurSeul(this, c); };
    masquerMarqueur(caC); masquerMarqueur(cbC);
    masquerMarqueur(caAcc); masquerMarqueur(cbAcc);
    masquerMarqueur(caAcc2); masquerMarqueur(cbAcc2);

    aller(oa, eyeId + 1); aller(ob, eyeId + 1);
    const oaO = oa && oa.enfantNomme('o'), obO = ob && ob.enfantNomme('o');
    aller(oaO && oaO.enfantNomme('p'), eyeSc + 1);
    aller(obO && obO.enfantNomme('p'), eyeSc + 1);
    aller(b, mouthId + 1);
    const bb = b && b.enfantNomme('b');
    if (bb) bb.enLecture = false;

    const cP = (i) => P[i] || P[0];
    const teinter = (c, i) => { if (c) c.teinte = cP(i); };
    teinter(pa && pa.enfantNomme('col'), faceColor);
    teinter(pb && pb.enfantNomme('col'), faceColor);
    const bbCol = bb && bb.enfantNomme('col');
    teinter(bbCol && bbCol.enfantNomme('col'), faceColor);
    teinter(caC && caC.enfantNomme('col'), secondColor);
    teinter(caC && caC.enfantNomme('col3'), faceColor);
    teinter(cbC && cbC.enfantNomme('col'), secondColor);
    teinter(cbC && cbC.enfantNomme('col3'), faceColor);
    /*
     * C'EST L'AVANT QUI DÉCIDE POUR LES DEUX. `apply()` du SWF de famille ne
     * teste QU'UNE visibilité par jeu, celle de la couche AVANT, et teinte
     * ensuite les deux couches :
     *
     *     if (face.ca.c.acc._visible) {
     *       accColor1 → ca.c.acc.col   accColor1 → cb.c.acc.col
     *       accColor2 → ca.c.acc.col2  accColor2 → cb.c.acc.col2
     *       accColor3 → ca.c.acc.col3  accColor3 → cb.c.acc.col3
     *     }
     *     if (face.ca.c.acc2._visible) { … idem pour acc2 …
     *
     * Le portage testait CHAQUE couche séparément : une pièce d'arrière-plan
     * que le SWF cache gardait sa couleur brute là où l'époque la teignait
     * quand même, et l'inverse aussi. Six `setColor` par jeu, sous une seule
     * condition — celle de l'avant.
     */
    /*
     * ET POUR LES VARIANTES INJECTÉES, TOUS LES CLIPS DU NOM, pas seulement le
     * dernier posé.
     *
     * L'époque n'en teint qu'un par nom, et ce sont les DEUX rouleaux (`acc` et
     * `acc2`) qui lui donnent deux jeux de couleurs quand un accessoire en a
     * besoin — le type 15 peint du niveau 2, puis une ombre, puis encore du
     * niveau 2. Une variante que nous injectons n'a qu'un rouleau : elle pose
     * donc un clip par SÉRIE, et ceux-là se teignent tous. Les clips d'époque,
     * eux, gardent la règle du dernier posé (accessoire 9 variante 5 en dépend).
     */
    /*
     * UNE VARIANTE ANIMÉE pose, au lieu de ses niveaux, une PELLICULE
     * (`varFilm`) dont chaque image porte les siens. Ceux de l'image en cours
     * se teignent ici ; ceux des images suivantes naîtront plus tard, quand
     * `apply()` sera loin : la pellicule garde donc les trois teintes, et
     * `poser` les leur donne à la naissance.
     */
    const teinterNotres = (acc) => {
      const par = [null, accColor1, accColor2, accColor3];
      for (const e of acc.enfants.values()) {
        const o = e.objet;
        if (!o || !o.def) continue;
        if (o.def.varTeinte) teinter(o, par[o.def.varTeinte]);
        if (o.def.varFilm) {
          o.teintesVar = [null, cP(accColor1), cP(accColor2), cP(accColor3)];
          for (const f of o.enfants.values()) {
            const s = f.objet && f.objet.def && f.objet.def.varTeinte;
            if (s) f.objet.teinte = o.teintesVar[s];
          }
        }
      }
    };
    const jeu = (avant, arriere) => {
      if (!avant || !avant.visible) return;
      for (const acc of [avant, arriere]) {
        if (!acc) continue;
        teinter(acc.enfantNomme('col'), accColor1);
        teinter(acc.enfantNomme('col2'), accColor2);
        teinter(acc.enfantNomme('col3'), accColor3);
        teinterNotres(acc);
      }
    };
    jeu(caAcc, cbAcc);
    jeu(caAcc2, cbAcc2);
    /*
     * UN ACCESSOIRE DESSINÉ À MÊME LA TÊTE — le bonnet de Noël de Gromelin
     * (famille13-noel.swf). Sa famille n'a ni `c` ni `acc` : le bonnet est posé
     * directement dans `ca`, sous les noms d'époque `col`, `col2`, `col3`. On
     * le reconnaît à cela — pas de `c`, mais un `col2` — et il prend les trois
     * couleurs d'accessoire de l'état, comme le ferait un `acc`.
     */
    for (const tete of [ca, cb]) {
      if (!tete || tete.enfantNomme('c') || !tete.enfantNomme('col2')) continue;
      teinter(tete.enfantNomme('col'), accColor1);
      teinter(tete.enfantNomme('col2'), accColor2);
      teinter(tete.enfantNomme('col3'), accColor3);
    }
    this.appliquerHumeur();
    return this;
  };

  // ── emote() / applyEmote(id) ─────────────────────────────────────────────
  Moteur.prototype.appliquerHumeur = function () {
    const face = this.racine.face;
    if (!face) return;
    const r = this.racine;
    const b = face.enfantNomme('b'), bb = b && b.enfantNomme('b');
    if (bb) bb.allerImage(r.emoteMouth + 1, false);
    for (const nom of ['oa', 'ob']) {
      const o = face.enfantNomme(nom), oo = o && o.enfantNomme('o');
      if (oo) oo.allerImage(r.emoteEye + 1, false);
    }
  };
  /*
   * LA GREFFE DES ÉMOTES D'AILLEURS.
   *
   * `emotes.json` porte les dessins récoltés dans les autres familles — la
   * fumée et le chocapic du jutsu — renumérotés au-delà de la plage d'un SWF
   * pour ne heurter aucun caractère de la famille d'accueil. On les verse
   * dans ses tables, une fois : le moteur les dessine ensuite comme les
   * siens, `formeDe` et `dessinerClip` ne voient pas la différence.
   *
   * Idempotent, et sans effet sur une famille qui les a déjà : c'est la même
   * `defs` qui sert toutes les bouilles d'une page.
   */
  Moteur.prototype.greffer = function (paquet) {
    if (!paquet || !this.defs) return this;
    this.emotes = paquet;
    if (this.defs._emotesGreffees) return this;
    Object.entries(paquet.formes || {}).forEach(([id, f]) => {
      const n = Number(id);
      if (!this.defs.formes.has(n)) this.defs.formes.set(n, f);
    });
    Object.entries(paquet.sprites || {}).forEach(([id, sp]) => {
      const n = Number(id);
      if (!this.defs.sprites.has(n)) this.defs.sprites.set(n, sp);
    });
    this.defs._emotesGreffees = true;
    return this;
  };

  /* ── LES PRUNELLES ────────────────────────────────────────────────────────
   *
   * L'iris d'une bouille, c'est le clip `p` de `oa.o` (et son jumeau `ob.o`) :
   * un ROULEAU que `definir` cale par `gotoAndStop(eyeSc + 1)`. Greffer une
   * prunelle, c'est donc AJOUTER UNE IMAGE à ce rouleau — pas plus.
   *
   * Ce qu'il faut savoir pour le faire proprement :
   *
   *   · UNE IMAGE DE ROULEAU EST UN DELTA. Elle ne pose pas tout : elle
   *     modifie ce que la précédente a laissé. Poser l'iris d'hiko au bout du
   *     rouleau, c'est donc d'abord RETIRER ce que la dernière image de la
   *     famille d'accueil laisse traîner, puis poser ce qu'hiko pose. Le
   *     paquet récolté ne porte que les poses ; les retraits se calculent ici,
   *     où l'on connaît l'hôte.
   *
   *   · L'INDEX EST DONNÉ, pas déduit. Une bouille désigne sa prunelle par un
   *     NUMÉRO inscrit dans sa chaîne d'état et vendu comme tel en boutique :
   *     il doit vouloir dire la même chose partout, pour toujours. Le paquet
   *     porte l'index de chacune ; on comble le rouleau jusque-là si la
   *     famille d'accueil est plus courte que celle du relevé.
   */

  // TOUS les sprites qu'un clip pose sous un NOM d'instance donné — lus à même
  // les définitions, sans monter le moteur. Il y en a plusieurs quand le clip
  // est un rouleau : l'œil `oa` porte neuf formes d'œil, une par image, toutes
  // nommées `o`.
  function sousSprites(defs, sp, nom) {
    const out = [];
    if (!sp) return out;
    for (const im of (sp.images || [])) {
      for (const o of (im || [])) {
        if (o.t !== 'pose' || o.nom !== nom || !(o.ch >= 0)) continue;
        const s = defs.sprites.get(o.ch);
        if (s && out.indexOf(s) < 0) out.push(s);
      }
    }
    return out;
  }
  // Le VISAGE, sur la racine — la règle de `creerVisage`, sans instancier.
  function spriteVisage(defs) {
    const etats = etatsDe(defs.racine);
    const dernier = etats[etats.length - 1] || new Map();
    let cible = null;
    for (const p of dernier.values()) {
      if (p.nom === 'face') { cible = p; break; }
      if (!cible && defs.sprites.has(p.ch)) cible = p;
    }
    return cible ? (defs.sprites.get(cible.ch) || null) : null;
  }
  /**
   * Les rouleaux d'iris d'une famille — les `p` de `oa.o` et `ob.o`.
   *
   * Trois niveaux de rouleau s'emboîtent, et il faut les descendre tous :
   * `oa` a une image par forme d'œil (neuf dans la famille 0), chacune pose
   * son `o`, et chaque `o` porte le `p` des iris. En pratique les deux yeux
   * partagent leur clip et les neuf formes partagent leur rouleau d'iris — on
   * dédoublonne donc, et il n'en reste qu'un. Mais on ne le SUPPOSE pas : une
   * famille qui séparerait ses rouleaux serait greffée quand même.
   */
  function rouleauxIris(defs) {
    const face = spriteVisage(defs);
    const out = [];
    for (const cote of ['oa', 'ob']) {
      for (const oeil of sousSprites(defs, face, cote)) {
        for (const o of sousSprites(defs, oeil, 'o')) {
          for (const p of sousSprites(defs, o, 'p')) {
            if (out.indexOf(p) < 0) out.push(p);
          }
        }
      }
    }
    return out;
  }

  // Ce qu'un rouleau laisse posé à l'image n : profondeur → ordre de pose.
  function etatDuRouleau(sp, n) {
    const par = new Map();
    for (let i = 1; i <= n && i <= sp.images.length; i++) {
      (sp.images[i - 1] || []).forEach((o) => {
        if (o.t === 'retire') par.delete(o.prof);
        else if (o.t === 'pose') par.set(o.prof, o);
      });
    }
    return par;
  }

  /**
   * Greffe les prunelles récoltées (`public/fbouille/prunelles.json`) dans une
   * famille. Idempotent : la même `defs` sert toutes les bouilles d'une page.
   * Rend la table `{ cle: index }` des prunelles disponibles.
   */
  function grefferPrunelles(defs, paquet) {
    if (!defs || !paquet) return (defs && defs._prunelles) || {};
    if (defs._prunelles) return defs._prunelles;
    Object.entries(paquet.formes || {}).forEach(([id, f]) => {
      const n = Number(id);
      if (!defs.formes.has(n)) defs.formes.set(n, f);
    });
    Object.entries(paquet.sprites || {}).forEach(([id, sp]) => {
      const n = Number(id);
      if (!defs.sprites.has(n)) defs.sprites.set(n, sp);
    });
    const rouleaux = rouleauxIris(defs);
    const table = {};
    for (const iris of (paquet.iris || [])) {
      const index = Number(iris.index);
      if (!(index >= 0)) continue;
      for (const r of rouleaux) {
        /*
         * ON N'ÉCRASE JAMAIS UN IRIS EXISTANT. L'index est le même pour toutes
         * les familles — c'est ce qui fait qu'une chaîne d'état veut dire la
         * même chose partout —, mais une famille peut avoir un rouleau plus
         * long que celui du relevé : hiko en a dix-neuf. Y poser la greffe
         * remplacerait un de ses propres iris chez ceux qui le portent. On
         * n'ajoute donc qu'AU-DELÀ de ce que la famille a déjà.
         */
        if (index < r.images.length) continue;
        // On comble jusqu'à la place voulue : une image vide ne change rien à
        // ce qui est posé, et personne ne la désigne.
        while (r.images.length < index) r.images.push([]);
        const restant = etatDuRouleau(r, r.images.length);
        const poses = iris.ordres || [];
        const gardees = new Set(poses.map((o) => o.prof));
        const ordres = [];
        for (const prof of restant.keys()) if (!gardees.has(prof)) ordres.push({ t: 'retire', prof });
        for (const o of poses) ordres.push(Object.assign({}, o));
        r.images[index] = ordres;
        r.n = r.images.length;
        // Le moteur mémorise l'état de chaque image d'un rouleau : la mémoire
        // est périmée dès qu'on y ajoute quoi que ce soit.
        delete r._etats;
      }
      table[iris.cle] = index;
    }
    defs._prunelles = table;
    return table;
  }

  /* ── LE MAQUILLAGE D'EGERIE ──────────────────────────────────────────────
   *
   * Le maquillage de la famille 14 n'est pas un accessoire : il est dessiné
   * DANS les clips de la bouche et des yeux d'Egerie, image par image — c'est
   * ainsi qu'il suit la bouche qui parle et l'œil qui se ferme. Le paquet
   * récolté (`public/fbouille/maquillage-egerie.json`, par
   * scripts/extract-maquillage-egerie.js) porte, pour chaque image des deux
   * clips, les couches de maquillage et leur matrice.
   *
   * La greffe en fait des IMAGES DE ROULEAU, comme les prunelles : au bout du
   * rouleau des bouches, « bouche k + maquillage teinte t » ; au bout du
   * rouleau des yeux, « œil k + maquillage teinte t ». Chacune est une COPIE du
   * clip d'origine de la famille d'accueil — ses images, ses étiquettes, ses
   * scripts —, où chaque image reçoit en plus les couches de maquillage de
   * l'image d'Egerie qui lui répond. La bouche d'Egerie est la bouche 2 de la
   * famille 0 (même clip) et son œil a la ligne de temps des yeux 1 et 2 : là,
   * image pour image. Ailleurs, on cale par ÉTIQUETTE (parle0, rire0, ferme,
   * regardG…) : le maquillage suit les poses, avec les formes d'Egerie.
   *
   * Rien d'autre ne change : le porteur garde ses yeux, sa bouche, son iris (le
   * rouleau `p` est celui du clip copié — les prunelles y sont), ses humeurs,
   * ses émotes et son accessoire. Une bouille désigne le maquillage par sa
   * chaîne d'état, aux places de la bouche et des yeux :
   *
   *     index = base × (1 + t) + k        base = longueur d'origine du rouleau
   *
   * L'index est donc le même partout, pour toujours, tant que les teintes se
   * suivent sans s'insérer. On ne greffe que là où le rouleau a EXACTEMENT sa
   * longueur d'origine : une autre famille (hiko, les incarnations d'époque)
   * n'a ni ces bouches ni ces yeux, et ses index ne voudraient rien dire.
   */
  const MAQUILLAGE_PROF = 200;       // les couches greffées, au-dessus de tout le clip
  const MAQUILLAGE_SPRITES = 600000; // les premiers identifiants des clips composés

  // Les rouleaux du visage posés sous ces noms — `b` pour les bouches, `oa`
  // et `ob` pour les yeux (la famille 0 n'en a qu'un, partagé).
  function rouleauxDuVisage(defs, noms) {
    const face = spriteVisage(defs);
    const out = [];
    for (const nom of noms) {
      for (const r of sousSprites(defs, face, nom)) if (out.indexOf(r) < 0) out.push(r);
    }
    return out;
  }
  // Ce qu'une image du rouleau pose sous ce nom : la bouche k pose son `b`,
  // l'œil k son `o`.
  function poseDuRouleau(r, image, nom) {
    for (const o of etatDuRouleau(r, image).values()) if (o.nom === nom) return o;
    return null;
  }
  // Les positions d'étiquette d'un clip, triées et dédoublonnées (la bouche 0
  // pose « parle0 » et « parle2 » sur la même image).
  function bornesDe(def) {
    const pos = new Set([1]);
    Object.values(def.labels || {}).forEach((v) => { if (v >= 1) pos.add(v); });
    return [...pos].sort((a, b) => a - b);
  }
  // Le début du segment qui contient l'image f, et sa longueur.
  function segmentDe(def, bornes, f) {
    let debut = 1;
    for (const b of bornes) if (b <= f) debut = b;
    let fin = def.n + 1;
    for (const b of bornes) if (b > debut) { fin = b; break; }
    return { debut, longueur: fin - debut };
  }
  /**
   * L'image du MODÈLE (le clip d'Egerie) qui répond à l'image f de l'HÔTE.
   * Même ligne de temps : la même image. Sinon, la même étiquette, au même
   * décalage — borné à la longueur du segment chez le modèle.
   */
  function imageCorrespondante(f, hote, modele, meme) {
    if (meme) return Math.min(f, modele.n);
    const seg = segmentDe(hote, bornesDe(hote), f);
    let nom = null;
    for (const [k, v] of Object.entries(hote.labels || {})) if (v === seg.debut) { nom = k; break; }
    const debutM = (nom && modele.labels && modele.labels[nom]) ? modele.labels[nom] : (seg.debut === 1 ? 1 : 0);
    if (!debutM) return Math.min(f, modele.n);      // une étiquette que le modèle n'a pas
    const segM = segmentDe(modele, bornesDe(modele), debutM);
    return Math.min(debutM + Math.min(f - seg.debut, segM.longueur - 1), modele.n);
  }
  // La copie d'un clip de l'hôte, chaque image augmentée des couches de
  // maquillage de l'image d'Egerie qui lui répond. Les couches sont RETIRÉES
  // puis reposées à chaque image : une image de pellicule est un delta, et une
  // couche absente de l'image suivante doit disparaître.
  function composerClip(hote, modele, decalageForme) {
    const meme = hote.n === modele.n
      && JSON.stringify(hote.labels || {}) === JSON.stringify(modele.labels || {});
    const profs = new Set();
    (modele.images || []).forEach((ops) => ops.forEach((o) => profs.add(o.prof)));
    const images = hote.images.map((im, i) => {
      const g = imageCorrespondante(i + 1, hote, modele, meme);
      const sortie = (im || []).slice();
      profs.forEach((prof) => sortie.push({ t: 'retire', prof: MAQUILLAGE_PROF + prof }));
      (modele.images[g - 1] || []).forEach((o) => sortie.push({
        t: 'pose', ch: o.ch + decalageForme, prof: MAQUILLAGE_PROF + o.prof,
        M: o.M, nom: null, masque: 0, cx: null, ratio: null, deplace: false,
      }));
      return sortie;
    });
    const copie = Object.assign({}, hote, { images });
    delete copie._etats;
    return copie;
  }
  /**
   * Greffe le maquillage d'Egerie dans une famille : les rouleaux des bouches
   * et des yeux reçoivent, pour chaque teinte et chaque type d'origine, une
   * image « type + maquillage ». Idempotent. Rend la table
   * `{ teintes: { cle: t }, base: { bouches, yeux } }`, ou null si la famille
   * n'est pas celle du relevé.
   */
  function grefferMaquillage(defs, paquet) {
    if (!defs || !paquet || !paquet.bouche || !paquet.oeil) return (defs && defs._maquillage) || null;
    if (defs._maquillage !== undefined) return defs._maquillage;
    const base = paquet.base || {};
    const bouches = rouleauxDuVisage(defs, ['b']);
    const yeux = rouleauxDuVisage(defs, ['oa', 'ob']);
    const conforme = bouches.length && yeux.length
      && bouches.every((r) => r.images.length === base.bouches)
      && yeux.every((r) => r.images.length === base.yeux);
    if (!conforme) { defs._maquillage = null; return null; }

    const teintes = paquet.teintes || [];
    // Les formes, une copie par teinte : les couches « levres » et « fard »
    // prennent la couleur de la teinte, les « fixe » (cils, sourcils) restent.
    const DECALAGE_TEINTE = 1000;
    teintes.forEach((teinte, t) => {
      Object.entries(paquet.formes || {}).forEach(([id, f]) => {
        const n = Number(id) + t * DECALAGE_TEINTE;
        if (defs.formes.has(n)) return;
        defs.formes.set(n, {
          id: n, bounds: f.bounds,
          couches: (f.couches || []).map((c) => ({
            d: c.d,
            rgb: c.role === 'levres' ? teinte.levres : c.role === 'fard' ? teinte.fard : c.rgb,
            alpha: c.alpha == null ? 1 : c.alpha, degrade: c.degrade || null, trait: !!c.trait,
          })),
        });
      });
    });

    // Les clips composés prennent des identifiants d'une plage à eux, au-delà
    // de tout ce qui se greffe par paquet (émotes 100000-300000, prunelles
    // 300000, formes du maquillage 500000) : une greffe qui viendrait APRÈS
    // avec ses propres numéros ne doit ni écraser ni retrouver les nôtres.
    let prochain = MAQUILLAGE_SPRITES;
    defs.sprites.forEach((_, id) => { if (id > prochain) prochain = id; });
    const greffer = (rouleaux, nom, modele, baseN) => {
      rouleaux.forEach((r) => {
        teintes.forEach((teinte, t) => {
          for (let k = 0; k < baseN; k++) {
            const pose = poseDuRouleau(r, k + 1, nom);
            const hote = pose && defs.sprites.get(pose.ch);
            if (!hote) continue;
            const index = baseN * (1 + t) + k;
            prochain += 1;
            defs.sprites.set(prochain, composerClip(hote, modele, t * DECALAGE_TEINTE));
            while (r.images.length < index) r.images.push([]);
            const restant = etatDuRouleau(r, r.images.length);
            const ordres = [];
            for (const prof of restant.keys()) if (prof !== pose.prof) ordres.push({ t: 'retire', prof });
            ordres.push(Object.assign({}, pose, { ch: prochain }));
            r.images[index] = ordres;
            r.n = r.images.length;
            delete r._etats;
          }
        });
      });
    };
    greffer(bouches, 'b', paquet.bouche, base.bouches);
    greffer(yeux, 'o', paquet.oeil, base.yeux);
    const table = { teintes: {}, base: { bouches: base.bouches, yeux: base.yeux } };
    teintes.forEach((teinte, t) => { table.teintes[teinte.cle] = t; });
    defs._maquillage = table;
    return table;
  }

  /*
   * LES DEUX CHUTES, RYTHMÉES À LA MAIN.
   *
   * Relevé sur les pellicules d'époque, en battements de quarante par seconde
   * comptés depuis le début de l'animation :
   *
   *   JUTSU (famille 12, étiquette `jutsu2`). La fumée et le chocapic
   *   paraissent ensemble ; la fumée s'efface de cinq pour cent par battement
   *   — c'est la boucle de l'image 133 — et disparaît au vingtième ; le
   *   chocapic reste jusqu'au bout. On ne rejoue PAS le « regarde ailleurs »
   *   qui la précède chez hiko : ici la chute commence à la fumée.
   *
   *   TOUX (famille 15, étiquettes `gumNext` et `tousse`). Le NUAGE se pose
   *   d'abord, aux trois quarts d'opacité, et s'efface de cinq pour cent par
   *   battement — vingt battements, la boucle de son image 93. Par-dessus,
   *   les sursauts : six battements sur la courbe relevée (`emotes.json`,
   *   `toux.secousse`), la bouche qui s'ouvre au début de chacun et se
   *   referme à sa fin, les yeux clos du début à la fin. On ne rejoue pas la
   *   BULLE de chewing-gum qui l'amène chez elle — mais le nuage, lui, reste :
   *   c'est lui qui fait la quinte.
   */
  const JUTSU_FUMEE = 20;              // battements pendant lesquels la fumée tient
  const JUTSU_FIN = 129;               // de `jutsu2` au retour au repos
  /*
   * QUATRE SURSAUTS, ET NON DEUX — le seul écart assumé avec le relevé.
   *
   * La famille 15 en fait deux, à dix battements d'intervalle, et referme en
   * vingt-cinq. C'est court parce que ce n'est pas elle qui porte la quinte :
   * chez elle, la bulle de chewing-gum vient d'éclater et un gros nuage
   * couvre la tête pendant tout ce temps — la secousse ne fait qu'accompagner
   * le nuage. On nous demande la toux SANS la bulle : il ne reste que la
   * secousse, et elle est discrète (deux degrés, trois pixels sur deux cent
   * quarante). Deux sursauts en six dixièmes de seconde passeraient inaperçus.
   *
   * On garde donc la courbe et le rythme d'époque — rien n'est amplifié,
   * chaque sursaut est celui du relevé, au dixième de degré près — et l'on
   * prolonge la quinte à quatre, un peu plus d'une seconde. C'est une toux,
   * plus un hoquet.
   */
  const TOUX_SURSAUTS = [0, 10, 20, 30];
  const TOUX_FIN = 45;
  /*
   * CLIN D'ŒIL. Le visage ne joue rien, c'est le moteur qui tient le compte,
   * comme pour la toux : l'œil est clos dès le départ, se rouvre à
   * CLIN_OUVRE (une petite demi-seconde — un vrai clin est bref), et le
   * sourire tient encore un peu avant que tout rentre, à CLIN_FIN.
   */
  const CLIN_OUVRE = 20;
  const CLIN_FIN = 38;
  /*
   * « 67 » (id 19) — réclamée par tout le parc. Une recette encore : les yeux
   * se ferment L'UN APRÈS L'AUTRE, un battement chacun, la tête penche du côté
   * de l'œil clos, et de chaque côté du visage un 6 et un 7 se pèsent — l'un
   * monte quand l'autre descend. Les deux chiffres ne sont pas dessinés pour
   * l'occasion : ce sont ceux des points gagnés à Frutisnake (Popup.as,
   * `chiffresRouge`, l'image n+1 porte le chiffre n).
   */
  const SS_BATTEMENT = 9;              // un œil : un petit quart de seconde
  const SS_BATTEMENTS = 8;             // six, sept, six, sept…
  const SS_FIN = SS_BATTEMENT * SS_BATTEMENTS + 6;
  const SS_PENCHE = 0.06;              // radians
  const SS_CENTRE = { x: 50, y: 60 };  // le pivot de la tête, repère de la scène
  const SS_POSE = { x6: 2, x7: 70, y: 62, amp: 8, taille: 24 };   // les deux chiffres, repère de la scène
  const SS_CHIFFRES = { 6: '/snake3/sprites/chiffresRouge007.svg', 7: '/snake3/sprites/chiffresRouge008.svg' };
  /*
   * LES EFFETS RECYCLÉS DES JEUX. Les émotes d'après « 67 » ne dessinent rien
   * non plus : elles posent sur la bouille des images que le parc a déjà —
   * les étoiles et le nuage de MiniPixiz, la bombe de Frutisnake. Une image
   * se charge à la première demande et sert à toutes les bouilles ; tant
   * qu'elle n'est pas là, l'émote joue sans elle.
   *
   *   20 assomme   un coup sur la tête : elle s'enfonce, les yeux se ferment,
   *                trois étoiles de MiniPixiz (partMiniStarFull) lui tournent
   *                autour du crâne pendant qu'elle dodeline ;
   *   21 explose   la bombe de Frutisnake (clip « bombe », 22 images) posée
   *                sur le crâne : la mèche brûle, elle tremble, la boule de
   *                feu passe ; le visage en sort noirci, les yeux clos, sous
   *                deux nuages de MiniPixiz (partCloud) qui montent.
   */
  const PIXIZ = '/minipixiz/sprites/', SNAKE = '/snake3/sprites/';
  const fichier3 = (n) => String(n).padStart(3, '0');
  const AS_ETOILE = PIXIZ + 'shape697.svg';                   // partMiniStarFull
  const AS_COUP = 7, AS_OUVRE = 92, AS_FIN = 108;
  const AS_ORBITE = { x: 50, y: 12, rx: 26, ry: 7, taille: 13, vitesse: 0.17 };
  const EX_BOMBE = (n) => SNAKE + 'bombe' + fichier3(n) + '.svg';      // 1 : la bombe ; 2 à 22 : la boule de feu
  const EX_NUAGE = [745, 746, 747, 747, 748, 748, 749, 749, 750, 751].map((n) => PIXIZ + 'shape' + n + '.svg');   // partCloud
  const EX_MECHE = 34;                 // la mèche brûle
  const EX_FEU = 21;                   // les 21 images de la boule de feu, une par battement
  const EX_OUVRE = 96, EX_PROPRE = 118, EX_FIN = 122;
  const EX_POSE = { x: 50, y: 20, echelle: 0.62, ancre: { x: -16.15, y: -34.65 }, feu: { x: 50, y: 40, echelle: 0.4 } };
  const EFFETS_URLS = [AS_ETOILE].concat(EX_NUAGE, Array.from({ length: 22 }, (_, i) => EX_BOMBE(i + 1)));
  const ssImages = {};
  function imageEffet(url) {
    if (typeof global.Image !== 'function') return null;
    if (!ssImages[url]) { const im = new global.Image(); im.src = url; ssImages[url] = im; }
    const im = ssImages[url];
    return im.complete && im.naturalWidth ? im : null;
  }
  /** Toutes les images d'effets, chargées : une promesse (les planches d'images l'attendent). */
  function prechargerSixSept() {
    if (typeof global.Image !== 'function') return Promise.resolve();
    const urls = [SS_CHIFFRES[6], SS_CHIFFRES[7]].concat(EFFETS_URLS);
    return Promise.all(urls.map((u) => new Promise((ok) => {
      imageEffet(u);
      const im = ssImages[u];
      if (im.complete) ok(); else { im.addEventListener('load', ok); im.addEventListener('error', ok); }
    })));
  }
  const imageChiffre = (n) => imageEffet(SS_CHIFFRES[n]);
  // BISOU : « rougir » mène la fin ; la bouche en bec ne doit pas rendre la
  // main avant elle — on lui donne plus de tours qu'il n'en faut.
  const BISOU_TOURS = 40;
  const TOUX_NUAGE = 20;               // « _alpha -= 5 » vingt fois, chez elle

  Moteur.prototype.humeur = function (id) {
    const h = HUMEURS[id] || HUMEURS[0];
    this.racine.emoteEye = h[0];
    this.racine.emoteMouth = h[1];
    this.appliquerHumeur();
    return this;
  };

  // ── action(id) / playAnim(id) — porté du script racine ───────────────────
  Moteur.prototype.action = function (id) {
    this.racine.next = id;
    if (this.racine.flStop) this.jouerAnim(id);
    return this;
  };

  Moteur.prototype.jouerAnim = function (id) {
    const face = this.racine.face;
    if (!face) return this;
    if (id === undefined || id === null) id = 1;
    id = Avm.nombre(id);
    const r = this.racine;
    const b = face.enfantNomme('b'), bb = b && b.enfantNomme('b');
    const oa = face.enfantNomme('oa'), ob = face.enfantNomme('ob');
    const oaO = oa && oa.enfantNomme('o'), obO = ob && ob.enfantNomme('o');
    const oeil = (c) => { if (oaO) oaO.allerImage(c, false); if (obO) obO.allerImage(c, false); };
    const oeilJoue = (ca, cb) => { if (oaO) oaO.allerImage(ca, true); if (obO) obO.allerImage(cb, true); };
    const oeilCompt = (v) => { if (oaO) oaO.vars.compt = v; if (obO) obO.vars.compt = v; };
    const muet = () => { if (bb) bb.vars.flMute = true; };
    // Le fard kaki n'appartient qu'à « beurk » : toute autre animation
    // — le retour au repos compris — le range.
    this.fardKaki = (id === 13);
    // Et les deux chutes ne durent que le temps de la leur — le clin d'œil
    // aussi, qui tient son compte de la même façon.
    if (id !== 14 && id !== 15 && id !== 17 && id !== 19 && id !== 20 && id !== 21) this.chute = null;
    // Comme les substitutions de dessins : elles ne valent que pour l'émote
    // qui les a posées (cf. `remplacements`). Et la colombe ne survit pas au
    // gum qui l'a lâchée.
    if (id !== 16) this.remplacements = null;
    this.colombe = null; this.colombeLachee = false;
    // Quelle émote joue — le ralenti des trois empruntées s'y adosse, et son
    // compteur repart avec elles (cf. RALENTI_EMOTES).
    this.animCourante = id;
    this.ralentiCompteur = 0;

    if (id === 0) {
      r.endAnim();
      r.flStop = true;
      face.allerImage(1, false);
      oeil(r.emoteEye + 1);
      muet();
      if (bb) bb.allerImage(r.emoteMouth + 1, false);
    } else if (id === 1) {
      r.flStop = false;
      face.allerImage('parle', true);
      oeil(r.emoteEye + 1);
      muet();
      if (bb) bb.allerImage('parle' + Math.floor(this.alea() * 4), true);
    } else if (id === 2 || id === 3) {
      const nom = id === 2 ? 'rire' : 'mdr';
      r.flStop = false; r.next = 0;
      face.vars.compt = 4;
      face.allerImage(nom, true);
      oeil(4);
      muet();
      if (bb) bb.allerImage(nom + '0', true);
    } else if (id === 4) {
      r.flStop = false; r.next = 0;
      face.allerImage('langue', true);
      oeil(2);
      /*
       * LES DRAPEAUX AVANT LE SAUT — et pas après, comme le SWF les écrit.
       *
       * « Lorsqu'on joue :p, la bouille siffle et se régale dans la foulée. »
       *
       * La bouche tient sa propre boucle. Son image 54, à la fin de
       * `langueLoop`, dit : « si `flMute`, ne rien faire », sinon décompter
       * `compt` et reboucler, et à zéro rendre la main au visage
       * (`_parent._parent.play()`). Ne rien faire, c'est laisser la tête de
       * lecture continuer tout droit — et tout droit, après `langueLoop`,
       * il y a `siffle` (image 60) puis `bave` (80). D'où le sifflet et la
       * bavette qui suivaient la langue.
       *
       * Le script racine écrit `gotoAndPlay("langue")` PUIS `flMute = true`.
       * Sous Flash les deux ordres se valent : le script d'une image ne
       * s'exécute qu'au rendu suivant, si bien que l'image 46 — qui pose
       * `flMute = false` — passe APRÈS, et la boucle fonctionne. Ici les
       * scripts d'image partent tout de suite, dans `allerImage` : l'ordre
       * du SWF donnait donc l'inverse, un `flMute` resté vrai, et la boucle
       * sautée. On pose les drapeaux d'abord ; l'étiquette les corrige
       * ensuite, exactement comme d'époque. C'est d'ailleurs ce que font
       * déjà toutes les autres animations (`muet()` vient avant le saut) —
       * la 4 était la seule à l'écrire dans l'autre sens.
       */
      if (bb) { bb.vars.flMute = true; bb.vars.compt = 10; bb.allerImage('langue', true); }
    } else if (id === 5) {
      r.flStop = false; r.next = 0;
      face.allerImage('rougir', true);
      oeil(3);
      muet();
      if (bb) bb.allerImage(1, false);
      face.vars.compt = 40;
    } else if (id === 6) {
      r.flStop = false; r.next = 0;
      face.allerImage('regard', true);
      face.vars.compt = 30;
      oeilJoue('regardG', 'regardD');
      muet();
      if (bb) bb.allerImage(r.emoteMouth + 1, false);
      oeilCompt(30);
    } else if (id === 7) {
      r.flStop = false; r.next = 0;
      face.allerImage('sifflote', true);
      oeilJoue('regardH', 'regardH');
      muet();
      if (bb) { bb.allerImage('siffle', true); bb.vars.compt = 7; }
      face.vars.compt = 5;
      oeilCompt(55);
      // La note d'Egerie (une clé de sol) à la place de la croche, pour qui y a droit.
      if (this.emotesVariante === 'egerie') this.remplacements = this.remplacementsDuSifflote(this.paquetEgerie('sifflote'));
    } else if (id === 8) {
      r.flStop = false; r.next = 0;
      face.allerImage('gum', true);
      oeil(r.emoteEye + 1);
      muet();
      if (bb) bb.allerImage('souffle', false);
      // Le gum d'Egerie — bulle verte, éclatement et tache à elle, et la
      // colombe qui s'envole à l'éclatement — pour qui y a droit.
      if (this.emotesVariante === 'egerie') this.remplacements = this.remplacementsDuGum(this.paquetEgerie('gum'));
    } else if (id === 9) {
      r.flStop = false; r.next = 0;
      face.allerImage('question', false);
      oeilJoue('regardH', 'regardH');
      face.vars.compt = 3;
      muet();
      if (bb) bb.allerImage(2, false);
      oeilCompt(80);
    } else if (id === 10) {
      r.flStop = false; r.next = 0;
      face.vars.compt = 60;
      face.allerImage('miam', true);
      oeil(3);
      muet();
      if (bb) bb.allerImage('bave', true);
    } else if (id === 11) {
      r.flStop = false; r.next = 0;
      face.vars.compt = 4;
      face.allerImage('pleurer', true);
      oeil('ferme');
      muet();
      if (bb) bb.allerImage('rire0', true);
    } else if (id === 12) {
      r.flStop = false; r.next = 0;
      face.allerImage('larme', false);
      oeil('triste');
      muet();
      if (bb) bb.allerImage(2, false);
    } else if (id === 13) {
      /*
       * BEURK — la seule animation qui ne soit pas dans le SWF.
       *
       * Elle n'invente rien : elle emprunte la PELLICULE de « rougir », dont
       * le seul apport est le fard des joues, et lui met le visage de la
       * TRISTESSE — l'humeur 2, `HUMEURS[2] = [2, 1]`, l'œil triste et la
       * bouche en coin. « Rougir » y mettait le même œil (3 = 2 + 1) mais
       * gardait la bouche neutre : c'est là, et là seulement, que les deux
       * se séparent. Le fard, lui, passe au kaki (cf. CX_FARD_KAKI).
       *
       * On lit l'humeur dans HUMEURS plutôt que d'écrire 3 et 2 : si la
       * table bouge, la grimace suit.
       */
      const triste = HUMEURS[2];
      r.flStop = false; r.next = 0;
      face.allerImage('rougir', true);
      oeil(triste[0] + 1);
      muet();
      if (bb) bb.allerImage(triste[1] + 1, false);
      face.vars.compt = 40;
    } else if (id === 14) {
      /*
       * JUTSU — la chute d'hiko, sans son « regarde ailleurs ».
       *
       * Le visage ne joue rien : il DISPARAÎT (cf. `dessiner`), comme
       * l'image 132 d'hiko qui met les huit profondeurs du visage à
       * l'alpha zéro. Restent la fumée puis le chocapic, posés par le
       * moteur — les deux seuls dessins de la chute, greffés depuis la
       * famille 12.
       *
       * Sans la greffe, on ne fait rien : mieux vaut une bouille qui ne
       * bouge pas qu'une tête effacée et rien à sa place.
       */
      const paq = this.emotes;
      if (!paq || !paq.jutsu) return this;
      r.flStop = false; r.next = 0;
      face.allerImage(1, false);
      oeil(r.emoteEye + 1);
      muet();
      if (bb) bb.allerImage(r.emoteMouth + 1, false);
      // Un clip neuf n'a encore rien monté : sa liste d'affichage se remplit
      // au passage de l'image 1. Sans ce coup d'envoi, le chocapic — qui n'a
      // qu'une image et n'avance jamais — ne poserait jamais son dessin.
      const monter = (ch) => {
        const c = new Clip(this, this.defs.sprites.get(ch), null);
        c.allerImage(1, true);
        return c;
      };
      this.chute = {
        quoi: 'jutsu', t: 0,
        fumee: monter(paq.jutsu.fumee.ch),
        chocapic: monter(paq.jutsu.chocapic.ch),
      };
    } else if (id === 15) {
      /*
       * TOUSSE — la quinte de la famille 15, sans sa bulle de chewing-gum.
       *
       * Ce qu'elle emprunte est relevé sur ses images 90 et 97 : les yeux se
       * ferment, la bouche s'ouvre à chaque sursaut, la tête entière recule
       * sur la courbe de `toux.secousse` — et le NUAGE se pose par-dessus
       * tout, à sa profondeur 45, aux trois quarts d'opacité. C'est la bulle
       * qu'on laisse chez elle, pas le nuage.
       */
      r.flStop = false; r.next = 0;
      face.allerImage(1, false);
      oeil('ferme');
      muet();
      if (bb) bb.allerImage('parle1', true);
      this.chute = { quoi: 'toux', t: 0, nuage: null };
      // Le nuage, s'il est là. Sans lui la quinte joue quand même — elle est
      // seulement plus discrète.
      const nu = this.emotes && this.emotes.toux && this.emotes.toux.nuage;
      const defNu = nu && this.defs.sprites.get(nu.ch);
      if (defNu) {
        this.chute.nuage = new Clip(this, defNu, null);
        this.chute.nuage.allerImage(1, true);
      }
    } else if (id === 16) {
      /*
       * LE GUM D'HIKO — la même pellicule, d'autres dessins.
       *
       * On ne rejoue rien : c'est l'animation 8, à la lettre. La bulle est
       * celle de la famille (c'est la sienne qu'on mâche), elle enfle sur le
       * même tirage au sort, et la pellicule d'accueil mène la fin — la
       * tache qui reste, puis s'efface. Ce qu'on change, ce sont les TROIS
       * DESSINS de cette fin : les deux images de l'éclatement et la tache
       * passent à celles d'hiko, qui lui couvrent toute la figure.
       *
       * Sans la greffe (emotes.json absent) ou dans une famille dont la
       * pellicule ne pose pas de « tache », rien n'est substitué : on joue le
       * gum ordinaire, ce qui est le pire qui puisse arriver.
       */
      this.remplacements = this.remplacementsDuGum();
      r.flStop = false; r.next = 0;
      face.allerImage('gum', true);
      oeil(r.emoteEye + 1);
      muet();
      if (bb) bb.allerImage('souffle', false);
    } else if (id === 17) {
      /*
       * CLIN D'ŒIL — rien de dessiné. L'œil gauche (oa) sur l'image
       * « ferme » que « pleurer » et la toux utilisent déjà, l'œil droit
       * laissé à l'humeur du moment, et la bouche du Sourire (HUMEURS[3]).
       * Le visage reste sur son image de repos : c'est le moteur qui rouvre
       * l'œil et qui range tout (cf. avancerChute, CLIN_OUVRE / CLIN_FIN).
       */
      const sourire = HUMEURS[3];
      r.flStop = false; r.next = 0;
      face.allerImage(1, false);
      if (oaO) oaO.allerImage('ferme', false);
      if (obO) obO.allerImage(r.emoteEye + 1, false);
      muet();
      if (bb) bb.allerImage(sourire[1] + 1, false);
      this.chute = { quoi: 'clin', t: 0 };
    } else if (id === 20) {
      // ASSOMMÉ : les yeux clos, la bouche de la tristesse ; le moteur fait
      // tourner les étoiles et rouvre les yeux (cf. avancerChute, AS_*).
      const triste = HUMEURS[2];
      r.flStop = false; r.next = 0;
      face.allerImage(1, false);
      oeil('ferme');
      muet();
      if (bb) bb.allerImage(triste[1] + 1, false);
      imageEffet(AS_ETOILE);
      this.chute = { quoi: 'assomme', t: 0 };
    } else if (id === 21) {
      // EXPLOSE : rien ne bouge d'abord — la bombe est sur le crâne, la mèche
      // brûle. Le moteur fait le reste (cf. avancerChute, EX_*).
      r.flStop = false; r.next = 0;
      face.allerImage(1, false);
      oeil(r.emoteEye + 1);
      muet();
      EFFETS_URLS.forEach(imageEffet);
      this.chute = { quoi: 'explose', t: 0 };
    } else if (id === 19) {
      // « 67 » : le visage au repos, la bouche du Sourire ; le moteur ferme
      // les yeux tour à tour (cf. avancerChute, SS_BATTEMENT).
      const sourire = HUMEURS[3];
      r.flStop = false; r.next = 0;
      face.allerImage(1, false);
      if (oaO) oaO.allerImage('ferme', false);
      if (obO) obO.allerImage(r.emoteEye + 1, false);
      muet();
      if (bb) bb.allerImage(sourire[1] + 1, false);
      imageChiffre(6); imageChiffre(7);            // qu'ils soient là au premier battement
      this.chute = { quoi: 'sixsept', t: 0 };
    } else if (id === 18) {
      /*
       * BISOU — la pellicule de « rougir », dont le seul apport est le fard
       * des joues et qui mène la fin (quarante tours, comme rougir et
       * beurk) ; les yeux clos de « pleurer » ; et la bouche en bec que le
       * sifflote pose à l'étiquette « siffle », tenue tout du long : on lui
       * donne plus de tours qu'il n'en faut pour qu'elle ne rende pas la
       * main au visage avant lui.
       */
      r.flStop = false; r.next = 0;
      face.allerImage('rougir', true);
      oeil('ferme');
      muet();
      if (bb) { bb.allerImage('siffle', true); bb.vars.compt = BISOU_TOURS; }
      face.vars.compt = 40;
    }
    return this;
  };

  /*
   * QUI REMPLACE QUI, pour le gum d'hiko.
   *
   * La fin du chewing-gum tient dans les trois images qui suivent `gumNext`,
   * et la pellicule est la même dans toutes les familles : les poses SANS NOM
   * sont l'éclatement, dans l'ordre, et celle qui s'appelle « tache » est ce
   * qui reste sur la figure. On lit donc la famille d'accueil comme la récolte
   * a lu hiko (scripts/extract-emotes-bouille.js, `finDuGum`), et l'on apparie
   * dans l'ordre.
   *
   * La MATRICE reste celle de l'accueil : les deux dessins sont tracés dans le
   * même repère de visage — c'est le même gabarit d'une famille à l'autre —,
   * et garder le placement d'origine évite de faire dépendre la greffe d'un
   * relevé de plus.
   */
  Moteur.prototype.remplacementsDuGum = function (paquet) {
    const paq = paquet || (this.emotes && this.emotes.gum);
    const face = this.racine.face;
    if (!paq || !face || !face.def || !face.def.labels) return null;
    const deb = face.def.labels.gumNext;
    if (!deb) return null;
    /*
     * LA BULLE AUSSI — et dès le premier souffle.
     *
     * Chaque famille a la sienne, posée sous le nom `bubble` à l'étiquette
     * « gum » : un clip d'une seule image que la pellicule fait enfler. Celle
     * de la famille 0 est ROSE, l'éclatement d'hiko est JAUNE — on regardait
     * donc une bulle rose exploser en jaune. On échange le clip entier, à la
     * même profondeur et sous la même matrice : elle enfle comme avant, elle
     * est simplement de la bonne couleur du début à la fin.
     */
    const eclats = [];
    let tache = null;
    for (let i = deb; i < deb + 3; i++) {
      for (const o of (face.def.images[i - 1] || [])) {
        if (o.t !== 'pose' || !(o.ch >= 0)) continue;
        if (o.nom === 'tache') tache = o.ch; else eclats.push(o.ch);
      }
    }
    if (tache === null || !eclats.length) return null;
    const table = new Map();
    const gum = face.def.labels.gum;
    if (paq.bulle && gum) {
      for (const o of (face.def.images[gum - 1] || [])) {
        if (o.t === 'pose' && o.ch >= 0 && o.nom === 'bubble') table.set(o.ch, paq.bulle.ch);
      }
    }
    // L'éclatement d'hiko a deux images comme partout ; s'il en manquait une,
    // la dernière sert pour les suivantes plutôt que de laisser un trou.
    eclats.forEach((ch, i) => {
      const src = paq.eclats[Math.min(i, paq.eclats.length - 1)];
      if (src) table.set(ch, src.ch);
    });
    table.set(tache, paq.tache.ch);
    return table;
  };

  /*
   * LE RALENTI DES TROIS ÉMOTES EMPRUNTÉES.
   *
   * Le jutsu, la quinte de toux et le gum d'hiko passent trop vite : ce sont
   * les trois qui racontent quelque chose — une tête qui part en fumée, deux
   * sursauts, une bulle qui enfle puis éclate —, et à quarante images par
   * seconde l'œil n'a pas le temps de les lire.
   *
   * On ne touche NI aux dessins NI aux pellicules : on saute simplement une
   * image d'horloge sur sept, ce qui laisse la même à l'écran un battement de
   * plus. L'émote dure un sixième de plus (+17 %) et garde exactement son
   * déroulé — c'est le ralenti le plus discret qu'on puisse faire sans
   * réécrire une seule image.
   *
   * Sauter une image, c'est NE PAS BOUGER : on rend `false`, et la boucle de
   * rendu s'épargne un redessin identique. Elle ne s'endort pas pour autant —
   * il lui faut quarante battements de calme d'affilée, et il n'en vient
   * jamais qu'un.
   */
  const RALENTI_EMOTES = { 14: 7, 15: 7, 16: 7 };

  // Ce qu'Egerie prête pour une émote (`gum`, `sifflote`), ou rien.
  Moteur.prototype.paquetEgerie = function (quoi) {
    const e = this.emotes && this.emotes.egerie;
    return (e && e[quoi]) || null;
  };

  /*
   * QUI REMPLACE QUI, pour le sifflote d'Egerie.
   *
   * La note qui flotte près de la bouche est le SEUL clip que la pellicule
   * pose à « siffloteLoop », dans toutes les familles : une croche chez la
   * famille 0, une clé de sol chez Egerie. On lit la famille d'accueil comme
   * la récolte a lu la sienne, et l'on échange ce clip — même place, même
   * pellicule (quarante-huit images chez l'une comme chez l'autre).
   */
  Moteur.prototype.remplacementsDuSifflote = function (paq) {
    const face = this.racine.face;
    if (!paq || !paq.note || !face || !face.def || !face.def.labels) return null;
    const deb = face.def.labels.siffloteLoop;
    if (!deb) return null;
    const poses = (face.def.images[deb - 1] || []).filter((o) => o.t === 'pose' && o.ch >= 0);
    if (poses.length !== 1 || !this.defs.sprites.has(paq.note.ch)) return null;
    return new Map([[poses[0].ch, paq.note.ch]]);
  };

  /*
   * LA COLOMBE DU GUM D'EGERIE.
   *
   * Chez elle, un script attache le clip « bird » au moment où la bulle passe
   * cinquante pixels — l'image d'avant l'éclatement —, le pose en (−15, 20)
   * dans le repère du visage, puis le fait monter de (−3, −5) par battement
   * jusqu'à x < −70, où il est retiré. Le moteur ne joue pas attachMovie :
   * il fait la même chose lui-même, à partir de « gumNext » (l'éclatement,
   * un battement plus tard). Attachée par script, la colombe est AU-DESSUS
   * de tout le visage — c'est là qu'on la dessine.
   */
  Moteur.prototype.avancerColombe = function () {
    if (this.animCourante !== 8 || this.emotesVariante !== 'egerie') return false;
    const gum = this.paquetEgerie('gum');
    const col = gum && gum.colombe;
    const face = this.racine.face;
    if (!col || !face || !face.def || !face.def.labels || !this.defs.sprites.has(col.ch)) return false;
    if (!this.colombe) {
      const deb = face.def.labels.gumNext;
      if (!deb || face.frame < deb || this.colombeLachee) return false;
      this.colombeLachee = true;
      this.colombe = { x: col.depart.x, y: col.depart.y };
      return true;
    }
    this.colombe.x += col.pas.x;
    this.colombe.y += col.pas.y;
    if (this.colombe.x < col.jusqua) this.colombe = null;
    return true;
  };

  Moteur.prototype.avancer = function () {
    const pas = RALENTI_EMOTES[this.animCourante];
    if (pas) {
      this.ralentiCompteur = (this.ralentiCompteur || 0) + 1;
      if (this.ralentiCompteur % pas === 0) return false;
    }
    const bouge = this.racine.face ? this.racine.face.avancer() : false;
    const colombe = this.avancerColombe();
    return this.avancerChute() || colombe || bouge;
  };

  /*
   * LE BATTEMENT D'UNE CHUTE.
   *
   * Elle ne vit pas dans une pellicule — la famille d'accueil n'a pas ses
   * images — mais elle avance au même rythme, un cran par appel, et elle rend
   * VRAI tant qu'elle a quelque chose à montrer : c'est ce qui tient la boucle
   * de rendu éveillée et ce qui fait redessiner.
   */
  Moteur.prototype.avancerChute = function () {
    const ch = this.chute;
    if (!ch) return false;
    ch.t++;
    if (ch.quoi === 'jutsu') {
      // La fumée joue sa propre pellicule tant qu'elle est là.
      if (ch.t < JUTSU_FUMEE && ch.fumee) ch.fumee.avancer();
      if (ch.t >= JUTSU_FIN) { this.chute = null; this.jouerAnim(0); }
      return true;
    }
    if (ch.quoi === 'toux') {
      if (ch.t < TOUX_NUAGE && ch.nuage) ch.nuage.avancer();
      const face = this.racine.face;
      const bb = face && face.enfantNomme('b') && face.enfantNomme('b').enfantNomme('b');
      // La bouche s'ouvre au départ d'un sursaut, se referme à sa fin.
      const secousse = (this.emotes && this.emotes.toux && this.emotes.toux.secousse) || [];
      if (bb) {
        if (TOUX_SURSAUTS.indexOf(ch.t) >= 0) bb.allerImage('parle1', true);
        else if (TOUX_SURSAUTS.indexOf(ch.t - secousse.length + 1) >= 0) bb.allerImage(1, false);
      }
      if (ch.t >= TOUX_FIN) { this.chute = null; this.jouerAnim(0); }
      return true;
    }
    if (ch.quoi === 'assomme' || ch.quoi === 'explose') {
      const fin = ch.quoi === 'assomme' ? AS_FIN : EX_FIN;
      if (ch.t >= fin) { this.chute = null; this.jouerAnim(0); return true; }
      const face = this.racine.face;
      const oa = face && face.enfantNomme('oa'), oaO = oa && oa.enfantNomme('o');
      const ob = face && face.enfantNomme('ob'), obO = ob && ob.enfantNomme('o');
      const yeux = (c) => { if (oaO) oaO.allerImage(c, false); if (obO) obO.allerImage(c, false); };
      const ouvert = this.racine.emoteEye + 1;
      if (ch.quoi === 'assomme') {
        if (ch.t === AS_OUVRE) yeux(ouvert);
      } else {
        // La boule de feu passe : les yeux se ferment, la bouche tombe.
        if (ch.t === EX_MECHE) {
          yeux('ferme');
          const b = face && face.enfantNomme('b'), bb = b && b.enfantNomme('b');
          if (bb) bb.allerImage(HUMEURS[2][1] + 1, false);
        }
        if (ch.t === EX_OUVRE) yeux(ouvert);
      }
      return true;
    }
    if (ch.quoi === 'sixsept') {
      if (ch.t >= SS_FIN) { this.chute = null; this.jouerAnim(0); return true; }
      if (ch.t % SS_BATTEMENT === 0) {
        const face = this.racine.face;
        const oa = face && face.enfantNomme('oa'), oaO = oa && oa.enfantNomme('o');
        const ob = face && face.enfantNomme('ob'), obO = ob && ob.enfantNomme('o');
        const ouvert = this.racine.emoteEye + 1;
        const k = Math.floor(ch.t / SS_BATTEMENT);
        const fini = k >= SS_BATTEMENTS;             // les deux se rouvrent pour finir
        if (oaO) oaO.allerImage(!fini && k % 2 === 0 ? 'ferme' : ouvert, false);
        if (obO) obO.allerImage(!fini && k % 2 === 1 ? 'ferme' : ouvert, false);
      }
      return true;
    }
    if (ch.quoi === 'clin') {
      // L'œil clos se rouvre à l'humeur du moment ; le sourire tient encore.
      if (ch.t === CLIN_OUVRE) {
        const face = this.racine.face;
        const oa = face && face.enfantNomme('oa'), oaO = oa && oa.enfantNomme('o');
        if (oaO) oaO.allerImage(this.racine.emoteEye + 1, false);
      }
      if (ch.t >= CLIN_FIN) { this.chute = null; this.jouerAnim(0); }
      return true;
    }
    return false;
  };

  /*
   * L'ÉCART DE LA TÊTE pendant une quinte, ou rien.
   *
   * Les sursauts partent aux battements de `TOUX_SURSAUTS` et durent le temps
   * de la courbe relevée ; entre eux, la tête est à sa place.
   */
  /** EXPLOSE : la suie sur le visage — une transformation de couleur, ou rien. */
  Moteur.prototype.suie = function () {
    const ch = this.chute;
    if (!ch || ch.quoi !== 'explose' || ch.t < EX_MECHE + 3) return null;
    const k = ch.t < EX_OUVRE ? 1 : Math.max(0, 1 - (ch.t - EX_OUVRE) / (EX_PROPRE - EX_OUVRE));
    const m = 256 * (1 - 0.78 * k);
    return { mr: m, mv: m, mb: m, ma: 256, ar: 18 * k, av: 14 * k, ab: 12 * k, aa: 0 };
  };

  /** « 67 » : où en est la balance, de −1 (le 6 en haut) à +1 (le 7 en haut) ; null hors de l'émote. */
  Moteur.prototype.balanceSixSept = function () {
    const ch = this.chute;
    if (!ch || ch.quoi !== 'sixsept') return null;
    const t = Math.min(ch.t, SS_BATTEMENT * SS_BATTEMENTS);
    return -Math.cos(Math.PI * t / SS_BATTEMENT) * (ch.t >= SS_BATTEMENT * SS_BATTEMENTS ? 0 : 1);
  };

  Moteur.prototype.secousseToux = function () {
    const ch = this.chute;
    if (ch && ch.quoi === 'sixsept') {
      // La tête penche du côté de l'œil clos : trois degrés, autour de son centre.
      const b = this.balanceSixSept(), a = b * SS_PENCHE, cx = SS_CENTRE.x, cy = SS_CENTRE.y;
      const cos = Math.cos(a), sin = Math.sin(a);
      return { a: cos, b: sin, c: -sin, d: cos, e: cx - cos * cx + sin * cy, f: cy - sin * cx - cos * cy };
    }
    if (ch && (ch.quoi === 'assomme' || ch.quoi === 'explose')) {
      const t = ch.t, cx = SS_CENTRE.x, cy = SS_CENTRE.y;
      let a = 0, dx = 0, dy = 0;
      if (ch.quoi === 'assomme') {
        // Le coup l'enfonce d'un cran, puis elle dodeline — de moins en moins.
        if (t < AS_COUP) dy = 7 * Math.sin(Math.PI * t / AS_COUP);
        const reste = Math.max(0, 1 - t / AS_OUVRE);
        a = 0.09 * Math.sin(t * AS_ORBITE.vitesse) * reste;
      } else if (t < EX_MECHE) {
        // Elle tremble sous la bombe, de plus en plus fort.
        dx = Math.sin(t * 2.1) * 1.4 * t / EX_MECHE;
      } else if (t < EX_MECHE + 12) {
        // Le souffle : un sursaut en arrière, vite amorti.
        const k = 1 - (t - EX_MECHE) / 12;
        dy = 6 * k; a = -0.1 * k * Math.cos((t - EX_MECHE) * 1.2);
      }
      const cos = Math.cos(a), sin = Math.sin(a);
      return { a: cos, b: sin, c: -sin, d: cos, e: cx - cos * cx + sin * cy + dx, f: cy - sin * cx - cos * cy + dy };
    }
    if (!ch || ch.quoi !== 'toux') return null;
    const pas = (this.emotes && this.emotes.toux && this.emotes.toux.secousse) || null;
    if (!pas || !pas.length) return null;
    for (let i = 0; i < TOUX_SURSAUTS.length; i++) {
      const k = ch.t - TOUX_SURSAUTS[i];
      if (k >= 0 && k < pas.length) return pas[k];
    }
    return null;
  };

  /** VRAI tant que l'arbre a une pellicule en marche (cf. Clip.peutBouger). */
  Moteur.prototype.enMouvement = function () {
    if (this.chute || this.colombe) return true;
    return this.racine.face ? this.racine.face.peutBouger() : false;
  };

  // ── Dessin ───────────────────────────────────────────────────────────────
  Moteur.prototype.chemin = function (cle, d) {
    let p = this.chemins.get(cle);
    if (!p) { p = new global.Path2D(d); this.chemins.set(cle, p); }
    return p;
  };

  // Une forme, ordinaire ou INTERPOLÉE. Un morph n'existe qu'à un taux donné —
  // le champ `ratio` du placement, de 0 à 65535 — d'où le calcul à la demande,
  // mis en cache par taux (le fard de « rougir » n'en prend qu'une poignée).
  Moteur.prototype.formeDe = function (ch, ratio) {
    const f = this.defs.formes.get(ch);
    if (f) return { f, cle: String(ch) };
    const m = this.defs.morphs && this.defs.morphs.get(ch);
    if (!m) return null;
    const t = Math.max(0, Math.min(1, (ratio || 0) / 65535));
    const cle = ch + '@' + Math.round(t * 1000);
    let r = this.morphsCalcules.get(cle);
    if (!r) {
      const swf = (typeof module === 'object' && module.exports)
        ? require('./bouille-swf.js') : global.FPBouilleSwf;
      r = swf.interpolerMorph(m, t);
      this.morphsCalcules.set(cle, r);
    }
    return { f: r, cle };
  };

  // L'ÉCHELLE réellement appliquée par le contexte, en pixels par unité de
  // dessin : la racine du déterminant de la transformation courante. C'est elle
  // qui dit la largeur d'un pixel dans le repère où l'on trace.
  function echelleDe(ctx) {
    if (!ctx.getTransform) return 1;
    const T = ctx.getTransform();
    const det = Math.abs(T.a * T.d - T.b * T.c);
    return det > 0 ? Math.sqrt(det) : 1;
  }

  // ── LA COUTURE ────────────────────────────────────────────────────────────
  //
  // Deux aplats voisins d'une même forme partagent leur bord au twip près. Le
  // canevas les peint pourtant l'un APRÈS l'autre : chacun couvre son pixel de
  // bord à moitié et se mélange au FOND, pas à son voisin. Il reste entre les
  // deux un liséré du fond — un cheveu clair qui court le long de chaque
  // contour. Flash ne l'a pas : son rastériseur calcule la couverture de tous
  // les remplissages d'une forme en une passe.
  //
  // Le remède de secours : après le remplissage, repasser le MÊME tracé au
  // trait, de la même couleur, sur une largeur d'un pixel. Les deux aplats se
  // chevauchent alors d'un demi-pixel au lieu de se toucher, et le fond ne passe
  // plus — à 1 pixel par unité, cela ôte 78 % des coutures.
  //
  // Mais il ÉPAISSIT la silhouette d'un demi-pixel, et c'est cher payé : mesuré
  // contre un Flash rendu quatre fois plus grand puis réduit, l'erreur moyenne
  // passe de 0,86 à 1,65 sur 255. Le vrai remède est ailleurs — dans le
  // suréchantillonnage (cf. Bouille.rendre), qui descend les coutures à 0,55 %
  // des pixels, SOUS les 0,63 % que Flash lui-même affiche à la même aune, et
  // sans toucher à la géométrie.
  //
  // Le liséré ne sert donc plus que de filet : on ne l'arme que lorsque le
  // suréchantillonnage n'a pas pu se faire (facteur 1).
  const LISERE = 1.0;                    // largeur du raccord, en pixels écran

  Moteur.prototype.dessinerForme = function (ctx, id, M, cx, alpha, ratio) {
    const t = this.formeDe(id, ratio);
    if (!t) return;
    const f = t.f, id2 = t.cle;
    // LE FARD PASSE AU KAKI pendant « beurk ». Un morph sur une bouille, c'est
    // le fard des joues et rien d'autre — les dix familles du parc n'en ont
    // jamais que deux, les deux joues, en rouge pur. On teinte donc là, au
    // dernier moment, sans toucher ni à la pellicule ni au placement.
    if (this.fardKaki && this.defs.morphs && this.defs.morphs.has(id)) {
      cx = composerCx(cx, CX_FARD_KAKI);
    }
    ctx.save();
    ctx.transform(M.a, M.b, M.c, M.d, M.e, M.f);
    const raccord = this.antiCouture === false ? 0 : LISERE / echelleDe(ctx);
    for (let i = 0; i < f.couches.length; i++) {
      const c = f.couches[i];
      const p = this.chemin(id2 + ':' + i, c.d);
      const o = opacite(c.alpha, cx) * alpha;
      if (o <= 0) continue;
      ctx.globalAlpha = o;
      const rgb = (this.pilosite && c.rgb) ? repoiler(c.rgb, this.pilosite) : c.rgb;
      if (c.trait) {
        ctx.strokeStyle = teindre(rgb, cx);
        ctx.lineWidth = c.largeur;
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.stroke(p);
      } else if (c.degrade) {
        ctx.fillStyle = this.degrade(ctx, c.degrade, cx);
        ctx.save();
        const G = c.degrade.M;
        ctx.transform(G.a / 20, G.b / 20, G.c / 20, G.d / 20, G.e / 20, G.f / 20);
        const pg = p2dDegrade(this, id2, i, c, G);
        ctx.fill(pg, 'evenodd');
        if (raccord) {
          // Le tracé du dégradé vit dans le repère du dégradé : le liséré s'y
          // mesure à l'échelle de CE repère.
          ctx.strokeStyle = ctx.fillStyle;
          ctx.lineWidth = LISERE / echelleDe(ctx);
          ctx.lineJoin = 'round'; ctx.lineCap = 'round';
          ctx.stroke(pg);
        }
        ctx.restore();
      } else {
        ctx.fillStyle = teindre(rgb, cx);
        ctx.fill(p, 'evenodd');
        if (raccord) {
          ctx.strokeStyle = ctx.fillStyle;
          ctx.lineWidth = raccord;
          ctx.lineJoin = 'round'; ctx.lineCap = 'round';
          ctx.stroke(p);
        }
      }
    }
    ctx.restore();
  };

  // Un dégradé se peint dans SON repère : le carré de 32768 twips centré sur
  // l'origine, envoyé par la matrice du style. On y entre, donc le tracé doit
  // faire le chemin inverse — d'où ce tracé pré-transformé, mis en cache.
  function p2dDegrade(moteur, id, i, c, G) {
    const cle = 'g' + id + ':' + i;
    let p = moteur.chemins.get(cle);
    if (!p) {
      const det = (G.a * G.d - G.b * G.c) / 400;
      const m = det ? new global.DOMMatrix([G.a / 20, G.b / 20, G.c / 20, G.d / 20, G.e / 20, G.f / 20]).inverse()
        : new global.DOMMatrix();
      p = new global.Path2D();
      p.addPath(new global.Path2D(c.d), m);
      moteur.chemins.set(cle, p);
    }
    return p;
  }

  Moteur.prototype.degrade = function (ctx, g, cx) {
    const arrets = g.arrets;
    const grad = g.radial
      ? ctx.createRadialGradient(g.focale * 16384, 0, 0, 0, 0, 16384)
      : ctx.createLinearGradient(-16384, 0, 16384, 0);
    for (const a of arrets) {
      const col = teindre(a.rgb, cx);
      const o = opacite(a.alpha, cx);
      grad.addColorStop(Math.max(0, Math.min(1, a.ratio / 255)),
        o < 1 ? col.replace('rgb(', 'rgba(').replace(')', ',' + Math.round(o * 1000) / 1000 + ')') : col);
    }
    return grad;
  };

  /*
   * LA TONTE — ce que l'accessoire « Chauve » retire.
   *
   * La coiffure n'est pas un calque à part : c'est l'image `hairId + 1` des
   * rouleaux `ca` (devant) et `cb` (derrière), et SOUS leur clip `c` vivent
   * ensemble les cheveux (le sous-clip `col`, teint de la seconde couleur ;
   * `col3`, teint de la peau ; des formes en couleur fixe — reflets, ombres,
   * les coiffes de laine des coupes 1 à 3) et les rouleaux d'accessoire
   * (`acc`, `acc2`…). Relevé sur les 67 coupes de la famille 0 : le crâne,
   * lui, est dessiné par le visage. Tondre, c'est donc ne garder sous ces deux
   * `c` que les rouleaux d'accessoire.
   *
   * On le décide AU DESSIN plutôt qu'en marquant les clips dans `definir` :
   * une émote remonte la tête, et des clips neufs, non marqués, auraient
   * rendu ses cheveux au chauve le temps d'un rire.
   */
  function sousCoiffure(clip) {
    const p = clip && clip.nom === 'c' ? clip.parent : null;
    return !!(p && (p.nom === 'ca' || p.nom === 'cb') && p.parent && p.parent.nom === 'face');
  }
  const RE_ROULEAU_ACC = /^acc\d*$/;

  // Dessine un clip : ses enfants par profondeur croissante, avec les masques.
  Moteur.prototype.dessinerClip = function (ctx, clip, M, cx, alpha) {
    if (!clip.visible) return;
    // Le marqueur d'atelier ne se dessine pas (cf. definir) : il couvrirait
    // toute la bouille d'un aplat.
    if (clip.marqueur) return;
    // Un chauve : sous la coiffure, seuls les rouleaux d'accessoire restent.
    const tondre = this.chauve && sousCoiffure(clip);
    const garder = (e) => !tondre || RE_ROULEAU_ACC.test(e.nom || '');
    const mc = clip.teinte ? cxTeinte(clip.teinte) : clip.cxPlacement;
    const cxi = composerCx(cx, mc || null);
    const ai = alpha * (clip.alpha / 100);
    if (ai <= 0) return;
    const Mi = composerM(M, clip.matrice());
    const profs = Array.from(clip.enfants.keys()).sort((a, b) => a - b);
    let i = 0;
    while (i < profs.length) {
      const e = clip.enfants.get(profs[i]);
      if (e.masque) {
        // Le masque découpe les profondeurs qui vont de la sienne à sa
        // profondeur de découpe — et ne se dessine pas lui-même.
        const chemin = new global.Path2D();
        this.accumuler(chemin, e, Mi);
        ctx.save();
        ctx.clip(chemin, 'evenodd');
        i++;
        while (i < profs.length && profs[i] <= e.masque) {
          const sous = clip.enfants.get(profs[i]);
          if (garder(sous)) this.dessinerEnfant(ctx, sous, Mi, cxi, ai);
          i++;
        }
        ctx.restore();
        continue;
      }
      if (garder(e)) this.dessinerEnfant(ctx, e, Mi, cxi, ai);
      i++;
    }
  };

  Moteur.prototype.dessinerEnfant = function (ctx, e, M, cx, alpha) {
    /*
     * LA SUBSTITUTION D'UN DESSIN (le gum d'hiko, cf. `remplacementsDuGum`).
     *
     * La pellicule d'accueil pose ce qu'elle a toujours posé ; on dessine
     * autre chose à la place, au même endroit, avec la même opacité — c'est la
     * pellicule qui fait descendre l'alpha de la tache, et l'échange doit se
     * laisser porter par elle.
     *
     * Un clip substitué garde l'ÉTAT de celui qu'il remplace (son alpha, son
     * échelle, sa rotation) : on lui prête donc la matrice et la teinte du
     * clip d'accueil plutôt que de monter une instance de plus.
     */
    const rem = this.remplacements;
    if (rem && rem.has(e.ch)) {
      const cible = rem.get(e.ch);
      const c = e.objet;                       // l'état posé par la pellicule
      const sp = this.defs.sprites.get(cible);
      if (sp) {
        const clip = this.clipGreffe(cible, sp);
        /*
         * UN CLIP QUI JOUE — la note du sifflote (quarante-huit images chez
         * l'une comme chez l'autre) — se substitue IMAGE POUR IMAGE : on suit
         * la tête de lecture du clip d'accueil, sinon le greffé resterait sur
         * son image 1, qui est vide, et l'on ne verrait rien.
         */
        if (c && sp.n > 1 && c.frame && clip.frame !== Math.min(c.frame, sp.n)) clip.allerImage(Math.min(c.frame, sp.n), false);
        clip.M = c ? c.M : (e.M || IDENTITE);
        clip.alpha = c ? c.alpha : 100;
        clip.echX = c ? c.echX : 1; clip.echY = c ? c.echY : 1;
        clip.dx = c ? c.dx : 0; clip.dy = c ? c.dy : 0; clip.drot = c ? c.drot : 0;
        this.dessinerClip(ctx, clip, M, cx, alpha);
        return;
      }
      if (this.defs.formes.has(cible)) {
        const Mi = c ? composerM(M, c.matrice()) : composerM(M, e.M || IDENTITE);
        this.dessinerForme(ctx, cible, Mi, composerCx(cx, e.cx || null),
          alpha * (c ? c.alpha / 100 : 1), e.ratio);
        return;
      }
    }
    if (e.objet) this.dessinerClip(ctx, e.objet, M, cx, alpha);
    else this.dessinerForme(ctx, e.ch, composerM(M, e.M), composerCx(cx, e.cx || null), alpha, e.ratio);
  };

  // Un clip greffé, monté une fois pour toutes : il n'a qu'une image et ne
  // bouge pas, mais sa liste d'affichage ne se remplit qu'au passage de
  // l'image 1 (cf. le chocapic du jutsu).
  Moteur.prototype.clipGreffe = function (ch, def) {
    if (!this._greffes) this._greffes = new Map();
    let c = this._greffes.get(ch);
    if (!c) {
      c = new Clip(this, def, null);
      c.allerImage(1, true);
      this._greffes.set(ch, c);
    }
    return c;
  };

  // Accumule le TRACÉ d'un masque (toutes ses formes, matrices comprises) dans
  // le repère du canevas, pour en faire une découpe.
  Moteur.prototype.accumuler = function (chemin, e, M, prof) {
    prof = prof || 0;
    if (prof > 8) return;
    if (e.objet) {
      const Mi = composerM(composerM(M, e.M ? IDENTITE : IDENTITE), e.objet.matrice());
      for (const s of e.objet.enfants.values()) this.accumuler(chemin, s, Mi, prof + 1);
      return;
    }
    const t = this.formeDe(e.ch, e.ratio);
    if (!t) return;
    const A = composerM(M, e.M);
    const m = new global.DOMMatrix([A.a, A.b, A.c, A.d, A.e, A.f]);
    for (let i = 0; i < t.f.couches.length; i++) {
      if (t.f.couches[i].trait) continue;
      chemin.addPath(this.chemin(t.cle + ':' + i, t.f.couches[i].d), m);
    }
  };

  Moteur.prototype.dessiner = function (ctx, M) {
    const face = this.racine.face;
    if (!face) return;
    const ch = this.chute;
    /*
     * LE JUTSU EFFACE LA TÊTE. D'époque, l'image 132 pose l'alpha zéro sur
     * les huit profondeurs du visage : c'est tout le gag, on disparaît. Ici
     * on ne dessine simplement pas le visage — ni l'accessoire maison, qui
     * s'en irait avec lui. Restent le chocapic, puis la fumée par-dessus :
     * l'ordre des profondeurs d'hiko, 19 sous 23.
     */
    if (ch && ch.quoi === 'jutsu' && this.emotes && this.emotes.jutsu) {
      /*
       * LE REPÈRE EST CELUI DU VISAGE, pas celui de la scène. Chez hiko la
       * fumée et le chocapic sont posés DANS le visage, aux profondeurs 23
       * et 19 : leurs matrices se lisent donc dans le repère du visage, et
       * c'est là qu'il faut les remettre — sinon le dessin part se ranger
       * dans un coin, à la taille près.
       */
      const base = composerM(M || IDENTITE, face.matrice());
      const j = this.emotes.jutsu;
      if (ch.chocapic) this.dessinerClip(ctx, ch.chocapic, composerM(base, j.chocapic.M), null, 1);
      if (ch.fumee && ch.t < JUTSU_FUMEE) {
        // « smoke._alpha -= 5 » à chaque battement (image 133 d'hiko).
        const a = Math.max(0, 1 - ch.t * 0.05);
        if (a > 0) this.dessinerClip(ctx, ch.fumee, composerM(base, j.fumee.M), null, a);
      }
      return;
    }
    // LA TOUX secoue la tête ENTIÈRE : l'écart relevé se compose au repère du
    // visage, et tout ce qu'il porte suit — cheveux et accessoires compris.
    const repos = M || IDENTITE;            // le repère AVANT la secousse
    const secousse = this.secousseToux();
    if (secousse) M = composerM(repos, secousse);
    const ac = this.accessoireCustom;
    // Un accessoire « maison » a deux couches, comme celui d'époque : l'ARRIÈRE
    // (p.avant === false) passe DERRIÈRE les cheveux de devant, l'AVANT par-
    // dessus tout. Sans couche arrière, on garde le chemin simple.
    const arriere = ac ? ac.filter((p) => p.avant === false) : null;
    if (arriere && arriere.length) {
      this.dessinerFaceAvecArriere(ctx, face, M || IDENTITE, arriere);
    } else {
      this.dessinerClip(ctx, face, M || IDENTITE, this.suie(), 1);
    }
    if (ac) {
      const avant = ac.filter((p) => p.avant !== false);
      if (avant.length) this.dessinerAccessoireCustom(ctx, avant);
    }
    // La colombe du gum d'Egerie, attachée par script chez elle : au-dessus
    // du visage entier, dans son repère.
    const gumE = this.colombe && this.paquetEgerie('gum');
    if (gumE && gumE.colombe && this.defs.sprites.has(gumE.colombe.ch)) {
      const clip = this.clipGreffe(gumE.colombe.ch, this.defs.sprites.get(gumE.colombe.ch));
      const base = composerM(M || IDENTITE, face.matrice());
      const pose = { a: 1, b: 0, c: 0, d: 1, e: this.colombe.x, f: this.colombe.y };
      this.dessinerClip(ctx, clip, composerM(base, pose), null, 1);
    }
    /*
     * ET LE NUAGE DE LA TOUX PAR-DESSUS TOUT — la profondeur 45 de la
     * famille 15, au-dessus de la tête et de ce qu'elle porte. Il ne suit pas
     * la secousse : chez elle il est posé dans le visage, mais il sort de la
     * bouche, pas du crâne ; on le laisse donc immobile pendant que la tête
     * sursaute sous lui.
     */
    // ASSOMMÉ et EXPLOSE : les effets recyclés, dans le repère de la scène.
    if (ch && (ch.quoi === 'assomme' || ch.quoi === 'explose')) {
      const R = repos, t = ch.t;
      ctx.save();
      ctx.transform(R.a, R.b, R.c, R.d, R.e, R.f);
      // Une image centrée sur (x, y), à l'échelle k (sa taille d'origine est celle du jeu).
      const centre = (im, x, y, k, alpha) => {
        if (!im) return;
        const w = im.naturalWidth * k, h = im.naturalHeight * k;
        ctx.globalAlpha = alpha == null ? 1 : alpha;
        ctx.drawImage(im, x - w / 2, y - h / 2, w, h);
        ctx.globalAlpha = 1;
      };
      if (ch.quoi === 'assomme') {
        const O = AS_ORBITE, im = imageEffet(AS_ETOILE);
        const alpha = Math.min(1, Math.max(0, (t - 3) / 6), Math.max(0, (AS_FIN - 4 - t) / 14));
        // Les trois étoiles, celles du fond d'abord (plus petites, plus pâles).
        const etoiles = [0, 1, 2].map((i) => t * O.vitesse + i * 2 * Math.PI / 3)
          .sort((a, b) => Math.sin(a) - Math.sin(b));
        // (un liseré doré : l'étoile blanche de MiniPixiz se perdait sur des cheveux clairs)
        ctx.shadowColor = '#d89000'; ctx.shadowBlur = 5;
        for (const a of etoiles) {
          const devant = (Math.sin(a) + 1) / 2;
          centre(im, O.x + Math.cos(a) * O.rx, O.y + Math.sin(a) * O.ry,
            O.taille / 21 * (0.7 + 0.3 * devant), alpha * (0.65 + 0.35 * devant));
        }
      } else {
        const P = EX_POSE;
        if (t < EX_MECHE) {
          // La bombe, sa base posée sur le crâne, qui tremble avec lui.
          const im = imageEffet(EX_BOMBE(1));
          if (im) {
            const k = P.echelle, dx = Math.sin(t * 2.1) * 1.4 * t / EX_MECHE;
            ctx.drawImage(im, P.x + dx + P.ancre.x * k, P.y + P.ancre.y * k + 12 * k, im.naturalWidth * k, im.naturalHeight * k);
          }
        } else if (t < EX_MECHE + EX_FEU) {
          centre(imageEffet(EX_BOMBE(2 + (t - EX_MECHE))), P.feu.x, P.feu.y, P.feu.echelle);
        }
        // Deux nuages qui montent du crâne, l'un après l'autre.
        [[EX_MECHE + 10, 40, 1.9], [EX_MECHE + 22, 62, 1.5]].forEach(([depart, x, k]) => {
          const n = Math.floor((t - depart) / 4);
          if (n < 0 || n >= EX_NUAGE.length) return;
          centre(imageEffet(EX_NUAGE[n]), x, 16 - (t - depart) * 0.35, k, 0.9);
        });
      }
      ctx.restore();
    }
    // « 67 » : les deux chiffres de Frutisnake, de part et d'autre, qui se pèsent.
    const bal = this.balanceSixSept();
    if (bal !== null) {
      const i6 = imageChiffre(6), i7 = imageChiffre(7);
      const P = SS_POSE, R = repos;
      ctx.save();
      ctx.transform(R.a, R.b, R.c, R.d, R.e, R.f);
      const poser = (im, x, dy) => {
        if (!im) return;
        const h = P.taille, w = h * im.naturalWidth / im.naturalHeight;
        ctx.drawImage(im, x, P.y + dy, w, h);
      };
      poser(i6, P.x6, bal * P.amp);
      poser(i7, P.x7, -bal * P.amp);
      ctx.restore();
    }
    if (ch && ch.quoi === 'toux' && ch.nuage && ch.t < TOUX_NUAGE
      && this.emotes && this.emotes.toux && this.emotes.toux.nuage) {
      const nu = this.emotes.toux.nuage;
      // Trois quarts d'opacité à la pose, puis « _alpha -= 5 » par battement.
      const a = (nu.alpha === undefined ? 1 : nu.alpha) * Math.max(0, 1 - ch.t * 0.05);
      if (a > 0) {
        const base = composerM(repos, face.matrice());
        this.dessinerClip(ctx, ch.nuage, composerM(base, nu.M), null, a);
      }
    }
  };

  // L'accessoire ARRIÈRE se glisse là où le SWF met `cb.c` : derrière les cheveux
  // de devant (`ca`), mais devant le visage. On dessine tout SAUF ca, on pose
  // l'arrière, puis ca par-dessus. (Un bandeau sous la frange se range là.)
  Moteur.prototype.dessinerFaceAvecArriere = function (ctx, face, M, arriere) {
    let eCa = null;
    for (const e of face.enfants.values()) if (e.nom === 'ca') eCa = e;
    const ca = eCa && eCa.objet;
    let vis;
    if (ca) { vis = ca.visible; ca.visible = false; }
    this.dessinerClip(ctx, face, M, null, 1);              // tout sauf ca
    if (ca) ca.visible = vis;
    this.dessinerAccessoireCustom(ctx, arriere);           // l'accessoire arrière
    if (ca) {                                              // puis ca (cheveux devant)
      const mc = face.teinte ? cxTeinte(face.teinte) : face.cxPlacement;
      const cxi = composerCx(null, mc || null);
      const ai = face.alpha / 100;
      const Mi = composerM(M, face.matrice());
      this.dessinerEnfant(ctx, eCa, Mi, cxi, ai);
    }
  };

  // ── Accessoire custom : peindre les aplats SVG d'un graphiste ──────────────
  // Les tracés arrivent DÉJÀ dans le repère de la scène (le viewBox de l'export
  // = defs.scene) : on les remplit tels quels. On ne cache pas les Path2D sur la
  // FAMILLE (defs._chemins est partagé entre toutes les bouilles) — chaque tracé
  // garde le sien sur lui.
  Moteur.prototype.dessinerAccessoireCustom = function (ctx, paths) {
    paths = paths || this.accessoireCustom;
    if (!paths || !paths.length) return;
    const self = this;
    const couleurs = this.accessoireCouleurs;
    const chemin = (p) => {
      if (!p._p2d) { try { p._p2d = new global.Path2D(p.d); } catch (e) { p._p2d = null; } }
      return p._p2d;
    };
    /*
     * LE TRACÉ D'UN DÉGRADÉ, dans le repère du dégradé.
     *
     * Un dégradé se peint dans SON carré — 32768 twips centrés sur l'origine,
     * envoyé par la matrice du style. On y entre, et le tracé doit donc faire
     * le chemin inverse. C'est le même détour que `dessinerForme` pour les
     * dégradés du SWF ; ici la matrice vient de l'import SVG (`degradeDe`),
     * qui la donne déjà en vingtièmes pour que les deux chemins se ressemblent.
     */
    const cheminDegrade = (p, G) => {
      if (!p._p2dDeg) {
        const det = (G.a * G.d - G.b * G.c) / 400;
        const m = det
          ? new global.DOMMatrix([G.a / 20, G.b / 20, G.c / 20, G.d / 20, G.e / 20, G.f / 20]).inverse()
          : new global.DOMMatrix();
        const q = new global.Path2D();
        q.addPath(chemin(p), m);
        p._p2dDeg = q;
      }
      return p._p2dDeg;
    };
    function peindre(p) {
      if (!chemin(p)) return;
      ctx.save();
      // Un tracé importé garde SON repère (celui de ses groupes Illustrator) :
      // on applique sa matrice `m` par-dessus le repère scène→canevas. L'export,
      // lui, émet déjà en repère scène (pas de m) — les deux passent par ici.
      if (p.m) ctx.transform(p.m[0], p.m[1], p.m[2], p.m[3], p.m[4], p.m[5]);
      // Mode de fusion : une ombre en « multiply » assombrit ce qu'il y a
      // dessous, une lumière en « screen » l'éclaircit — quel que soit le
      // coloris. (save/restore remet source-over ensuite.)
      if (p.blend) ctx.globalCompositeOperation = p.blend;
      ctx.globalAlpha = (p.alpha == null ? 1 : p.alpha);
      // Un tracé « à niveau » (slot 1/2/3) prend la couleur du niveau si elle est
      // fournie ; sinon il garde la sienne.
      const niveau = (p.slot && couleurs && couleurs[p.slot - 1]) ? couleurs[p.slot - 1] : null;
      const teinte = niveau || p.fill;
      if (p.trait) {
        ctx.strokeStyle = teinte; ctx.lineWidth = p.largeur || 1;
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.stroke(p._p2d);
      } else if (p.degrade && !niveau) {
        /*
         * UN DÉGRADÉ SE PEINT COMME UN DÉGRADÉ.
         *
         * `charger()` traduit un `fill="url(#…)"` en structure de dégradé
         * (arrêts, matrice, focale) ET pose un aplat de repli — `rgb(136,136,136)`
         * — pour les rendus qui ne savent pas le peindre. Ce peintre-ci lisait
         * le repli et jetait la structure : toute lumière dessinée en dégradé
         * (une brillance blanche qui s'éteint, la façon la plus ordinaire d'en
         * poser une) sortait en GRIS MOYEN OPAQUE. Une lumière peinte en gris
         * sombre sur une couleur claire, ce n'est plus une lumière : c'est une
         * ombre. Le défaut se voyait sur les accessoires de l'inventaire, et
         * seulement là — les variantes injectées, elles, passent par
         * `dessinerForme`, qui peint les dégradés depuis toujours
         * (`construirePoses` leur transmet `degrade`).
         *
         * Un tracé À NIVEAU garde le comportement documenté de l'atelier : la
         * couleur du niveau remplace la sienne, dégradé compris.
         */
        ctx.save();
        const G = p.degrade.M;
        ctx.transform(G.a / 20, G.b / 20, G.c / 20, G.d / 20, G.e / 20, G.f / 20);
        ctx.fillStyle = self.degrade(ctx, p.degrade, null);
        ctx.fill(cheminDegrade(p, G), 'evenodd');
        ctx.restore();
      } else {
        ctx.fillStyle = teinte;
        ctx.fill(p._p2d, 'evenodd');
      }
      ctx.restore();
    }
    let i = 0;
    while (i < paths.length) {
      const p = paths[i];
      /*
       * UN MASQUE D'ÉCRÊTAGE, comme Illustrator en pose. Son tracé ne se peint
       * pas : il DÉCOUPE ce qui le suit et porte son numéro. Sans ce détour, le
       * masque partait comme un aplat noir de plus et ce qu'il rognait débordait.
       */
      if (p.estDecoupe && p.decoupe) {
        const id = p.decoupe, coupe = new global.Path2D();
        let k = i;
        while (k < paths.length && paths[k].estDecoupe && paths[k].decoupe === id) {
          const q = paths[k], c = chemin(q);
          if (c) {
            coupe.addPath(c, q.m ? new global.DOMMatrix([q.m[0], q.m[1], q.m[2], q.m[3], q.m[4], q.m[5]])
              : new global.DOMMatrix());
          }
          k++;
        }
        ctx.save();
        ctx.clip(coupe, 'evenodd');
        while (k < paths.length && paths[k].decoupe === id && !paths[k].estDecoupe) peindre(paths[k++]);
        ctx.restore();
        i = k;
        continue;
      }
      peindre(p);
      i++;
    }
    ctx.globalAlpha = 1;
  };

  // ── EXPORT : l'accessoire APLATI en tracés SVG (repère de la scène) ─────────
  //
  // On refait la marche de dessinerClip — mêmes matrices, mêmes teintes, même
  // ordre de profondeur — mais au lieu de peindre, on émet pour chaque aplat
  // SOUS UN ROULEAU d'accessoire (face.ca.c à l'avant, face.cb.c à l'arrière)
  // un { d, fill, alpha }. Le résultat est l'accessoire exactement tel qu'il se
  // voit, dans le repère de la scène (donc du viewBox) : prêt pour Illustrator.
  //
  // Le rouleau `c` est l'enfant nommé « c » d'une coiffure (`ca`/`cb`). Tout ce
  // qui en descend est l'accessoire ; le reste (cheveux, visage, yeux) est
  // ignoré. Les dégradés sont aplatis à leur première couleur (v1) ; les masques
  // ne sont pas rejoués (un accessoire n'en porte pas d'ordinaire).
  Moteur.prototype.exporterAccessoire = function () {
    const self = this;
    const face = this.racine.face;
    const sortie = [];
    if (!face) return { scene: this.defs.scene, paths: sortie };
    const R = (v) => Math.round(v * 100) / 100;
    function transformer(d, m) {
      return d.replace(/([MLQ])([^MLQZ]*)/g, function (_, cmd, args) {
        const n = args.trim().split(/[\s,]+/).filter((s) => s.length).map(Number);
        const out = [];
        for (let i = 0; i < n.length; i += 2) {
          const x = n[i], y = n[i + 1];
          out.push(R(m.a * x + m.c * y + m.e), R(m.b * x + m.d * y + m.f));
        }
        return cmd + out.join(' ');
      });
    }
    function emettre(ch, M, cx, alpha, ratio, avant) {
      const t = self.formeDe(ch, ratio);
      if (!t) return;
      for (let i = 0; i < t.f.couches.length; i++) {
        const c = t.f.couches[i];
        const o = opacite(c.alpha, cx) * alpha;
        if (o <= 0) continue;
        const p = { avant: avant, alpha: Math.round(o * 1000) / 1000, d: transformer(c.d, M) };
        if (c.trait) { p.trait = true; p.largeur = c.largeur; p.fill = teindre(c.rgb, cx); }
        else if (c.degrade) {
          const a0 = c.degrade.arrets && c.degrade.arrets[0];
          p.fill = teindre((a0 && a0.rgb) || [136, 136, 136], cx);
        } else p.fill = teindre(c.rgb, cx);
        sortie.push(p);
      }
    }
    function marcher(clip, M, cx, alpha, ctxt) {
      if (!clip.visible) return;
      const mc = clip.teinte ? cxTeinte(clip.teinte) : clip.cxPlacement;
      const cxi = composerCx(cx, mc || null);
      const ai = alpha * (clip.alpha / 100);
      if (ai <= 0) return;
      const Mi = composerM(M, clip.matrice());
      const profs = Array.from(clip.enfants.keys()).sort((a, b) => a - b);
      for (let k = 0; k < profs.length; k++) {
        const e = clip.enfants.get(profs[k]);
        let sous = ctxt;
        if (ctxt === 'r' && e.nom === 'ca') sous = 'Cav';
        else if (ctxt === 'r' && e.nom === 'cb') sous = 'Car';
        else if (ctxt === 'Cav' && e.nom === 'c') sous = 'Rav';
        else if (ctxt === 'Car' && e.nom === 'c') sous = 'Rar';
        if (e.objet) marcher(e.objet, Mi, cxi, ai, sous);
        else if (sous === 'Rav' || sous === 'Rar') {
          emettre(e.ch, composerM(Mi, e.M), composerCx(cxi, e.cx || null), ai, e.ratio, sous === 'Rav');
        }
      }
    }
    marcher(face, IDENTITE, null, 1, 'r');
    return { scene: Object.assign({}, this.defs.scene), paths: sortie };
  };

  // ── L'objet public ───────────────────────────────────────────────────────
  //
  // Une bouille attachée à un canevas : elle se redimensionne toute seule à la
  // densité de l'écran, et n'anime que lorsqu'on le lui demande.
  function Bouille(canvas, defs, options) {
    options = options || {};
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.moteur = new Moteur(defs, options);
    this.moteur.creerVisage();
    /*
     * LA CADENCE : celle du PARC, pas celle du fichier.
     *
     * Les pellicules de bouille se déclarent à 40 images par seconde, mais
     * Flash ne jouait jamais un SWF chargé à sa propre cadence : c'est la
     * racine qui donne le tempo, et root.swf — le bureau, le chat, le forum —
     * tourne à 24 (frusion_client, à 30). Un gum de 120 images durait donc
     * cinq secondes ; lu à 40, il n'en durait que trois — « les animations
     * des émotes sont souvent trop rapides ». On lit donc à la cadence du
     * parc ; `options.cadence` reste là pour les bancs d'essai.
     */
    this.cadence = options.cadence || CADENCE_PARC;
    this.taille = options.taille || defs.scene.w || 100;
    this.fond = options.fond || null;
    /*
     * LA MARGE — de l'air autour de la scène.
     *
     * La scène d'une bouille fait 100 × 100, et `rendre` l'y cale exactement :
     * ce qui est dessiné DEHORS est perdu, quelle que soit la taille du canevas.
     * Or les coiffures les plus hautes de la famille 0 montent jusqu'à −7, et
     * quelques accessoires jusqu'à 109 en bas : dans l'aquarium d'un salon, on
     * voyait des mèches coupées net par le haut de l'écran.
     *
     * `marge` élargit la FENÊTRE — en fraction de la scène, de chaque côté —
     * sans rien changer au dessin. À 0,08 la vue va de −8 à 108 : tout ce que
     * la famille dessine au-dessus de la tête y rentre, et la bouille se pose
     * simplement un peu plus petite dans sa boîte.
     *
     * Zéro par défaut : partout ailleurs (fiche, éditeur, forum, relevés), le
     * cadrage reste au pixel celui d'avant.
     */
    this.marge = Math.max(0, Number(options.marge) || 0);
    /*
     * LES DEUX FINESSES.
     *
     * `super` est le facteur de suréchantillonnage demandé (cf. plus bas). Une
     * bouille IMMOBILE se dessine une seule fois : elle se paie le ×4 sans
     * compter. Une bouille qui TOURNE se redessine quarante fois par seconde,
     * et le ×4 y coûte quatre fois plus de pixels pour une différence que l'œil
     * ne voit pas en mouvement — on la met à ×2.
     *
     * On ne choisit donc pas à la construction mais à chaque changement d'état,
     * dans `ajuster()`, selon ce que l'arbre a réellement à jouer. Un `super`
     * explicite (les relevés) fige les deux valeurs : un relevé doit rendre ce
     * qu'on lui demande.
     */
    this.superRepos = options.super === undefined ? 4 : Math.max(1, options.super | 0);
    this.superAnime = options.super === undefined ? 2 : this.superRepos;
    this.superDemande = this.superRepos;
    this.couturesForcees = options.antiCouture;      // undefined = automatique
    /*
     * `anime` — ce que la bouille a le DROIT de faire, pas ce qu'elle fait :
     *
     *   false  la boucle est interdite. Les planches de relevés
     *          (bouille-js.html) avancent le moteur à la main, image par image ;
     *   true   la bouille est destinée à jouer des animations (la réaction qui
     *          passe sur le chat) : on lui laisse la finesse de mouvement même
     *          entre deux réactions, pour ne pas refaire ses tampons à chaque
     *          fois ;
     *   absent AUTOMATIQUE — et c'est le cas courant. `ajuster()` demande à
     *          l'arbre s'il a quelque chose à jouer : un accessoire animé, une
     *          humeur en cours, une animation. Sinon, image fixe.
     *
     * C'était `anime !== false` : toute vignette posée restait figée, et les
     * accessoires animés d'époque (famille 0 : 3, 6, 10) ne tournaient nulle
     * part — ni sur la fiche, ni dans l'éditeur, ni dans un salon.
     */
    this.anime = options.anime === undefined ? null : !!options.anime;
    this.enMarche = false;
    this.calme = 0;
    this.attache = false;
    this._boucle = null;
    this.moteur.surFinAnim = options.surFinAnim || null;
    if (options.etat) this.moteur.definir(options.etat);
    if (options.humeur) this.moteur.humeur(options.humeur);
    this.redimensionner();
    this.ajuster();
    this.rendre();
  }

  /*
   * Faut-il faire tourner cette bouille, et à quelle finesse ?
   *
   * Appelée après tout ce qui peut remettre une pellicule en marche — la
   * construction, apply(), une humeur, une animation — et par la boucle
   * elle-même quand plus rien ne bouge, pour qu'elle s'éteigne d'elle-même et
   * rende à la bouille sa finesse de repos.
   *
   * Rend VRAI quand les tampons ont changé de taille : l'appelant doit alors
   * redessiner.
   */
  Bouille.prototype.ajuster = function () {
    const vivante = this.anime === false ? false : this.moteur.enMouvement();
    const sup = (vivante || this.anime === true) ? this.superAnime : this.superRepos;
    let refaire = false;
    if (sup !== this.superDemande) { this.superDemande = sup; this.redimensionner(); refaire = true; }
    if (vivante) this.demarrer(); else this.arreter();
    return refaire;
  };

  // ── LE SURÉCHANTILLONNAGE ────────────────────────────────────────────────
  //
  // Une bouille s'affiche petite — quarante pixels dans la barre de contacts,
  // quatre-vingts sur le bureau — et elle est faite de courbes. À cette taille,
  // l'anticrénelage du canevas décide seul du sort de chaque contour, et le
  // liséré de raccord (cf. dessinerForme) se voit encore.
  //
  // On dessine donc dans un TAMPON plus grand que la vignette, et on le réduit
  // d'un coup : chaque pixel affiché est alors la moyenne de n × n pixels
  // calculés. Les contours y gagnent la finesse que Flash tirait de son propre
  // rastériseur, et le liséré passe sous le seuil du visible.
  //
  // Le facteur suit la taille FINALE : une vignette peut se permettre quatre
  // fois plus de pixels, une grande vue n'en a pas besoin (elle en a déjà).
  // Le facteur est une PUISSANCE DE DEUX, et la réduction se fait par
  // demi-tailles successives. Ce n'est pas une coquetterie : réduire d'un coup
  // d'un facteur 3 ou 5 laisse le navigateur choisir son filtre, et le résultat
  // est nettement moins bon qu'une suite de moitiés — chacune étant, elle, une
  // moyenne exacte de quatre pixels. Mesuré contre un Flash rendu six fois plus
  // grand : 0,46 d'erreur moyenne en puissance de deux contre 0,77 à 0,91
  // autrement.
  function facteurPour(cote, demande) {
    let f = 1;
    while (f * 2 <= demande && cote * f * 2 <= 2048) f *= 2;
    return f;
  }

  Bouille.prototype.redimensionner = function () {
    const dpr = global.devicePixelRatio || 1;
    const css = this.canvas.clientWidth || this.taille;
    const cssH = this.canvas.clientHeight || this.taille;
    const l = Math.max(1, Math.round(css * dpr)), h = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== l || this.canvas.height !== h) {
      this.canvas.width = l; this.canvas.height = h;
    }
    this.facteur = facteurPour(Math.max(l, h), this.superDemande);
    // Le liséré de raccord ne s'arme que sans suréchantillonnage : ailleurs il
    // épaissirait la silhouette pour rien (cf. le commentaire de LISERE).
    this.moteur.antiCouture = this.couturesForcees === undefined
      ? this.facteur === 1 : !!this.couturesForcees;
    if (this.facteur > 1) {
      if (!this.tampon) {
        this.tampon = global.document
          ? global.document.createElement('canvas') : null;
        if (this.tampon) this.ctxTampon = this.tampon.getContext('2d');
      }
      if (this.tampon) {
        const tl = l * this.facteur, th = h * this.facteur;
        if (this.tampon.width !== tl || this.tampon.height !== th) {
          this.tampon.width = tl; this.tampon.height = th;
        }
      } else this.facteur = 1;
    }
    return this;
  };

  /** Un des deux tampons de service de la réduction par moitiés. */
  Bouille.prototype.tamponDeService = function (i, l, h) {
    if (!this.service) this.service = [];
    let c = this.service[i];
    if (!c) { c = global.document.createElement('canvas'); this.service[i] = c; }
    if (c.width !== l || c.height !== h) { c.width = l; c.height = h; }
    return c;
  };

  Bouille.prototype.rendre = function () {
    const sc = this.moteur.defs.scene;
    const f = this.facteur || 1;
    const W = this.canvas.width, H = this.canvas.height;
    const ctx = f > 1 ? this.ctxTampon : this.ctx;
    const w = W * f, h = H * f;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (this.fond) { ctx.fillStyle = this.fond; ctx.fillRect(0, 0, w, h); }
    // La fenêtre, c'est la scène plus la marge (cf. le constructeur) — zéro
    // partout sauf dans les écrans d'un salon.
    const mx = sc.w * this.marge, my = sc.h * this.marge;
    const vw = sc.w + 2 * mx, vh = sc.h + 2 * my;
    const k = Math.min(w / vw, h / vh);
    // Flash cale la scène au CENTRE de sa fenêtre quand les rapports diffèrent
    // (`scaleMode = "showAll"`). Sans ce décalage, une boîte non carrée — celle
    // de l'aperçu de pack de l'admin fait 160 × 180 — collerait la bouille en
    // haut à gauche et mettrait toute la marge du même côté. Sur une boîte
    // carrée, dx et dy valent zéro : rien ne change.
    const dx = (w - vw * k) / 2, dy = (h - vh * k) / 2;
    ctx.setTransform(k, 0, 0, k, dx - (sc.x - mx) * k, dy - (sc.y - my) * k);
    this.moteur.dessiner(ctx, IDENTITE);
    if (f > 1) {
      // Réduction par MOITIÉS, d'un tampon vers un autre. Replier un canevas
      // sur lui-même ne réduit rien : la source et la destination se
      // chevauchent, et le navigateur rend la vignette d'origine. On alterne
      // donc deux tampons de service.
      let src = this.tampon, sw = w, sh = h, tour = 0;
      while (sw > W * 2) {
        const nw = sw >> 1, nh = sh >> 1;
        const dst = this.tamponDeService(tour, nw, nh);
        const c2 = dst.getContext('2d');
        c2.setTransform(1, 0, 0, 1, 0, 0);
        c2.globalAlpha = 1;
        c2.clearRect(0, 0, nw, nh);
        c2.imageSmoothingEnabled = true;
        c2.imageSmoothingQuality = 'high';
        c2.drawImage(src, 0, 0, sw, sh, 0, 0, nw, nh);
        src = dst; sw = nw; sh = nh; tour ^= 1;
      }
      const d = this.ctx;
      d.setTransform(1, 0, 0, 1, 0, 0);
      d.globalAlpha = 1;
      d.clearRect(0, 0, W, H);
      d.imageSmoothingEnabled = true;
      d.imageSmoothingQuality = 'high';
      d.drawImage(src, 0, 0, sw, sh, 0, 0, W, H);
    }
    return this;
  };

  // Les trois portes qui peuvent remettre une pellicule en marche — ou l'en
  // retirer : chacune repasse par `ajuster()`.
  Bouille.prototype.definir = function (etat) { this.moteur.definir(etat); this.ajuster(); return this.rendre(); };
  Bouille.prototype.humeur = function (id) { this.moteur.humeur(id); this.ajuster(); return this.rendre(); };
  Bouille.prototype.animer = function (id) {
    if (typeof id === 'string') id = Math.max(0, ANIMATIONS.indexOf(id));
    this.moteur.action(id);
    // `ajuster` peut refaire les tampons (la finesse change) : sans ce rendu,
    // le canevas resterait vide jusqu'à la première image qui bouge.
    if (this.ajuster()) this.rendre();
    return this;
  };
  Bouille.prototype.etat = function () { return this.moteur.etat; };

  // Une seconde de calme plat avant de se demander si l'on peut s'éteindre :
  // quarante images, la longueur d'une pellicule d'accessoire.
  const CADENCE_PARC = 24;          // root.swf : 24 images par seconde
  const CALME_MAX = 40;

  Bouille.prototype.demarrer = function () {
    if (this.enMarche) return this;
    this.enMarche = true;
    this.calme = 0;
    const self = this;
    let precedent = (global.performance || Date).now();
    let reste = 0;
    const pas = 1000 / this.cadence;
    (function tic() {
      if (!self.enMarche) return;
      self._boucle = global.requestAnimationFrame(tic);
      // Un canevas qui a QUITTÉ le document n'a plus rien à dessiner. Le bureau
      // remplace des écrans de salon sans prévenir personne (`vieux.remove()`),
      // et le chat refait sa scène de réaction : sans ce garde-fou, chaque
      // remplacement laisserait une boucle tourner pour un canevas invisible.
      if (self.attache) { if (!self.canvas.isConnected) { self.arreter(); return; } }
      else if (self.canvas.isConnected !== false) self.attache = true;
      const t = (global.performance || Date).now();
      reste += Math.min(200, t - precedent);
      precedent = t;
      let bouge = false;
      while (reste >= pas) { reste -= pas; if (self.moteur.avancer()) bouge = true; }
      if (bouge) { self.calme = 0; self.rendre(); return; }
      // Rien n'a bougé depuis une seconde : l'animation est finie. Si l'arbre
      // n'a plus rien à jouer, la boucle s'éteint et la bouille reprend sa
      // finesse de repos — c'est le pendant de `ajuster()`, vu du lecteur.
      if (++self.calme > CALME_MAX) {
        self.calme = 0;
        if (self.ajuster()) self.rendre();
      }
    })();
    return this;
  };
  Bouille.prototype.arreter = function () {
    this.enMarche = false;
    if (this._boucle) global.cancelAnimationFrame(this._boucle);
    this._boucle = null;
    return this;
  };

  Bouille.prototype.enMouvement = function () { return this.moteur.enMouvement(); };

  const API = {
    Moteur, Bouille, Clip,
    PALETTE, CHAUVE_VARIANTE, HUMEURS, ANIMATIONS, NOMS_HUMEURS, NOMS_ANIMATIONS, ETIQUETTES,
    nomHumeur, nomAnimation,
    prechargerSixSept,
    decode62, encode62, teindre, cxTeinte, composerCx, composerM, etatsDe, facteurPour,
    // Les prunelles : le rouleau d'iris d'une famille, et la greffe de celles
    // qu'on récolte ailleurs (cf. scripts/extract-prunelles-bouille.js).
    rouleauxIris, grefferPrunelles, grefferMaquillage, imageCorrespondante, CADENCE_PARC,
    /** Famille d'une chaîne d'état : les deux premiers caractères, en base 62. */
    familleDe: function (s) { return decode62(String(s || '00').substring(0, 2)); },
    /** Attache une bouille à un canevas, la famille étant chargée à la volée. */
    creer: function (canvas, etat, options) {
      options = options || {};
      const swf = (typeof module === 'object' && module.exports)
        ? require('./bouille-swf.js') : global.FPBouilleSwf;
      const dossier = options.dossier || '/fbouille/';
      const fam = API.familleDe(etat);
      return swf.charger(dossier + 'famille' + fam + '.swf').then(function (defs) {
        const o = Object.assign({}, options);
        o.etat = etat;
        return new Bouille(canvas, defs, o);
      });
    },
  };

  if (typeof module === 'object' && module.exports) module.exports = API;
  else global.FPBouilleMoteur = API;
})(typeof window !== 'undefined' ? window : globalThis);
