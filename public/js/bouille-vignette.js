/*
  FPBouilleVignette — toutes les bouilles du site, rendues en JavaScript.

  POURQUOI. Une bouille s'affichait jusqu'ici de deux façons, aucune bonne :

    · une IFRAME RUFFLE — un lecteur Flash complet par visage. Le Bouilloscope
      de l'admin en posait quarante-huit d'un coup (241 requêtes, 47 secondes) ;
      l'éditeur « Ma Frutibouille » en rechargeait un à CHAQUE clic de flèche,
      assez lentement pour qu'il ait fallu attendre 120 ms que le doigt se calme
      avant de rendre ;
    · le CACHE PNG du serveur (/bouille-img) — léger une fois chaud, mais le
      remplir demandait encore Ruffle, dans une iframe cachée, avec une capture,
      un aller-retour serveur et une écriture en base.

  Ici, un canevas et le moteur JS (bouille-swf/avm/moteur), qui lit le SWF de
  famille d'époque. Une FAMILLE est téléchargée et analysée UNE fois par page,
  puis toutes les bouilles qui en relèvent la partagent — y compris ses tracés
  Path2D, rangés sur la famille elle-même.

  TROIS USAGES, TROIS PORTES :

    html(etat) + brancher(hote)     une vignette POSÉE, dessinée quand elle
                                    approche de l'écran.
                                    Le Bouilloscope, les vignettes d'accessoires,
                                    l'avatar d'une fiche.

    rafraichir(canevas, etat)       changer d'état SANS rien recharger : tant
                                    qu'on reste dans la même famille, c'est un
                                    apply() sur un arbre déjà monté. L'éditeur
                                    et l'essayage d'accessoires.

    jouer(canevas, etat, anim)      lancer une des treize animations, puis
                                    stopper(canevas) pour revenir au repos.
                                    La réaction qui passe sur le chat.

  POSÉE NE VEUT PAS DIRE IMMOBILE. Une vignette était jusqu'ici dessinée une
  fois pour toutes (`anime: false`), et les accessoires ANIMÉS d'époque — dans
  la famille 0 : le 3 (variantes 25 et 33), le 6, le 10 — apparaissaient figés
  partout : sur la fiche, dans l'éditeur, dans l'inventaire, dans un salon.
  C'est faux : `apply()` du SWF n'arrête que `c`, `acc` et `acc2` (gotoAndStop),
  jamais leurs enfants, et c'est un enfant qui porte la pellicule — soixante-
  quinze images pour le 6, vingt-sept pour le 10.

  On laisse donc le moteur décider : il demande à l'arbre s'il a une tête de
  lecture en marche (`enMouvement`). S'il n'en a aucune, la bouille est une
  image fixe et se paie le suréchantillonnage ×4 sans compter ; s'il en a une,
  elle tourne à quarante images par seconde et passe à ×2 — cinq fois moins
  cher, et l'œil n'y voit rien en mouvement.
*/
(function (global) {
  'use strict';

  var Swf = global.FPBouilleSwf;
  var M = global.FPBouilleMoteur;

  // Les familles qui existent vraiment. Une bouille d'une famille ABSENTE se
  // dessine avec les tracés de la famille 0 — le même état (tête, yeux,
  // couleurs, accessoires : les vingt-quatre caractères ont la même place
  // dans toutes les familles), les dessins de base — plutôt qu'une case VIDE
  // (une famille sans fichier famille<n>.swf, comme la 20). On ne tourne pas
  // en boucle sur un fichier introuvable pour autant : on n'essaie jamais de
  // le charger.
  var FAMILLES = [0, 10, 11, 12, 13, 14, 15, 16, 23, 24];
  var FAMILLE_DE_REPLI = 0;
  var DOSSIER = '/fbouille/';
  var chargements = {};                 // famille → Promise<defs>
  var posees = new WeakMap();           // canevas → Bouille
  var promesses = new WeakMap();        // canevas → Promise<Bouille|null>
  var guettes = new WeakSet();          // canevas déjà confiés au guetteur
  var tours = new WeakMap();            // canevas → numéro du montage en cours
  var guetteur = null;

  function nettoyer(s) {
    var t = String(s == null ? '' : s).replace(/[^0-9A-Za-z]/g, '').slice(0, 24);
    while (t.length < 24) t += '0';
    return t;
  }

  // ── ACCESSOIRES MAISON ─────────────────────────────────────────────────────
  // Une bouille peut porter un accessoire dessiné en SVG : la chaîne prend alors
  // la forme « <état 24>|<id> ». On sépare l'id, et on va chercher ses aplats
  // (une fois par id, mis en cache) pour les passer au moteur (accessoireCustom).
  var customCache = {};   // id → Promise<paths|null>
  var customPret = {};    // id → paths|null (résolu — pour un accès synchrone)
  /*
   * LA CHAÎNE D'UNE BOUILLE ET SES SUFFIXES : « <état>|<accessoire maison>|<émotes> ».
   *
   * Les vingt-quatre caractères d'abord ; puis, séparés par « | », l'id d'un
   * accessoire maison (« m12 », ou rien), et la VARIANTE D'ÉMOTES — « egerie »
   * pour les modérateurs et les animateurs, dont le gum et le sifflote sont
   * ceux de la famille 14. Le SWF ne lit que les vingt-quatre premiers
   * caractères : les suffixes lui sont transparents.
   */
  function separer(etat) {
    var raw = String(etat == null ? '' : etat);
    var bouts = raw.split('|');
    var cid = bouts.length > 1 ? bouts[1].replace(/[^0-9A-Za-z]/g, '').slice(0, 24) : '';
    var emotes = bouts.length > 2 ? bouts[2].replace(/[^a-z]/g, '').slice(0, 16) : '';
    return { s: nettoyer(bouts[0]), cid: cid, emotes: emotes };
  }
  // Résout un id vers { paths, couleurs } (ou null). `couleurs` = les 3 niveaux
  // de couleur (hex) de l'accessoire, pour ses tracés « à niveau ».
  // Les ids dont le dessin vient de changer : on les redemande SANS le cache du
  // navigateur (cf. `contournerCache` des variantes — vider notre table ne sert
  // à rien tant que le navigateur reservit la réponse d'avant).
  var customFrais = {};
  function paquetCustom(id) {
    if (!id) return Promise.resolve(null);
    if (Object.prototype.hasOwnProperty.call(customPret, id)) return Promise.resolve(customPret[id]);
    if (!customCache[id]) {
      var neuf = !!customFrais[id];
      delete customFrais[id];
      var url = '/api/light/acc-maison/' + encodeURIComponent(id) + (neuf ? ('?t=' + Date.now()) : '');
      customCache[id] = global.fetch(url, neuf ? { cache: 'no-store' } : undefined)
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          var p = (j && j.ok) ? { paths: j.paths, couleurs: j.couleurs || null } : null;
          customPret[id] = p; return p;
        })
        .catch(function () { customPret[id] = null; return null; });
    }
    return customCache[id];
  }
  /*
   * OUBLIER LE DESSIN D'UN ACCESSOIRE MAISON.
   *
   * Le dessin est mis en cache PAR IDENTIFIANT, et un accessoire dont on
   * remplace le SVG GARDE le sien : « même identifiant, ceux qui le portent
   * voient le nouveau ». La table, elle, servait donc l'ancien dessin — l'admin
   * déposait un fichier et revoyait le précédent, à la ligne du bon accessoire.
   * C'est le pendant d'`oublierFamilles` pour les variantes.
   */
  function oublierCustom(id) {
    if (id) {
      delete customCache[id]; delete customPret[id]; customFrais[id] = true;
      return;
    }
    for (var k in customPret) customFrais[k] = true;
    for (var k2 in customCache) customFrais[k2] = true;
    customCache = {}; customPret = {};
  }

  /*
   * L'AIR AUTOUR DE LA BOUILLE, DANS UN ÉCRAN DE SALON.
   *
   * Un écran (`cp.FrutiScreen`) fait 100 px et la scène d'une bouille 100 × 100 :
   * la fenêtre épouse la scène, et les coiffures les plus hautes de la famille 0
   * — jusqu'à sept unités au-dessus du bord — s'y faisaient couper net. On
   * élargit donc la fenêtre de 8 % de chaque côté : la vue va de −8 à 108, tout
   * ce que les familles dessinent au-dessus de la tête y rentre (le pire relevé,
   * sur les 2 815 tenues de la famille 0, est à −7), et la bouille se pose
   * simplement un peu plus petite dans le même écran.
   *
   * Une constante partagée : les écrans du chat, ceux de Gaspard et la scène de
   * l'émotion — qui vient jouer DANS l'écran — doivent cadrer pareil, sans quoi
   * le visage changerait de taille le temps d'une réaction.
   */
  var MARGE_ECRAN = 0.08;

  /** Le HTML d'une bouille : un canevas qui remplit sa boîte. `o.fixe` : une
      image, même si l'accessoire est animé — pour une liste posée à côté d'un
      jeu, qui a besoin de toutes ses images par seconde. */
  function html(etat, o) {
    var sp = separer(etat);
    var e = (o && o.humeur) ? Number(o.humeur) : 0;
    var m = (o && Number(o.marge)) || 0;
    return '<canvas class="fp-bvig" data-s="' + sp.s + '" data-e="' + e + '"'
      + (sp.cid ? ' data-custom="' + sp.cid + '"' : '')
      + (sp.emotes ? ' data-emotes="' + sp.emotes + '"' : '')
      + ((o && o.anime) ? ' data-anime="1"' : '')
      + ((o && o.fixe) ? ' data-fixe="1"' : '')
      + (m > 0 ? ' data-marge="' + m + '"' : '')
      + ' width="1" height="1" aria-hidden="true"'
      + ' style="width:100%;height:100%;display:block"></canvas>';
  }

  /*
   * LES VARIANTES PUBLIÉES — et pourquoi elles s'injectent ICI.
   *
   * Une variante d'accessoire créée à l'atelier n'existe pas dans le SWF : c'est
   * une image ajoutée au rouleau, au chargement, par bouille-variante.js. Une
   * bouille qui la porte la désigne par son INDEX dans ce rouleau — index qui
   * vient du RANG d'injection. Pour qu'un même index veuille dire la même chose
   * sur tous les écrans, il faut donc que tout le monde injecte LES MÊMES
   * variantes DANS LE MÊME ORDRE, et une seule fois par famille.
   *
   * D'où ce point de passage : `famille()` est le seul endroit du site où une
   * famille est chargée pour être affichée, et sa promesse est mise en cache —
   * l'injection s'y fait donc exactement une fois. Une variante retirée garde sa
   * place (une image vide) pour ne pas décaler celles d'après.
   *
   * Si le catalogue ne répond pas, on rend la famille telle quelle : mieux vaut
   * une bouille sans le dernier accessoire qu'une page sans bouilles.
   */
  var catalogue = null;
  // Le catalogue est servi avec un `max-age` : les pages ordinaires le prennent
  // dans le cache du navigateur, et c'est très bien — une variante qui met une
  // minute à paraître ne gêne personne. Mais l'admin qui vient de PUBLIER, si :
  // vider notre cache ne servait à rien tant que le navigateur reservait la
  // réponse d'avant. Après un oubli explicite, on redemande donc sans cache.
  var contournerCache = false;
  function variantes() {
    if (!catalogue) {
      var url = '/api/light/variantes' + (contournerCache ? ('?t=' + Date.now()) : '');
      var opts = contournerCache ? { cache: 'no-store' } : undefined;
      contournerCache = false;
      catalogue = (typeof global.fetch === 'function')
        ? global.fetch(url, opts)
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) { return (j && j.ok) ? j.liste : []; })
          .catch(function () { return []; })
        : Promise.resolve([]);
    }
    return catalogue;
  }
  function injecterVariantes(defs, n, liste) {
    var V = global.FPBouilleVariante;
    if (!V || !liste || !liste.length) return defs;
    for (var i = 0; i < liste.length; i++) {
      var v = liste[i];
      if ((v.famille || 0) !== n) continue;
      try {
        // Une variante retirée : on injecte quand même, sans tracé, pour que le
        // rouleau grandisse et que les rangs suivants restent à leur place.
        //  : la place DÉFINITIVE de la variante, décidée à la publication.
        // Le rouleau est comblé jusque-là — une variante tombe donc au même
        // endroit chez tout le monde, quel que soit ce qui a été chargé avant.
        // (Sans index — les variantes d'avant ce changement — on empile, comme
        // auparavant : l'ordre du catalogue suffit à les retrouver.)
        V.injecter(defs, { type: v.type, paths: v.paths || [], anim: v.anim || null,
          coiffureRef: v.coiffureRef, index: (v.index == null ? undefined : v.index),
          chauve: !!v.chauve, vide: !(v.paths && v.paths.length) });
      } catch (e) { /* une variante fautive n'empêche pas les autres */ }
    }
    return defs;
  }

  /*
   * OUBLIER LES FAMILLES — après qu'une variante a été publiée.
   *
   * Une famille est chargée UNE FOIS, variantes injectées, puis gardée : c'est
   * ce qui garantit qu'un index veut dire la même chose partout. Mais l'admin,
   * lui, publie une variante SANS recharger la page — et sa famille en cache
   * reste alors celle d'AVANT. L'index tout juste attribué n'y existe pas, et
   * `allerImage` le ramène à la dernière image du rouleau : souvent une image
   * vide, d'où un accessoire qui disparaît de l'aperçu sans un mot d'erreur.
   *
   * On jette donc tout : le catalogue, les familles, et les bouilles déjà
   * montées (qui tiennent l'ancienne famille par la main). Les WeakMap ne se
   * vident pas — on les remplace. Le prochain rendu repart d'un chargement neuf.
   *
   * Réservé à l'admin : sur le site, une page qui vit longtemps garde sa
   * famille, et c'est très bien ainsi.
   */
  function oublierFamilles() {
    chargements = {};
    catalogue = null;
    contournerCache = true;
    posees = new WeakMap();
    promesses = new WeakMap();
    guettes = new WeakSet();
    tours = new WeakMap();
    return true;
  }

  /*
   * LES PRUNELLES — les iris d'ailleurs, greffés à toutes les familles.
   *
   * Une bouille qui en porte une la désigne par son NUMÉRO dans le rouleau
   * d'iris (`eyeSc`), inscrit dans sa chaîne d'état de vingt-quatre
   * caractères. Ce numéro doit vouloir dire la même chose partout : la greffe
   * se fait donc ICI, au même point de passage que les variantes d'accessoire
   * et pour la même raison — `famille()` est le seul endroit du site où une
   * famille est chargée pour être affichée, et sa promesse est en cache.
   *
   * Contrairement aux émotes, on ne peut pas attendre que quelqu'un les
   * demande : on ne sait qu'une bouille en porte une qu'APRÈS avoir lu son
   * état, et il serait alors trop tard pour aller chercher un fichier. Le
   * paquet est petit (huit kilo-octets, cinq formes et un clip), et il ne
   * part qu'une fois par page.
   */
  var paquetPrunelles = null;
  function prunelles() {
    if (!paquetPrunelles) {
      paquetPrunelles = (typeof global.fetch === 'function')
        ? global.fetch(DOSSIER + 'prunelles.json')
          .then(function (r) { return r.ok ? r.json() : null; })
          .catch(function () { return null; })     // sans elles, l'iris d'origine
        : Promise.resolve(null);
    }
    return paquetPrunelles;
  }

  /*
   * LE MAQUILLAGE D'EGERIE — même logique que les prunelles : un paquet, une
   * greffe au chargement de la famille, des index qui veulent dire la même
   * chose partout. Il ne se greffe que dans la famille 0 (`grefferMaquillage`
   * vérifie la longueur des rouleaux) ; ailleurs, la chaîne d'état ne le
   * désigne jamais.
   */
  var paquetMaquillage = null;
  function maquillage() {
    if (!paquetMaquillage) {
      paquetMaquillage = (typeof global.fetch === 'function')
        ? global.fetch(DOSSIER + 'maquillage-egerie.json')
          .then(function (r) { return r.ok ? r.json() : null; })
          .catch(function () { return null; })     // sans lui, la bouche et les yeux d'origine
        : Promise.resolve(null);
    }
    return paquetMaquillage;
  }

  /*
   * UNE FAMILLE EN TENUE DE FÊTE — Gromelin et son bonnet de Noël.
   *
   * Sykka a redessiné la famille 13 avec le bonnet posé DANS la tête, pour
   * qu'il suive ses mouvements (famille13-noel.swf). Le fichier d'origine
   * reste en place : c'est le serveur qui dit, le temps des fêtes, lequel
   * prendre (/api/light/pnj-bouilles, `familles`).
   *
   * Le fichier neuf sort d'un Animate d'aujourd'hui, qui ne sait plus publier
   * l'ActionScript d'époque : il n'a PLUS UN SEUL SCRIPT — plus de stop() au
   * bout d'une expression, plus de boucle. Les pellicules, elles, sont restées
   * image pour image : on reprend donc les scripts du fichier d'origine et on
   * les repose sur les mêmes images des mêmes clips (`scripts` : numéro du
   * clip d'origine → numéro du clip neuf ; 0 est la racine).
   */
  var FETES = {
    13: { scripts: { 0: 0, 7: 7, 10: 10, 16: 22, 21: 27, 29: 35, 32: 38, 42: 48, 73: 79, 82: 88, 100: 104 } }
  };
  var tenuesDeFete = null;
  function fichiersDeFete() {
    if (!tenuesDeFete) {
      tenuesDeFete = (typeof global.fetch === 'function')
        ? global.fetch('/api/light/pnj-bouilles')
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) { return (j && j.familles) || {}; })
          .catch(function () { return {}; })
        : Promise.resolve({});
    }
    return tenuesDeFete;
  }
  function reposerScripts(origine, neuf, table) {
    var pellicule = function (defs, id) { return Number(id) === 0 ? defs.racine : defs.sprites.get(Number(id)); };
    Object.keys(table).forEach(function (de) {
      var a = pellicule(origine, de), b = pellicule(neuf, table[de]);
      if (!a || !b) return;
      a.images.forEach(function (ordres, i) {
        var s = ordres.filter(function (o) { return o.t === 'script'; });
        if (!s.length || !b.images[i]) return;
        // Un script s'exécute en ENTRANT dans l'image : devant les poses, comme à l'époque.
        b.images[i] = s.concat(b.images[i].filter(function (o) { return o.t !== 'script'; }));
      });
    });
    return neuf;
  }
  /** Le fichier d'une famille : celui de toujours, ou sa tenue de fête. */
  function chargerFamille(n) {
    var normal = function () { return Swf.charger(DOSSIER + 'famille' + n + '.swf'); };
    if (!FETES[n]) return normal();
    return fichiersDeFete().then(function (f) {
      var nom = f[n];
      if (!nom || !/^famille\d+-[a-z]+\.swf$/.test(nom)) return normal();
      return Promise.all([normal(), Swf.charger(DOSSIER + nom)])
        .then(function (r) { return reposerScripts(r[0], r[1], FETES[n].scripts); })
        .catch(function () { return normal(); });     // tenue illisible : la tête de toujours
    });
  }

  var absentesSignalees = {};
  function famille(n) {
    if (FAMILLES.indexOf(n) < 0) {
      if (!absentesSignalees[n]) {
        absentesSignalees[n] = true;
        try { console.warn('[bouille] famille ' + n + ' absente : dessinée avec la famille ' + FAMILLE_DE_REPLI); } catch (e) { /* sans console */ }
      }
      return famille(FAMILLE_DE_REPLI);
    }
    if (!chargements[n]) {
      chargements[n] = Promise.all([chargerFamille(n), variantes(), prunelles(), maquillage()])
          .then(function (r) {
            try { if (r[2]) M.grefferPrunelles(r[0], r[2]); }
            catch (e) { /* une greffe fautive n'empêche pas la bouille */ }
            try { if (r[3]) M.grefferMaquillage(r[0], r[3]); }
            catch (e) { /* idem : sans maquillage, la bouille se dessine quand même */ }
            return injecterVariantes(r[0], n, r[1]);
          });
      // Une famille introuvable ne doit pas laisser traîner un rejet non
      // rattrapé dans la console à chaque bouille.
      chargements[n].catch(function () {});
    }
    return chargements[n];
  }

  /*
   * UNE FAMILLE NEUVE, MONTÉE COMME CELLE DU SITE — pour les ESSAIS.
   *
   * L'atelier et l'admin montrent des accessoires qui n'existent pas encore
   * (un SVG qu'on vient de déposer) ou qu'on veut voir sans toucher à la
   * famille partagée de la page. Chacun refaisait donc SA famille à la main :
   * le fichier brut, puis — parfois — le catalogue, parfois sans les index,
   * jamais les prunelles ni le maquillage. Autant de façons de montrer autre
   * chose que ce que porteront les bouilles.
   *
   * Ici, la recette de `famille()` au mot près — mêmes greffes, même catalogue,
   * mêmes index —, sans le cache (chaque essai repart d'un rouleau propre),
   * puis les ESSAIS par-dessus, à la place qu'ils auraient s'ils étaient
   * publiés maintenant. Rend { defs, essais: [résultat d'injecter | null] }.
   */
  function familleNeuve(n, essais) {
    if (FAMILLES.indexOf(n) < 0) n = FAMILLE_DE_REPLI;
    return Promise.all([Swf.charger(DOSSIER + 'famille' + n + '.swf'), variantes(), prunelles(), maquillage()])
      .then(function (r) {
        var defs = r[0];
        try { if (r[2]) M.grefferPrunelles(defs, r[2]); } catch (e) { /* sans prunelles */ }
        try { if (r[3]) M.grefferMaquillage(defs, r[3]); } catch (e) { /* sans maquillage */ }
        injecterVariantes(defs, n, r[1]);
        var V = global.FPBouilleVariante;
        var faits = (essais || []).map(function (e) {
          if (!V || !e) return null;
          try { return V.injecter(defs, e); } catch (err) { return null; }
        });
        return { defs: defs, essais: faits };
      });
  }

  /*
   * LES ÉMOTES QUI VIENNENT D'AILLEURS.
   *
   * Trois animations empruntent leurs dessins à une autre famille — la fumée
   * et le chocapic du jutsu (famille 12), l'éclatement du gum d'hiko (la même)
   * — et une quatrième une courbe de mouvement (la toux de la famille 15).
   * Tout cela tient dans un fichier récolté, `emotes.json`, qu'on ne va
   * chercher QUE si quelqu'un joue une de ces émotes : les quarante-sept
   * kilo-octets ne pèsent sur personne d'autre. Une fois là, il sert toutes
   * les bouilles de la page.
   */
  var EMOTES_GREFFEES = [14, 15, 16];
  var paquetEmotes = null;
  function emotes() {
    if (!paquetEmotes) {
      paquetEmotes = fetch(DOSSIER + 'emotes.json')
        .then(function (r) { if (!r.ok) throw new Error('emotes.json introuvable'); return r.json(); })
        .catch(function () { return null; });   // sans elles, l'émote ne fait rien
    }
    return paquetEmotes;
  }

  /*
   * Monte la bouille sur ce canevas. Rend une promesse, mise en cache.
   *
   * LE NUMÉRO DE TOUR, ET POURQUOI IL N'EST PAS DÉCORATIF.
   *
   * Aller chercher une famille, c'est aller chercher un FICHIER : entre la
   * demande et la réponse, il se passe le temps du réseau. Or on ne demande
   * pas qu'une fois. Dans le chat, un seul canevas sert tout le monde, et
   * chaque personne qui parle le redemande pour SA bouille — `rafraichir`
   * oublie la précédente et relance.
   *
   * Oublier ne suffisait pas. La demande d'AVANT continuait sa route, et
   * quand elle rentrait — après la nouvelle, ou pendant — elle montait quand
   * même son arbre sur le canevas : `posees.set(c, b)`, et sa boucle de
   * rendu partait. Deux bouilles vivantes sur un seul canevas, chacune
   * peignant la sienne à quarante images par seconde. C'est le clignotement
   * que les joueurs voyaient : la bouille de celui qui parle et le sac à
   * patates l'une par-dessus l'autre.
   *
   * Chaque montage porte donc son numéro de tour. Au retour, s'il n'est plus
   * le tour courant, on rend la main sans rien poser.
   */
  function dessiner(c) {
    var p = promesses.get(c);
    if (p) return p;
    /*
     * UNE BOUILLE DÉJÀ MONTÉE NE SE RECOUVRE PAS.
     *
     * `posees` et `promesses` doivent vivre et mourir ensemble ; s'ils se
     * désaccordent — une bouille montée dont la promesse a disparu —, monter
     * par-dessus fabrique DEUX bouilles vivantes sur un canevas, chacune
     * peignant la sienne : le clignotement où le visage du locuteur alterne
     * avec celui d'un autre. C'est arrivé (cf. le tampon du garde ci-dessous) ;
     * quoi qu'il arrive encore, on RÉADOPTE la bouille en place au lieu d'en
     * remonter une seconde.
     */
    var enPlace = posees.get(c);
    if (enPlace) {
      p = Promise.resolve(enPlace);
      promesses.set(c, p);
      return p;
    }
    var s = c.getAttribute('data-s') || '';
    var e = Number(c.getAttribute('data-e') || 0);
    var anime = c.getAttribute('data-anime') === '1';
    var cid = c.getAttribute('data-custom') || '';
    var emotesVar = c.getAttribute('data-emotes') || '';
    var tour = (tours.get(c) || 0) + 1;
    tours.set(c, tour);
    p = Promise.all([famille(M.familleDe(s)), paquetCustom(cid)]).then(function (r) {
      var defs = r[0], paq = r[1];
      /*
       * LE TAMPON D'UN MONTAGE ÉCARTÉ NE VAUT QUE POUR LUI.
       *
       * Il faisait `promesses.delete(c)` sans regarder À QUI est la promesse
       * dans la carte. Or dans une rafale — le REJEU d'historique à la
       * connexion joue plusieurs émotions d'un coup, avant que le premier
       * montage ait fini —, chaque `oublier` + `dessiner` remplace la
       * promesse : quand les montages écartés rentraient enfin, le premier
       * d'entre eux SUPPRIMAIT LA PROMESSE DU SURVIVANT. Restait une bouille
       * montée sans promesse ; le `jouer` suivant remontait par-dessus, et
       * l'on avait deux bouilles vivantes sur la scène du chat — celle du
       * locuteur en alternance avec celle du dernier locuteur du rejeu.
       */
      if (!c.isConnected || tours.get(c) !== tour) {
        if (promesses.get(c) === p) promesses.delete(c);
        return null;
      }
      // Sans `anime`, le moteur tranche tout seul : image fixe si l'arbre n'a
      // rien à jouer, pellicule sinon. `data-anime="1"` (la scène de réaction
      // du chat) annonce qu'on va lui demander des animations : elle garde
      // alors la finesse de mouvement entre deux réactions.
      var b = new M.Bouille(c, defs, { etat: s, humeur: e,
        anime: anime ? true : (c.getAttribute('data-fixe') === '1' ? false : undefined),
        // `data-marge` reste sur le canevas : une bouille qu'on remplace par
        // celle d'une autre famille se remonte avec le même cadrage.
        marge: Number(c.getAttribute('data-marge')) || 0,
        accessoireCustom: paq && paq.paths, accessoireCouleurs: paq && paq.couleurs,
        emotesVariante: emotesVar || null });
      posees.set(c, b);
      c.setAttribute('data-prete', '1');
      return b;
    }).catch(function () {
      if (tours.get(c) !== tour) return null;
      c.setAttribute('data-prete', 'absent');
      return null;
    });
    promesses.set(c, p);
    return p;
  }

  function observer() {
    if (guetteur || typeof global.IntersectionObserver !== 'function') return guetteur;
    guetteur = new global.IntersectionObserver(function (entrees) {
      for (var i = 0; i < entrees.length; i++) {
        if (!entrees[i].isIntersecting) continue;
        guetteur.unobserve(entrees[i].target);
        dessiner(entrees[i].target);
      }
    }, { rootMargin: '200px' });
    return guetteur;
  }

  /** Branche toutes les bouilles trouvées sous `racine`. Idempotent. */
  function brancher(racine) {
    var hote = racine || global.document;
    var liste = hote.querySelectorAll('canvas.fp-bvig');
    var g = observer();
    for (var i = 0; i < liste.length; i++) {
      if (promesses.has(liste[i]) || guettes.has(liste[i])) continue;
      guettes.add(liste[i]);
      if (g) g.observe(liste[i]); else dessiner(liste[i]);
    }
    return liste.length;
  }

  /*
   * Changer d'état — et c'est là que le moteur change la donne.
   *
   * L'éditeur rechargeait une iframe Ruffle à chaque clic de flèche. Ici, tant
   * qu'on reste dans la même FAMILLE, changer d'état c'est rejouer apply() sur
   * un arbre déjà monté : quelques dixièmes de milliseconde. Changer de famille,
   * en revanche, demande un autre fichier — on repart de zéro.
   */
  function rafraichir(c, etat, humeur) {
    var avant = c.getAttribute('data-s') || '';
    var avantCid = c.getAttribute('data-custom') || '';
    var avantEmotes = c.getAttribute('data-emotes') || '';
    var sp = etat === undefined ? { s: avant, cid: avantCid, emotes: avantEmotes } : separer(etat);
    var s = sp.s;
    var e = humeur === undefined ? Number(c.getAttribute('data-e') || 0) : (Number(humeur) || 0);
    c.setAttribute('data-s', s);
    c.setAttribute('data-e', String(e));
    if (sp.cid) c.setAttribute('data-custom', sp.cid); else c.removeAttribute('data-custom');
    if (sp.emotes) c.setAttribute('data-emotes', sp.emotes); else c.removeAttribute('data-emotes');
    var b = posees.get(c);
    if (b && M.familleDe(s) === M.familleDe(avant)) {
      // La variante d'émotes suit la bouille : un même canevas sert tout le
      // monde dans le chat, et le locuteur d'après n'a pas forcément droit à
      // celle du locuteur d'avant.
      if (b.moteur) b.moteur.emotesVariante = sp.emotes || null;
      // L'accessoire maison est posé AVANT le rendu (definir rerend) : on prend
      // ses aplats dans le cache résolu s'ils y sont, sinon on rerend au retour.
      // Poser (ou retirer) l'accessoire maison ne doit pas EXIGER un moteur :
      // `rafraichir` sert aussi à des bouilles réduites, et le nettoyage d'un
      // accessoire absent n'a aucune raison de faire tomber le rendu.
      var pret = Object.prototype.hasOwnProperty.call(customPret, sp.cid) ? customPret[sp.cid] : undefined;
      if (b.moteur) {
        if (sp.cid && pret !== undefined) {
          b.moteur.accessoireCustom = pret ? pret.paths : null;
          b.moteur.accessoireCouleurs = pret ? pret.couleurs : null;
        } else if (!sp.cid) {
          b.moteur.accessoireCustom = null; b.moteur.accessoireCouleurs = null;
        }
      }
      b.definir(s);
      // `humeur(0)` est le visage NEUTRE, pas « pas d'humeur » : le tester
      // interdisait tout retour au calme — une bouille fâchée le restait.
      b.humeur(e);
      if (sp.cid && pret === undefined) {
        paquetCustom(sp.cid).then(function (paq) {
          if (c.getAttribute('data-custom') !== sp.cid || posees.get(c) !== b) return; // périmé
          b.moteur.accessoireCustom = paq ? paq.paths : null;
          b.moteur.accessoireCouleurs = paq ? paq.couleurs : null;
          b.rendre();
        });
      }
      return b;
    }
    // CHANGER DE FAMILLE, C'EST REPARTIR DE ZÉRO — et le remontage est
    // ASYNCHRONE (il faut aller chercher un autre fichier). Sans effacer, le
    // canevas garde les pixels de la bouille PRÉCÉDENTE tout ce temps-là :
    // dans l'aquarium du chat, où un seul lecteur sert tout le monde, on
    // voyait le visage du locuteur d'avant sous celui qui vient de parler,
    // puis un clignotement quand la nouvelle famille arrivait enfin.
    vider(c);
    oublier(c);
    dessiner(c);
    return null;
  }

  /** Efface le canevas — rien ne doit survivre à un changement de bouille. */
  function vider(c) {
    try {
      var g = c.getContext('2d');
      if (g) g.clearRect(0, 0, c.width, c.height);
    } catch (err) { /* un canevas détaché n'a rien à effacer */ }
  }

  function oublier(c) {
    var b = posees.get(c);
    if (b) b.arreter();
    posees.delete(c);
    promesses.delete(c);
    guettes.delete(c);
    // ET ON TOURNE LA PAGE : un montage encore en route ne doit plus rien
    // poser à son retour. Sans ce coup de tampon, `arreter()` n'arrête que la
    // bouille DÉJÀ montée — celle qui arrive derrière repartirait de plus
    // belle sur le même canevas.
    tours.set(c, (tours.get(c) || 0) + 1);
  }

  /*
   * Lance une animation (indice de playAnim, 1 = parle).
   *
   * Il fallait autrefois REMONTER la bouille au premier appel, parce que la
   * finesse de rendu était fixée à la construction et changeait entre une
   * vignette figée et une bouille en mouvement. Le moteur l'ajuste maintenant
   * de lui-même : on garde l'arbre en place, l'animation part tout de suite.
   */
  function jouer(c, etat, anim, humeur) {
    c.setAttribute('data-anime', '1');
    if (etat !== undefined) rafraichir(c, etat, humeur);
    var n = Number(anim) || 1;
    // Une émote greffée attend son paquet : le monter à moitié ne donnerait
    // qu'une tête effacée sans rien à sa place. Le sifflote (7) et le gum (8)
    // d'une bouille à variante d'émotes en ont besoin aussi — sans le paquet,
    // ils joueraient ceux de la famille, ce qui est le pire qui puisse arriver.
    var variante = c.getAttribute('data-emotes');
    if (EMOTES_GREFFEES.indexOf(n) >= 0 || (variante && (n === 7 || n === 8))) {
      return Promise.all([dessiner(c), emotes()]).then(function (r) {
        var b = r[0];
        if (!b) return null;
        if (r[1] && b.moteur) b.moteur.greffer(r[1]);
        b.animer(n);
        return b;
      });
    }
    return dessiner(c).then(function (b) {
      if (b) b.animer(n);
      return b;
    });
  }

  /*
   * Ramène au repos : l'animation s'arrête, la bouille reste.
   *
   * `ajuster()` et non `arreter()` : `jouerAnim(0)` remet le visage, les yeux
   * et la bouche à l'arrêt, mais un ACCESSOIRE animé, lui, n'a jamais cessé de
   * tourner — d'époque comme ici. C'est au moteur de dire si la boucle a
   * encore une raison d'être.
   */
  function stopper(c) {
    var b = posees.get(c);
    if (!b) return null;
    b.moteur.jouerAnim(0);
    b.ajuster();
    b.rendre();
    return b;
  }

  /** La bouille posée sur ce canevas, si elle est déjà dessinée. */
  function bouilleDe(c) { return posees.get(c) || null; }

  global.FPBouilleVignette = {
    html: html, brancher: brancher, rafraichir: rafraichir,
    jouer: jouer, stopper: stopper, bouilleDe: bouilleDe, oublier: oublier,
    // À rappeler quand le catalogue des variantes a CHANGÉ (l'admin qui publie) :
    // sans cela la page garde la famille d'avant, où l'index neuf n'existe pas.
    oublierFamilles: oublierFamilles,
    // Idem pour le dessin d'un accessoire MAISON dont on vient de remplacer le
    // SVG : même identifiant, dessin neuf. Sans argument, on oublie tout.
    oublierCustom: oublierCustom,
    FAMILLES: FAMILLES,
    // L'air à laisser autour d'une bouille posée dans un écran de salon.
    MARGE_ECRAN: MARGE_ECRAN,
    // La famille chargée, variantes injectées et prunelles greffées — le seul
    // point de passage, pour que les index veuillent dire la même chose partout.
    famille: famille,
    // La même famille, NEUVE (hors cache), avec des variantes d'essai en plus.
    familleNeuve: familleNeuve,
    //  est REMPLACÉ par oublierFamilles : on l'expose par une
    // fonction, sinon on servirait pour toujours la première table.
    familles: function () { return chargements; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
