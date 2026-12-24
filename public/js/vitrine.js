/*
 * FPVitrine — LES RECORDS DANS LE JEU, POUR UN VISITEUR SANS COMPTE.
 *
 * Quelqu'un arrive d'une publicité et joue sans s'inscrire. Pour lui donner
 * envie d'entrer au classement, on lui montre qui le tient (rang, bouille,
 * pseudo, score) et où il en serait lui-même. Quatre formes, que la page du jeu
 * choisit selon la place qu'elle a (`poser`) :
 *
 *   'cote'    le top 10 et une ligne « Toi » qui monte pendant la partie ;
 *   'bande'   les trois premiers, et le top 10 en grand si l'on touche ;
 *   'rival'   pendant la partie, sur un téléphone debout : le prochain à
 *             battre, et les points qui manquent. Un but toujours proche ;
 *   le bilan  dans le panneau de fin d'invite.js : « tu serais 52e sur 310 ».
 *
 * RIEN HORS DU MODE INVITÉ, et rien sans records (serveur muet, classement
 * vide) : la page garde alors toute la place pour le jeu.
 *
 * LE JEU D'ABORD. Les records arrivent pendant le chargement du jeu ; les
 * bouilles, plus lourdes (le moteur et le dessin de famille), ne se chargent
 * qu'une fois le jeu prêt. Elles sont fixes : pas d'animation à côté d'une
 * partie.
 *
 * L'HABIT. Le style d'ici est neutre, aux couleurs du parc. Un jeu qui a le sien
 * le donne dans sa propre feuille (cf. /swapou/visite.css), par-dessus.
 *
 * API, pour la page du jeu :
 *   FPVitrine.surChangement(cb)     les records sont là : se replacer
 *   FPVitrine.pret()                y a-t-il des records à montrer ?
 *   FPVitrine.poser(place)          { forme, x, y, l, t } en pixels CSS, ou null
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
  var place = null;              // la place donnée par la page (cf. poser)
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
  // Le prochain à battre : sa place, ce qui manque pour le passer, et la part
  // du chemin faite depuis la marche d'avant.
  function prochain(points) {
    var s = records.scores, r = placeDe(points);
    if (r === 1) return null;
    var cible = s[r - 2], depuis = r - 1 < s.length ? s[r - 1] : 0;
    return { place: r - 1, qui: records.top[r - 2] || null, manque: cible - points + 1,
      part: Math.max(0, Math.min(1, (points - depuis) / Math.max(1, cible + 1 - depuis))) };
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
    + '#fp-vitrine{position:fixed;z-index:15;display:flex;align-items:center;justify-content:center}'
    + '#fp-vitrine .cadre{display:flex;flex-direction:column;gap:5px;background:#fff;border:3px solid #94DB39;border-radius:14px;box-shadow:0 3px 0 rgba(44,74,15,.2)}'
    + '#fp-vitrine.cote .cadre{width:min(330px,calc(100% - 12px));padding:8px}'
    + '#fp-vitrine .appel{margin:0;min-height:15px;text-align:center;font-size:11px;color:#4f6a2c}'
    + '#fp-vitrine.cote .oui{width:100%}'
    // Couché, le pouce droit tient le téléphone juste là : pas de bouton qui
    // ferait quitter la partie.
    + '@media (pointer:coarse){#fp-vitrine.partie .oui{display:none}}'
    // En bandeau, au-dessus.
    + '#fp-vitrine.bande{cursor:pointer}'
    + '#fp-vitrine.bande .cadre{width:100%;height:100%;justify-content:center;padding:6px 8px;border-width:0 0 3px;border-radius:0}'
    + '#fp-vitrine .haut{display:flex;align-items:center;justify-content:space-between;gap:8px}'
    + '#fp-vitrine.bande h2{text-align:left}'
    + '#fp-vitrine.bande button{min-height:30px;padding:3px 12px;font-size:12px}'
    + '#fp-vitrine.bande ol{display:flex;gap:5px;--ligne:42px}'
    + '#fp-vitrine.bande li{flex:1 1 0;min-width:0;gap:4px;padding:0 4px 0 2px;background:#F3FBE7}'
    + '#fp-vitrine.bande .rang{min-width:12px}'
    + '#fp-vitrine .qui{flex:1 1 0;min-width:0;font-size:11px}'
    + '#fp-vitrine .qui span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    // Le prochain à battre, pendant la partie.
    + '#fp-vitrine.rival .cadre{width:100%;padding:5px 8px;gap:3px}'
    + '#fp-vitrine.rival .ligne{display:flex;align-items:center;gap:7px;--ligne:44px}'
    + '#fp-vitrine.rival .place{flex:none;font-size:22px;font-weight:bold}'
    + '#fp-vitrine.rival .titre{font-size:11px}'
    + '#fp-vitrine.rival .but{font-weight:bold;font-size:12px}'
    + '#fp-vitrine.rival.serre .cadre{gap:2px;padding:2px 6px}'
    + '#fp-vitrine.rival.serre .ligne{--ligne:38px;line-height:1.1}'
    + '#fp-vitrine.cote.serre .rang{min-width:16px}'
    + '#fp-vitrine.cote.serre li{gap:5px;padding:0 4px 0 2px}'
    + '#fp-vitrine .jauge{display:block;height:7px;border-radius:4px;background:rgba(44,74,15,.18);overflow:hidden}'
    + '#fp-vitrine .jauge i{display:block;height:100%;width:0;border-radius:4px;background:#73B01E;transition:width .35s}'
    + '@keyframes fpv-monte{0%{transform:scale(1)}30%{transform:scale(1.35)}100%{transform:scale(1)}}'
    + '#fp-vitrine .monte{animation:fpv-monte .5s}'
    + '@media (prefers-reduced-motion:reduce){#fp-vitrine .monte{animation:none}}'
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
      else if (place && place.forme === 'bande') ouvrirFeuille();
    });
    doc.body.appendChild(hote);
  }

  var posee = '';
  function poser(p) {
    place = records && p ? p : null;
    if (!place) { if (hote) hote.style.display = 'none'; posee = ''; return; }
    creer();
    var forme = place.forme;
    // En côté : autant de lignes que la hauteur en tient, dix au plus. La
    // hauteur d'une ligne fait la taille de la bouille : dans une vitrine
    // étroite, on la borne pour laisser le pseudo entier.
    var bouton = !(etat.partie && global.matchMedia && global.matchMedia('(pointer:coarse)').matches);
    var libre = place.t - 92 - (bouton ? 44 : 0);
    var n = Math.max(3, Math.min(10, records.top.length, Math.floor(libre / 20) - 1));
    var ligneH = Math.max(18, Math.min(46, Math.round(Math.min(place.l, 330) / 7), Math.floor(libre / (n + 1))));
    var signature = forme + (forme === 'cote' ? n : '');
    hote.style.cssText = 'left:' + place.x + 'px;top:' + place.y + 'px;width:' + place.l + 'px;height:' + place.t + 'px;--ligne:' + ligneH + 'px';
    hote.className = 'fp-vitrine ' + forme + (etat.partie ? ' partie' : '')
      + (forme === 'rival' && place.t < 74 || forme === 'cote' && place.l < 270 ? ' serre' : '');
    if (signature !== posee) {
      posee = signature;
      dite = '';
      if (forme === 'cote') {
        hote.innerHTML = '<div class="cadre"><h2>' + TITRE + '</h2><ol>'
          + records.top.slice(0, n).map(function (l, i) { return ligne(l, i + 1); }).join('')
          + '</ol><ol class="pied"></ol><p class="appel"></p>'
          + '<button type="button" class="oui">' + INSCRIRE + '</button></div>';
      } else if (forme === 'bande') {
        hote.innerHTML = '<div class="cadre"><div class="haut"><h2>' + TITRE + '</h2><button type="button" class="non">top 10</button></div><ol>'
          + records.top.slice(0, 3).map(function (l, i) {
            return '<li data-rang="' + (i + 1) + '"><span class="rang">' + (i + 1) + '</span>' + tete(l)
              + '<span class="qui"><span>' + echapper(l.pseudo) + '</span><span class="pts">' + nombre(l.score) + '</span></span></li>';
          }).join('') + '</ol></div>';
      } else {
        hote.innerHTML = '<div class="cadre"><div class="ligne"></div><span class="jauge"><i></i></span></div>';
      }
      bouilles(hote);
    }
    majToi();
  }

  // Ce qui change avec le score. On ne réécrit que ce qui a changé : la partie
  // tourne à côté.
  var dite = '', rangDit = 0;
  function majToi() {
    if (!place || !hote) return;
    var p = etat.partie ? etat.points : null, r = p > 0 ? placeDe(p) : 0, but = r ? prochain(p) : null;
    var pied = hote.querySelector('.pied'), monte = r && rangDit && r < rangDit;
    rangDit = r;
    if (pied) {
      pied.innerHTML = ligneToi(r, p);
      if (monte) pied.firstChild.classList.add('monte');
      hote.querySelector('.appel').textContent = but
        ? tr('encore ' + nombre(but.manque) + ' points pour être ' + rang(but.place), nombre(but.manque) + ' more points to be ' + rang(but.place))
        : r === 1 ? tr('tu les bats tous !', 'you beat them all!') : tr('Et toi\u00a0? C’est gratuit.', 'What about you? It’s free.');
    }
    var l = hote.querySelector('.rival .ligne, .ligne');
    if (!l) return;
    // Une ligne par marche : la bouille et le nom du rival quand il est dans le
    // top 10, sa propre place sinon.
    var cle = but ? 'r' + r : r === 1 ? 'premier' : 'record';
    if (cle !== dite) {
      dite = cle;
      // Dernier : on ne le dit pas, on montre la première marche.
      var qui = but ? but.qui : records.top[0], dernier = r > records.scores.length;
      l.innerHTML = (qui ? tete(qui) : dernier ? '' : '<span class="place">' + rang(r) + '</span>')
        + '<span class="qui"><span class="titre">' + (but && qui ? tr('À battre : ', 'Beat: ') + rang(but.place) : but ? (dernier ? tr('Au classement', 'In the rankings') : tr('Ta place', 'Your rank'))
          : r === 1 ? tr('Tu es 1er !', 'You’re 1st!') : tr('Le record', 'The record')) + '</span>'
        + (qui ? '<span class="nom">' + echapper(r === 1 ? tr('devant ', 'ahead of ') + records.top[0].pseudo : qui.pseudo) + '</span>' : '')
        + '<span class="but"></span></span>';
      if (monte) l.classList.add('monte');
      bouilles(l);
    }
    l.querySelector('.but').textContent = but
      ? (but.qui ? tr('encore ' + nombre(but.manque) + ' pts', nombre(but.manque) + ' pts to go') : tr(rang(but.place) + ' dans ' + nombre(but.manque) + ' pts', rang(but.place) + ' in ' + nombre(but.manque) + ' pts'))
      : r === 1 ? '' : nombre(records.top[0].score);
    hote.querySelector('.jauge i').style.width = (but ? Math.round(but.part * 100) : r === 1 ? 100 : 0) + '%';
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
    if (partie) fermerFeuille();
    if (change && place) poser(place); else majToi();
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
      phrase = tr('Avec ce score, tu entrerais dans le top\u00a010\u00a0!', 'With this score, you’d make the top 10!');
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
        phrase = tr('Plus que ' + nombre(manque) + ' points pour entrer dans le top\u00a010\u00a0!', 'Only ' + nombre(manque) + ' points to make the top 10!');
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
    pret: function () { return !!records; },
    poser: poser,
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
