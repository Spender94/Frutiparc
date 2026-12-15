/*
 * MiniPixiz — LE COFFRE : les modules du jeu ne vivent plus sur `window`.
 *
 * CE QUI SE FAISAIT. Chaque fichier du jeu posait son module en global
 * (`window.MinipixizEngine`, `MinipixizLieux`, `MinipixizClient`…) pour que
 * les suivants le trouvent. Un script de page (une extension, une ligne de
 * console) y trouvait donc les CLASSES du moteur : il remplaçait
 * `Jeu.prototype.update`, récupérait la partie en cours au premier pas — la
 * grille, les pièces à venir — et écrivait les commandes à la place du
 * joueur, sans fabriquer un seul événement clavier (la garde des entrées n'y
 * voyait rien). La partie était valide, le serveur la classait.
 *
 * CE QUI SE FAIT. Ce fichier, chargé AVANT les modules, ouvre un coffre : un
 * objet que chaque module attrape à son chargement et garde pour lui
 * (`const coffre = racine.MinipixizCoffre || racine`). Les modules s'y rangent
 * et s'y cherchent. Une fois tous chargés, la page le SCELLE (`sceller`) :
 *
 *   1. le coffre quitte `window` — il n'en reste que les références que les
 *      modules ont gardées, hors d'atteinte d'un script de page ;
 *   2. les modules, leurs classes et les prototypes de ces classes sont GELÉS :
 *      une méthode du moteur ne se remplace plus ;
 *   3. sur le site, les anciens noms deviennent des PIÈGES muets
 *      (js/garde-entrees.js) : qui les lit est signalé à l'admin, et ne reçoit
 *      rien. En local (127.0.0.1, les vérifications automatisées), les noms
 *      restent lisibles et rien n'est gelé — ces vérifications posent leurs
 *      doublures sur le jeu (`__menu.lieuA = …`) ; `?gel=1` y gèle tout comme
 *      sur le site, pour éprouver le jeu gelé.
 *
 * CE QUE ÇA NE FAIT PAS, pour ne pas se raconter d'histoire : un programme
 * installé AVANT la page (une extension qui s'exécute au tout début du
 * chargement, un proxy qui réécrit les fichiers du jeu) attrape le coffre
 * comme le fait un module, ou se passe de lui. Le coffre ferme la porte aux
 * scripts qui arrivent après — la console, un favori-script, la plupart des
 * assistants. Le reste se lit au profil de jeu que le serveur tire du journal
 * (antitricheLight.js, « LA MAIN »).
 *
 * Sous Node, ce fichier n'ouvre rien : il rend ses fonctions, pour les tests.
 */
'use strict';

(function (racine) {

const NOM = 'MinipixizCoffre';

/** Gèle une classe (ou une fonction), son prototype et ceux dont elle hérite. */
function gelerFonction(f, vus) {
  while (typeof f === 'function' && f !== Function.prototype && !vus.has(f)) {
    vus.add(f);
    const p = f.prototype;
    Object.freeze(f);
    if (p && typeof p === 'object' && p !== Object.prototype) Object.freeze(p);
    f = Object.getPrototypeOf(f);
  }
}

/**
 * Gèle un module : l'objet lui-même (on n'y ajoute ni n'y remplace rien) et
 * chacune de ses fonctions et de ses classes. Ses tableaux et ses tables de
 * constantes restent tels quels — le jeu en remplit certains en jouant.
 */
function gelerModule(api, vus) {
  vus = vus || new Set();
  if (typeof api === 'function') { gelerFonction(api, vus); return api; }
  if (!api || typeof api !== 'object') return api;
  for (const k of Object.keys(api)) {
    const d = Object.getOwnPropertyDescriptor(api, k);
    if (d && typeof d.value === 'function') gelerFonction(d.value, vus);
  }
  return Object.freeze(api);
}

/** Un coffre neuf. `sceller` n'est pas énumérable : il ne passe pas pour un module. */
function ouvrir(hote) {
  const coffre = Object.create(null);
  let scelle = false;
  Object.defineProperty(coffre, 'sceller', {
    enumerable: false,
    /**
     * @param {object} [o]
     * @param {boolean} [o.local]   les noms restent lisibles sur l'hôte
     * @param {boolean} [o.geler]   faux : rien n'est gelé (en local seulement,
     *   où les vérifications automatisées posent leurs doublures sur le jeu)
     * @param {function} [o.piege]  pose un piège sous chaque nom (GardeEntrees.piege)
     * @returns {string[]} les noms rangés
     */
    value: function sceller(o) {
      const noms = Object.keys(coffre);
      if (scelle) return noms;
      scelle = true;
      try { delete hote[NOM]; } catch (e) { /* déjà parti */ }
      const local = !!(o && o.local);
      const geler = !(local && o.geler === false);
      if (geler) {
        const vus = new Set();
        for (const n of noms) gelerModule(coffre[n], vus);
      }
      Object.freeze(coffre);
      if (local) {
        for (const n of noms) {
          try { Object.defineProperty(hote, n, { value: coffre[n], writable: !geler, configurable: !geler, enumerable: false }); }
          catch (e) { /* nom déjà pris : tant pis pour l'outil */ }
        }
      } else if (o && typeof o.piege === 'function') {
        o.piege(noms.concat([NOM]));
      }
      return noms;
    },
  });
  if (hote) {
    try { Object.defineProperty(hote, NOM, { value: coffre, writable: false, configurable: true, enumerable: false }); }
    catch (e) { /* une page qui a déjà son coffre : on garde le sien */ }
  }
  return coffre;
}

const API = { ouvrir, gelerModule, NOM };

if (typeof module !== 'undefined' && module.exports) module.exports = API;
else ouvrir(racine);

})(typeof window !== 'undefined' ? window : globalThis);
