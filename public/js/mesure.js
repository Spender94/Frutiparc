/*
 * FPMesure — LA MESURE D'AUDIENCE (Google Tag Manager), SI LE VISITEUR DIT OUI.
 *
 * À quoi elle sert : savoir d'où viennent les visiteurs (une vidéo, une
 * publicité, un lien) et s'ils essaient un jeu. Elle vit donc sur la VITRINE du
 * parc, et là seulement :
 *   · l'accueil (login-bis.html) ;
 *   · les jeux ouverts en mode invité (?invite=1), où mène une publicité.
 *
 * JAMAIS DANS LE PARC LUI-MÊME. Un conteneur Tag Manager exécute sur la page ce
 * que son propriétaire y met, et transmet l'adresse de la page à Google. Sur
 * /light, au forum ou dans un jeu connecté, cela toucherait aux conversations
 * et aux jetons de session (`?sid=…`). Ne pas charger ce script là-bas.
 *
 * RIEN AVANT L'ACCORD. Google Analytics dépose des cookies : la loi veut un oui
 * préalable, et un refus aussi simple que l'accord. Tant que le visiteur n'a pas
 * accepté, aucune requête ne part vers Google — pas même le conteneur. Les deux
 * boutons du bandeau ont la même taille et la même couleur, exprès. Le choix
 * tient six mois, et se change sur /confidentialite#mesure.
 *
 * LES CAS OÙ L'ON NE MESURE PAS, ni ne demande :
 *   · hors des adresses publiques du parc (développement, tests) ;
 *   · dans un cadre : l'accueil ouvre les jeux dans un iframe, la visite serait
 *     comptée deux fois ;
 *   · dans l'appli installée (Play Store, écran d'accueil) : elle est annoncée
 *     sans mesure ;
 *   · si l'adresse, ou celle d'où l'on vient, porte un jeton ou un pseudo.
 *
 * L'EXTRAIT EST CELUI DE TAG MANAGER, pas celui de gtag.js : c'est l'événement
 * `gtm.js`, poussé avant le chargement, qui déclenche « Toutes les pages ».
 * Sans lui le conteneur se charge et ne mesure rien.
 *
 * Sur la politique de confidentialité, `data-choix-seul` : la page montre et
 * change le choix, sans bandeau et sans mesure.
 */
(function (global) {
  'use strict';
  var CONTENEUR = 'GTM-K9P8B639';
  // Les adresses du parc, comme HOTES_DU_PARC dans light.html.
  var HOTES = ['frutiparc-revival.com', 'www.frutiparc-revival.com', 'frutiparc-1.onrender.com'];
  var CLE = 'fp_mesure';
  var DUREE = 182 * 24 * 3600 * 1000;
  var PRIVE = /[?&#](sid|token|jeton|parrain)=/i;

  var doc = global.document;
  var choixSeul = !!(doc.currentScript && doc.currentScript.hasAttribute('data-choix-seul'));
  var charge = false;
  var bandeau = null;

  /*
   * LA LANGUE. Le module porte son anglais lui-même, comme invite.js : la
   * politique de confidentialité n'a pas FPI18n, et le bandeau ne doit dépendre
   * d'aucun dictionnaire.
   */
  var anglais = (global.FPI18n ? global.FPI18n.langue : doc.documentElement.lang) === 'en';
  function tr(fr, en) { return anglais ? en : fr; }

  // ── Le choix, sur l'appareil ──
  function lire() {
    try {
      var c = JSON.parse(global.localStorage.getItem(CLE) || 'null');
      if (c && (c.choix === 'oui' || c.choix === 'non') && Date.now() - c.le < DUREE) return c.choix;
    } catch (e) { /* pas de stockage, ou une valeur abîmée : pas de choix */ }
    return '';
  }

  // Google pose ses cookies sur le domaine le plus large : on les efface à tous
  // les étages (www.exemple.com, puis exemple.com).
  function effacerCookies() {
    var morceaux = global.location.hostname.split('.');
    var domaines = [''];
    for (var i = 0; i < morceaux.length - 1; i++) domaines.push('; domain=.' + morceaux.slice(i).join('.'));
    doc.cookie.split(';').forEach(function (c) {
      var nom = c.split('=')[0].trim();
      if (!/^_g(a|id|at|cl)/.test(nom)) return;
      domaines.forEach(function (d) { doc.cookie = nom + '=; path=/; max-age=0' + d; });
    });
  }

  function choisir(choix) {
    try { global.localStorage.setItem(CLE, JSON.stringify({ choix: choix, le: Date.now() })); } catch (e) { /* le choix vaut pour cette page */ }
    appliquer(choix);
  }

  function appliquer(choix) {
    fermer();
    if (choix === 'oui' && mesurable()) charger();
    if (choix === 'non') {
      if (charge) consentement('update', 'denied');
      effacerCookies();
    }
    montrerEtat(choix);
  }

  // ── Où l'on mesure ──
  function mesurable() {
    if (choixSeul || HOTES.indexOf(global.location.hostname) < 0) return false;
    try { if (global.top !== global) return false; } catch (e) { return false; }
    if (global.navigator.standalone || (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches)) return false;
    // Une page de jeu (elle a invite.js) : seulement en invité.
    if (global.FPInvite && !global.FPInvite.actif) return false;
    return !PRIVE.test(global.location.href) && !PRIVE.test(doc.referrer);
  }

  // ── Tag Manager ──
  // `arguments`, et non un tableau : c'est à cela que Google reconnaît une
  // commande de consentement.
  function commande() { global.dataLayer.push(arguments); }
  // Le oui du bandeau porte sur la mesure d'audience. La publicité reste
  // refusée : l'ouvrir demanderait de le dire au visiteur, et de changer la
  // politique de confidentialité.
  function consentement(genre, mesure) {
    commande('consent', genre, {
      analytics_storage: mesure, ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
    });
  }
  function charger() {
    if (charge) return;
    charge = true;
    global.dataLayer = global.dataLayer || [];
    consentement('default', 'granted');
    global.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    var s = doc.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtm.js?id=' + CONTENEUR;
    doc.head.appendChild(s);
  }

  // ── Le bandeau ──
  var STYLE = ''
    + '#fp-mesure{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(10px + env(safe-area-inset-bottom,0px));'
    + 'box-sizing:border-box;width:min(640px,calc(100vw - 20px));display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;'
    + 'background:#E8F8D3;color:#2C4A0F;border:2px solid #94DB39;border-radius:12px;padding:10px 12px;'
    + 'font:12px/1.4 Verdana,Geneva,sans-serif;text-align:left;box-shadow:0 4px 18px rgba(0,0,0,.3);touch-action:manipulation}'
    + '#fp-mesure p{flex:1 1 280px;margin:0}'
    + '#fp-mesure a{color:#2f6b16}'
    + '#fp-mesure div{flex:1 0 auto;display:flex;gap:8px}'
    + '#fp-mesure button{flex:1 1 0;box-sizing:border-box;min-width:96px;min-height:40px;margin:0;padding:6px 12px;cursor:pointer;'
    + 'background:#fff;color:#335511;border:2px solid #73B01E;border-radius:8px;font:bold 13px/1.2 Verdana,Geneva,sans-serif}'
    + '#fp-mesure button:hover{background:#F6FDEE}'
    + '#fp-mesure button:focus-visible{outline:3px solid #4f7d1e;outline-offset:1px}';

  function fermer() {
    if (bandeau && bandeau.parentNode) bandeau.parentNode.removeChild(bandeau);
    bandeau = null;
  }

  function demander() {
    var st = doc.createElement('style');
    st.textContent = STYLE;
    doc.head.appendChild(st);
    var b = doc.createElement('div');
    b.id = 'fp-mesure';
    b.setAttribute('role', 'region');
    b.setAttribute('aria-label', tr('Mesure d’audience', 'Audience measurement'));
    // Sur une page de jeu, au-dessus de la scène mais SOUS le panneau de fin de
    // partie d'invite.js. Sur l'accueil, sous le jeu ouvert et les feuilles du
    // téléphone (1000 et plus) : on répond avant ou après, jamais pendant.
    b.style.zIndex = global.FPInvite ? '2147482000' : '950';
    b.innerHTML = '<p>' + tr(
      'On aimerait compter les visites avec Google Analytics, pour savoir comment on découvre le parc. Cela dépose des cookies. Si tu refuses, tout marche pareil.',
      'We’d like to count visits with Google Analytics, to see how people discover the park. This sets cookies. If you decline, everything works the same.')
      + ' <a href="/confidentialite#mesure" target="_blank" rel="noopener">' + tr('En savoir plus', 'Learn more') + '</a></p>'
      + '<div><button type="button" data-mesure="non">' + tr('Refuser', 'Decline') + '</button>'
      + '<button type="button" data-mesure="oui">' + tr('Accepter', 'Accept') + '</button></div>';
    brancher(b);
    // Un jeu écoute la souris et les touches de toute la page : ce qui se passe
    // sur le bandeau ne doit pas y jouer un coup.
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'click'].forEach(function (t) {
      b.addEventListener(t, function (e) { e.stopPropagation(); }, false);
    });
    doc.body.appendChild(b);
    bandeau = b;
  }
  // Espace et Entrée sur un bouton du bandeau : à la capture, avant le jeu, qui
  // les annulerait (ce script est chargé avant ceux du jeu).
  ['keydown', 'keyup', 'keypress'].forEach(function (t) {
    global.addEventListener(t, function (e) {
      if (bandeau && bandeau.contains(e.target)) e.stopImmediatePropagation();
    }, true);
  });

  function brancher(racine) {
    [].forEach.call(racine.querySelectorAll('[data-mesure]'), function (bouton) {
      bouton.addEventListener('click', function () { choisir(bouton.getAttribute('data-mesure')); });
    });
  }

  // ── La politique de confidentialité ──
  function montrerEtat(choix) {
    var etat = doc.getElementById('mesure-etat');
    if (!etat) return;
    etat.textContent = choix === 'oui' ? tr('acceptée', 'accepted')
      : choix === 'non' ? tr('refusée', 'declined') : tr('pas encore de réponse', 'no answer yet');
  }

  function demarrer() {
    var choix = lire();
    if (choixSeul) { brancher(doc); montrerEtat(choix); return; }
    if (!mesurable()) return;
    if (choix === 'oui') charger();
    else if (!choix) demander();
  }

  // Le choix fait dans un autre onglet (la politique s'ouvre à côté) vaut ici.
  global.addEventListener('storage', function (e) {
    if (e.key === CLE && lire()) appliquer(lire());
  });

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', demarrer);
  else demarrer();
})(window);
