/*
 * FPVitrine — LES RECORDS À CÔTÉ DU JEU, POUR UN VISITEUR SANS COMPTE.
 *
 * Quelqu'un arrive d'une publicité et joue sans s'inscrire. Pour lui donner
 * envie d'entrer au classement, on lui montre qui le tient (rang, bouille,
 * pseudo, score) et où il en serait lui-même :
 *
 *   · À CÔTÉ de la scène quand il y a de la place (ordinateur, téléphone
 *     couché) : le top 10, et une ligne « Toi » qui monte pendant la partie ;
 *   · EN BANDEAU au-dessus quand le téléphone est debout : les trois premiers,
 *     et le top 10 en grand si l'on touche. Le bandeau s'en va pendant la
 *     partie, qui se joue téléphone couché et a besoin de tout l'écran ;
 *   · DANS LE PANNEAU DE FIN d'invite.js : « tu serais 52e sur 310 ».
 *
 * RIEN HORS DU MODE INVITÉ, et rien sans records (serveur muet, classement
 * vide) : la page garde alors sa mise en page d'avant.
 *
 * LE JEU D'ABORD. Les records arrivent pendant le chargement du jeu ; les
 * bouilles, plus lourdes (le moteur et le dessin de famille), ne se chargent
 * qu'une fois le jeu prêt. Elles sont fixes : pas d'animation à côté d'une
 * partie.
 *
 * API, pour la page du jeu :
 *   FPVitrine.surChangement(cb)     la mise en page a changé : se replacer
 *   FPVitrine.cadre(L, H, etend)    la place du jeu {x, y, w, h} dans la
 *                                   fenêtre, scène de L × H ; `etend` : le jeu
 *                                   pivote quand la fenêtre est debout
 *   FPVitrine.suivre({partie, points})   où en est le visiteur ; `points` vaut
 *                                   null quand son score ne se compare pas au
 *                                   classement (un autre mode)
 *   FPVitrine.jeuPret()             le jeu tourne : on peut charger les bouilles
 * Et pour invite.js :
 *   FPVitrine.bilan(points)         { score, html, brancher } ou null
 *
 * La page charge ce script après invite.js : <script src="/js/vitrine.js"
 * data-jeu="swapou2">, le nom du jeu dans VITRINES (server.js).
 */
(function (global) {
  'use strict';
  var doc = global.document;
  var jeu = (doc.currentScript && doc.currentScript.getAttribute('data-jeu')) || '';
  var actif = !!(global.FPInvite && global.FPInvite.actif && jeu);
  var records = null;            // { top, scores }
  var pretPourBouilles = false;
  var etat = { partie: false, points: null };
  var disposition = '';          // '', 'cote', 'bande'
  var hote = null, feuille = null;
  var rappel = null;

  // La langue vient de FPI18n ; le module porte son anglais, comme invite.js.
  var anglais = !!(global.FPI18n && global.FPI18n.langue === 'en');
  function tr(fr, en) { return anglais ? en : fr; }
  function nombre(n) { return Math.round(n).toLocaleString(anglais ? 'en-GB' : 'fr-FR'); }
  function rang(n) {
    if (!anglais) return n === 1 ? '1er' : n + 'e';
    var d = n % 100;
    return n + (d > 10 && d < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  }
  function echapper(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ── La place d'un score : à égalité, le record déjà posé reste devant. ──
  function placeDe(points) {
    var s = records.scores, a = 0, b = s.length;
    while (a < b) { var m = (a + b) >> 1; if (s[m] >= points) a = m + 1; else b = m; }
    return a + 1;
  }

  // ── Le dessin ──
  var STYLE = ''
    + '.fp-vitrine{box-sizing:border-box;font:12px/1.25 Verdana,Geneva,sans-serif;color:#2C4A0F;-webkit-tap-highlight-color:transparent}'
    + '.fp-vitrine *{box-sizing:border-box}'
    + '.fp-vitrine h2{margin:0;font-size:15px;line-height:1.2;color:#335511;text-align:center}'
    + '.fp-vitrine ol{list-style:none;margin:0;padding:0}'
    + '.fp-vitrine li{display:flex;align-items:center;gap:6px;height:var(--ligne,34px);padding:0 8px 0 4px;border-radius:8px}'
    + '.fp-vitrine li:nth-child(odd){background:#F3FBE7}'
    + '.fp-vitrine .rang{flex:none;min-width:24px;text-align:center;font-weight:bold;color:#5A7D33}'
    + '.fp-vitrine li[data-rang="1"] .rang,.fp-vitrine .pied[data-rang="1"] .rang{color:#B88A00}'
    + '.fp-vitrine li[data-rang="2"] .rang,.fp-vitrine .pied[data-rang="2"] .rang{color:#7C8791}'
    + '.fp-vitrine li[data-rang="3"] .rang,.fp-vitrine .pied[data-rang="3"] .rang{color:#A9642A}'
    + '.fp-vitrine .tete{flex:none;width:calc(var(--ligne,34px) - 4px);height:calc(var(--ligne,34px) - 4px);border-radius:22%;background:#CDE9A4;overflow:hidden}'
    + '.fp-vitrine .nom{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.fp-vitrine .pts{flex:none;font-weight:bold;font-variant-numeric:tabular-nums}'
    + '.fp-vitrine li.toi{background:#FFF3B8;box-shadow:inset 0 0 0 2px #F0C419;font-weight:bold}'
    + '.fp-vitrine li.suite{height:14px;background:none;justify-content:center;color:#5A7D33}'
    + '.fp-vitrine button{font:bold 13px Verdana,Geneva,sans-serif;border-radius:12px;padding:6px 14px;min-height:36px;cursor:pointer;touch-action:manipulation}'
    + '.fp-vitrine .oui{background:#73B01E;color:#fff;border:2px solid #4f7d1e}'
    + '.fp-vitrine .non{background:#fff;color:#335511;border:2px solid #ADE76B}'
    + '.fp-vitrine button:focus-visible{outline:3px solid #335511;outline-offset:2px}'
    // À côté de la scène.
    + '#fp-vitrine{position:fixed;z-index:15;background:#fff;border:3px solid #94DB39;border-radius:14px;box-shadow:0 3px 0 rgba(44,74,15,.2)}'
    + '#fp-vitrine.cote{display:flex;flex-direction:column;gap:5px;padding:8px}'
    + '#fp-vitrine.cote .appel{margin:0;text-align:center;font-size:11px;color:#4f6a2c}'
    + '#fp-vitrine.cote .oui{width:100%}'
    // Couché, le pouce droit tient le téléphone juste là : pas de bouton qui
    // ferait quitter la partie.
    + '@media (pointer:coarse){#fp-vitrine.partie .oui,#fp-vitrine.partie .appel{display:none}}'
    // En bandeau, au-dessus.
    + '#fp-vitrine.bande{padding:6px 8px 7px;border-width:0 0 3px;border-radius:0;cursor:pointer}'
    + '#fp-vitrine.bande .haut{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px}'
    + '#fp-vitrine.bande h2{text-align:left}'
    + '#fp-vitrine.bande button{min-height:30px;padding:3px 12px;font-size:12px}'
    + '#fp-vitrine.bande ol{display:flex;gap:5px;--ligne:42px}'
    + '#fp-vitrine.bande li{flex:1 1 0;min-width:0;gap:4px;padding:0 4px 0 2px;background:#F3FBE7}'
    + '#fp-vitrine.bande .rang{min-width:12px}'
    + '#fp-vitrine.bande .qui{flex:1 1 0;min-width:0;font-size:11px}'
    + '#fp-vitrine.bande .qui span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    // Le top 10 en grand (téléphone debout).
    + '#fp-vitrine-feuille{position:fixed;inset:0;z-index:2147481000;display:flex;align-items:center;justify-content:center;background:rgba(30,52,8,.6);padding:12px}'
    + '#fp-vitrine-feuille .carte{width:min(380px,100%);max-height:100%;overflow:auto;background:#fff;border:3px solid #94DB39;border-radius:16px;padding:14px}'
    + '#fp-vitrine-feuille h2{font-size:17px;margin-bottom:8px}'
    + '#fp-vitrine-feuille p{margin:10px 0;text-align:center;color:#4f6a2c}'
    + '#fp-vitrine-feuille .boutons{display:flex;gap:8px;justify-content:center}'
    + '#fp-vitrine-feuille button{min-height:42px;flex:1 1 0}';

  function poserStyle() {
    if (doc.getElementById('fp-vitrine-style')) return;
    var st = doc.createElement('style');
    st.id = 'fp-vitrine-style';
    st.textContent = STYLE;
    doc.head.appendChild(st);
  }
  function tete(l) {
    return '<span class="tete" data-bouille="' + echapper(l ? l.bouille : '') + '"></span>';
  }
  function ligne(l, r) {
    return '<li data-rang="' + r + '"><span class="rang">' + r + '</span>' + tete(l)
      + '<span class="nom">' + echapper(l.pseudo) + '</span><span class="pts">' + nombre(l.score) + '</span></li>';
  }
  function ligneToi(r, points) {
    return '<li class="toi"' + (r ? ' data-rang="' + r + '"' : '') + '><span class="rang">' + (r ? rang(r) : '?') + '</span>'
      + '<span class="nom">' + tr('Toi', 'You') + '</span><span class="pts">' + (points == null ? '…' : nombre(points)) + '</span></li>';
  }
  var TITRE = tr('Les records', 'The records');
  var INSCRIRE = tr('M’inscrire', 'Sign up');

  /*
   * LES BOUILLES. Leur moteur pèse autant qu'un petit jeu : on ne le charge
   * qu'après le jeu, et une seule fois. Jusque-là, une pastille verte tient la
   * place.
   */
  var moteur = null;
  function chargerMoteur() {
    if (!moteur) {
      moteur = ['swf', 'avm', 'moteur', 'variante', 'vignette'].reduce(function (suite, nom) {
        return suite.then(function () {
          return new Promise(function (oui, non) {
            var s = doc.createElement('script');
            s.src = '/js/bouille-' + nom + '.js';
            s.onload = oui; s.onerror = non;
            doc.head.appendChild(s);
          });
        });
      }, Promise.resolve());
      moteur.catch(function () { /* les pastilles restent */ });
    }
    return moteur;
  }
  function bouilles(racine) {
    if (!racine || !pretPourBouilles) return;
    chargerMoteur().then(function () {
      [].forEach.call(racine.querySelectorAll('.tete[data-bouille]'), function (t) {
        t.innerHTML = global.FPBouilleVignette.html(t.getAttribute('data-bouille'), { fixe: true });
        t.removeAttribute('data-bouille');
      });
      global.FPBouilleVignette.brancher(racine);
    }, function () { /* les pastilles restent */ });
  }

  // ── La mise en page ──
  function creer() {
    if (hote) return;
    poserStyle();
    hote = doc.createElement('aside');
    hote.id = 'fp-vitrine';
    hote.className = 'fp-vitrine';
    hote.setAttribute('aria-label', TITRE);
    hote.addEventListener('click', function (e) {
      if (e.target.closest('.oui')) global.FPInvite.inscrire();
      else if (disposition === 'bande') ouvrirFeuille();
    });
    doc.body.appendChild(hote);
  }

  var LARGEUR_MIN = 226, LARGEUR_MAX = 320, BANDE = 92;
  // Le jeu ne cède jamais plus d'un quart de sa taille (une tablette couchée,
  // 1024 × 768, est le cas le plus serré).
  var CESSION = 0.76;
  function cadre(L, H, pivote) {
    var w = global.innerWidth, h = global.innerHeight, plein = { x: 0, y: 0, w: w, h: h };
    var debout = h > w && pivote;
    var l = debout ? H : L, t = debout ? L : H;
    var s0 = Math.min(w / l, h / t);
    var voulue = '', place = plein, largeur = 0, marge = 0;
    if (records && h > w) {
      if (!etat.partie && Math.min(w / l, (h - BANDE) / t) >= s0 * CESSION) {
        voulue = 'bande';
        place = { x: 0, y: BANDE, w: w, h: h - BANDE };
      }
    } else if (records && h >= 260) {
      largeur = Math.max(LARGEUR_MIN, Math.min(LARGEUR_MAX, Math.floor(w - l * s0) - 12));
      if (Math.min((w - largeur - 12) / l, h / t) >= s0 * CESSION) {
        voulue = 'cote';
        // Sur un écran très large, on centre le jeu ET la vitrine, côte à côte.
        var reste = w - largeur - 12;
        marge = Math.max(0, Math.floor((reste - l * Math.min(reste / l, h / t)) / 2));
        place = { x: marge, y: 0, w: reste - 2 * marge, h: h };
      }
    }
    poser(voulue, largeur, h, marge);
    return place;
  }

  var posee = '';
  function poser(voulue, largeur, h, marge) {
    disposition = voulue;
    if (!voulue) { if (hote) hote.style.display = 'none'; posee = ''; return; }
    creer();
    // En côté : autant de lignes que la hauteur en tient, dix au plus.
    var libre = h - 16 - 22 - 24 - (etat.partie ? 6 : 70) - 34;
    var n = Math.max(3, Math.min(10, records.top.length, Math.floor(libre / 21)));
    // La hauteur d'une ligne fait la taille de la bouille : dans une vitrine
    // étroite, on la borne pour laisser le pseudo entier.
    var haut = Math.max(20, Math.min(46, Math.round(largeur / 7), Math.floor(libre / Math.min(n + 1, 11))));
    var signature = [voulue, voulue === 'cote' ? n : 3].join(' ');
    hote.style.display = '';
    if (signature !== posee) {
      posee = signature;
      if (voulue === 'cote') {
        hote.innerHTML = '<h2>' + TITRE + '</h2><ol>'
          + records.top.slice(0, n).map(function (l, i) { return ligne(l, i + 1); }).join('')
          + '</ol><ol class="pied"></ol>'
          + '<p class="appel">' + tr('Et toi ? C’est gratuit.', 'What about you? It’s free.') + '</p>'
          + '<button type="button" class="oui">' + INSCRIRE + '</button>';
      } else {
        hote.innerHTML = '<div class="haut"><h2>' + TITRE + '</h2><button type="button" class="non">' + tr('Top 10', 'Top 10') + '</button></div><ol>'
          + records.top.slice(0, 3).map(function (l, i) {
            return '<li data-rang="' + (i + 1) + '"><span class="rang">' + (i + 1) + '</span>' + tete(l)
              + '<span class="qui"><span>' + echapper(l.pseudo) + '</span><span class="pts">' + nombre(l.score) + '</span></span></li>';
          }).join('') + '</ol>';
      }
      bouilles(hote);
    }
    hote.className = 'fp-vitrine ' + voulue + (etat.partie ? ' partie' : '');
    if (voulue === 'cote') {
      hote.style.setProperty('--ligne', haut + 'px');
      hote.style.cssText += ';left:auto;right:' + (6 + marge) + 'px;top:50%;bottom:auto;height:auto;width:' + largeur + 'px;transform:translateY(-50%)';
    } else {
      hote.style.cssText += ';left:0;right:0;top:0;bottom:auto;transform:none;width:auto;height:' + BANDE + 'px';
    }
    majToi();
  }

  function majToi() {
    var pied = hote && hote.querySelector('.pied');
    if (!pied) return;
    var p = etat.partie ? etat.points : null;
    pied.innerHTML = ligneToi(p > 0 ? placeDe(p) : 0, p);
  }

  function ouvrirFeuille() {
    if (feuille) return;
    feuille = doc.createElement('div');
    feuille.id = 'fp-vitrine-feuille';
    feuille.className = 'fp-vitrine';
    feuille.setAttribute('role', 'dialog');
    feuille.setAttribute('aria-modal', 'true');
    feuille.setAttribute('aria-label', TITRE);
    feuille.innerHTML = '<div class="carte"><h2>' + TITRE + '</h2><ol>'
      + records.top.map(function (l, i) { return ligne(l, i + 1); }).join('') + '</ol>'
      + '<p>' + tr('Ton nom ici ? L’inscription est gratuite.', 'Your name here? Signing up is free.') + '</p>'
      + '<div class="boutons"><button type="button" class="non">' + tr('Jouer', 'Play') + '</button>'
      + '<button type="button" class="oui">' + INSCRIRE + '</button></div></div>';
    feuille.addEventListener('click', function (e) {
      if (e.target.closest('.oui')) global.FPInvite.inscrire();
      else if (e.target === feuille || e.target.closest('.non')) fermerFeuille();
    });
    doc.body.appendChild(feuille);
    bouilles(feuille);
    feuille.querySelector('.non').focus();
  }
  function fermerFeuille() {
    if (feuille && feuille.parentNode) feuille.parentNode.removeChild(feuille);
    feuille = null;
  }
  global.addEventListener('keydown', function (e) {
    if (!feuille || e.key !== 'Escape') return;
    e.stopImmediatePropagation();
    fermerFeuille();
  }, true);

  function suivre(e) {
    if (!records) return;
    var partie = !!e.partie, points = e.points == null ? null : Number(e.points);
    if (partie === etat.partie && points === etat.points) return;
    var change = partie !== etat.partie;
    etat = { partie: partie, points: points };
    if (change) { if (partie) fermerFeuille(); if (rappel) rappel(); } else majToi();
  }

  /*
   * LE BILAN, au panneau de fin. On dit la place, et la marche suivante quand
   * elle est à portée (six dixièmes du chemin) : annoncer « plus que 200 000
   * points » à quelqu'un qui en a fait 3 000 décourage, on s'en tient alors à
   * sa place. La dernière place,
   * on ne la dit pas.
   */
  function bilan(points) {
    if (!records || !(points > 0)) return null;
    var top = records.top, total = records.scores.length + 1, place = placeDe(points);
    var phrase = '', lignes = '';
    if (place <= 10) {
      phrase = tr('Avec ce score, tu entrerais dans le top 10 !', 'With this score, you’d make the top 10!');
      var avec = top.map(function (l) { return { l: l }; });
      avec.splice(place - 1, 0, { toi: true });
      var de = Math.max(0, Math.min(place - 3, avec.length - 5));
      lignes = avec.slice(de, de + 5).map(function (x, i) {
        var r = de + i + 1;
        return x.toi ? ligneToi(r, points) : ligne(x.l, r);
      }).join('');
    } else {
      var dixieme = top[top.length - 1].score, manque = dixieme - points + 1;
      if (points >= dixieme * 0.6) {
        phrase = tr('Plus que ' + nombre(manque) + ' points pour entrer dans le top 10 !', 'Only ' + nombre(manque) + ' points to make the top 10!');
      } else if (place < total) {
        phrase = tr('Avec ce score, tu serais ' + rang(place) + ' sur ' + nombre(total) + '.', 'With this score, you’d be ' + rang(place) + ' of ' + nombre(total) + '.');
      }
      lignes = top.slice(0, 3).map(function (l, i) { return ligne(l, i + 1); }).join('')
        + '<li class="suite">···</li>' + ligneToi(place < total ? place : 0, points);
    }
    poserStyle();
    return {
      score: nombre(points),   // écrit comme dans la liste, juste en dessous
      html: '<div class="fp-vitrine fpi-rang" style="--ligne:28px">' + (phrase ? '<p class="fpi-place">' + echapper(phrase) + '</p>' : '') + '<ol>' + lignes + '</ol></div>',
      brancher: bouilles,
    };
  }

  global.FPVitrine = {
    surChangement: function (cb) { rappel = cb; },
    cadre: function (L, H, pivote) {
      return actif ? cadre(L, H, pivote) : { x: 0, y: 0, w: global.innerWidth, h: global.innerHeight };
    },
    suivre: suivre,
    jeuPret: function () { pretPourBouilles = true; bouilles(hote); },
    bilan: bilan,
  };

  if (!actif) return;
  global.fetch('/api/vitrine/records?jeu=' + encodeURIComponent(jeu))
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (j) {
      // Moins de trois records : une vitrine vide n'incite personne.
      if (!j || !j.ok || !j.top || j.top.length < 3) return;
      records = j;
      if (rappel) rappel();
    })
    .catch(function () { /* pas de vitrine */ });
})(window);
