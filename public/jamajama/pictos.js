/*
 * JamaJama — LA PAGE DES PICTOS : où en est le joueur, picto par picto.
 *
 * L'article « Progression » du menu, à la demande des joueurs : rien ne disait
 * ce qui avançait — ni ce qui ne comptait pas. La fenêtre est celle de l'aide
 * (jama_gui_BigHelp), et le contenu du vrai HTML posé dedans, comme elle.
 *
 * Tout vient du serveur (/api/jamajama/pictos, jamaPictos.js) : lui seul
 * compte, au rejeu des parties finies.
 */
'use strict';

(function () {
  const R = window.JamaRegles;
  const Rendu = window.JamaRendu;
  const Ecrans = window.JamaEcrans;
  const { Consts } = R;
  const T = window.T || ((cle, fr, p) => fr.replace(/\{(\w+)\}/g, (_, k) => p[k]));
  const dans = (r, x, y) => r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  const txt = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const nombre = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');

  /** Les pictos à obtenir, le plus avancé d'abord ; puis ceux qu'on a. */
  function ranger(pictos) {
    const part = (p) => p.actuel / (p.cible || 1);
    return {
      aFaire: pictos.filter((p) => !p.acquis).sort((a, b) => part(b) - part(a) || a.n - b.n),
      obtenus: pictos.filter((p) => p.acquis).sort((a, b) => a.n - b.n),
    };
  }

  // Ce que la condition ne dit pas, pour les deux pictos où l'on se fait avoir.
  const PRECISIONS = {
    8: () => T('jamajama.pictos.note8', 'Dix niveaux différents : refaire le même ne compte pas.'),
    18: () => T('jamajama.pictos.note18', 'Perdre sur l’un d’eux remet la série à zéro.'),
  };

  function ligne(p) {
    const image = '/games/poulpi/titems/jama' + String(p.n).padStart(2, '0') + '.png';
    let suite = '';
    if (!p.acquis) {
      if (p.cible > 1) {
        const pc = Math.min(100, Math.floor(100 * p.actuel / p.cible));
        suite += '<div class="avance"><span class="barre"><i style="width:' + pc + '%"></i></span><b>'
          + nombre(p.actuel) + ' / ' + nombre(p.cible) + '</b></div>';
      }
      if (PRECISIONS[p.n]) suite += '<div class="note">' + txt(PRECISIONS[p.n]()) + '</div>';
      if (p.restants && p.restants.length) {
        suite += '<details><summary>' + txt(T('jamajama.pictos.restants', 'Niveaux qui manquent : {n}', { n: p.restants.length }))
          + '</summary><ul>' + p.restants.map((t) => '<li>' + txt(t) + '</li>').join('') + '</ul></details>';
      }
    }
    return '<li class="picto' + (p.acquis ? ' acquis' : '') + '"><img src="' + image + '" alt="">'
      + '<div><b class="nom">' + txt(p.nom) + '</b><div>' + txt(p.quoi) + '</div>' + suite + '</div></li>';
  }

  /** Le contenu de la page, depuis la réponse du serveur (null : en attente). */
  function page(d) {
    const titre = '<h1>' + txt(T('jamajama.pictos.titre', 'Ma progression')) + '</h1>';
    if (!d) return titre + '<p>…</p>';
    if (!d.ok || !Array.isArray(d.pictos)) {
      return titre + '<p>' + txt(T('jamajama.pictos.erreur', 'Impossible de lire tes pictos. Reviens au menu et réessaie.')) + '</p>';
    }
    const { aFaire, obtenus } = ranger(d.pictos);
    const regles = [
      T('jamajama.pictos.regle1', 'Une partie compte quand elle va jusqu’au bout, gagnée ou perdue, en Tournoi ou en Aventure.'),
      T('jamajama.pictos.regle2', 'Abandonner ou recommencer en cours de route : rien n’est compté.'),
      T('jamajama.pictos.regle3', 'Refaire un niveau compte, sauf avec exactement les mêmes coups.'),
      T('jamajama.pictos.regle4', 'Les essais dans l’Édition ne comptent pas.'),
    ];
    return titre
      + '<div class="regles"><b>' + txt(T('jamajama.pictos.regles', 'Ce qui compte')) + '</b><ul>'
      + regles.map((r) => '<li>' + txt(r) + '</li>').join('') + '</ul></div>'
      + (aFaire.length ? '<h2>' + txt(T('jamajama.pictos.aObtenir', 'À obtenir ({n})', { n: aFaire.length })) + '</h2><ul class="pictos">'
        + aFaire.map(ligne).join('') + '</ul>' : '')
      + (obtenus.length ? '<h2>' + txt(T('jamajama.pictos.obtenus', 'Obtenus ({n} sur {total})', { n: obtenus.length, total: d.pictos.length }))
        + '</h2><ul class="pictos">' + obtenus.map(ligne).join('') + '</ul>' : '');
  }

  function EtatPictos(hote) {
    const boite = document.createElement('div');
    boite.className = 'jama-aide jama-pictos';
    boite.innerHTML = page(null);
    document.body.appendChild(boite);
    hote.plateforme.pictos().then((d) => { boite.innerHTML = page(d); });
    const retour = Ecrans.cadreEnfant('jama_gui_BigHelp', 1, 'btnBack');
    // Les flèches de la glissière, à droite : une page vers le haut, vers le bas.
    const haut = Ecrans.cadreEnfant('jama_gui_BigHelp', 1, 'sb.upArrow');
    const bas = Ecrans.cadreEnfant('jama_gui_BigHelp', 1, 'sb.dwArrow');
    return {
      nom: 'pictos',
      update() {
        // Dans le cadre de la fenêtre d'aide, jusqu'à la frise du bas.
        const r = hote.canvas.getBoundingClientRect(), K = hote.echelle();
        boite.style.left = (r.left + 37.5 * K) + 'px';
        boite.style.top = (r.top + 34 * K) + 'px';
        boite.style.width = 311 * K + 'px';
        boite.style.height = 314 * K + 'px';
        boite.style.fontSize = (9.5 * K) + 'px';
        const s = hote.souris;
        if (s && s.clic && dans(haut, s.x, s.y)) boite.scrollTop -= boite.clientHeight * 0.8;
        if (s && s.clic && dans(bas, s.x, s.y)) boite.scrollTop += boite.clientHeight * 0.8;
        if (hote.echap() || (s && s.clic && dans(retour, s.x, s.y))) {
          boite.remove();
          hote.passer(hote.menu());
        }
      },
      dessiner() {
        const ctx = hote.ctx;
        ctx.fillStyle = '#' + Consts.BROWN.toString(16).padStart(6, '0');
        ctx.fillRect(0, 0, Consts.WIDTH, Consts.HEIGHT);
        try {
          Rendu.dessiner(ctx, 'jama_gui_BigHelp', 1, { champs: { content: '' }, cacher: ['btnTop', 'btnPrev', 'btnNext'] });
        } catch (e) {}
      },
      quitter() { boite.remove(); },
    };
  }

  window.JamaPictos = { EtatPictos, page, ranger };
})();
