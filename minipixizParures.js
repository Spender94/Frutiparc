'use strict';
/*
 * LA GARDE-ROBE DES FÉES, CÔTÉ SERVEUR (Mini-Pixiz, slot 2).
 *
 * Les parures trouvées en forêt (public/minipixiz/accessoires.js) ont leur
 * propre tiroir : la fiche du joueur (slot 0) est partagée avec le jeu du
 * bureau, qui la réécrit selon son gabarit de 2006.
 *
 * Deux règles ici, que le client ne peut pas contourner par maladresse :
 *
 *   · CE QUI EST TROUVÉ NE SE PERD PLUS. Deux onglets, un téléphone resté
 *     ouvert depuis la veille : chacun écrit ce qu'IL connaît. On réunit donc
 *     les trouvailles, on n'en retire jamais ; seul « qui porte quoi » est
 *     celui du dernier qui parle.
 *   · RIEN D'INCONNU N'ENTRE. Seules les parures du catalogue, portées par une
 *     seule fée — la même remise d'aplomb que dans le jeu (normaliser).
 */
const Parures = require('./public/minipixiz/accessoires.js');

const lire = (brut) => {
  if (!brut) return null;
  try { return JSON.parse(brut); } catch { return null; }
};

/**
 * @param {string|null} avant  ce que le serveur gardait
 * @param {string} recu        ce que le jeu envoie
 * @returns {string|null} ce qu'il faut garder — null si l'envoi est illisible
 */
function reunir(avant, recu) {
  const neuf = lire(recu);
  if (!neuf || typeof neuf !== 'object' || Array.isArray(neuf)) return null;
  const vieux = Parures.normaliser(lire(avant));
  const n = Parures.normaliser(neuf);
  const portes = Object.assign({}, n.portes);
  // Une trouvaille que cet onglet-ci ne connaît pas garde sa porteuse.
  const prises = new Set(Object.values(portes));
  for (const t of vieux.trouves) {
    const q = vieux.portes[t];
    if (!n.trouves.includes(t) && q && !prises.has(q)) { portes[t] = q; prises.add(q); }
  }
  return JSON.stringify(Parures.normaliser({ trouves: vieux.trouves.concat(n.trouves), portes }));
}

/** Offrir une parure (l'admin) : la même garde-robe, avec elle — ou null si on ne la connaît pas. */
function offrir(avant, type) {
  if (!Parures.info(type)) return null;
  const v = Parures.normaliser(lire(avant));
  return JSON.stringify(Parures.normaliser({ trouves: v.trouves.concat(Number(type)), portes: v.portes }));
}

/** La garde-robe en clair, pour la fiche de l'admin. */
function resume(brut) {
  const v = Parures.normaliser(lire(brut));
  return v.trouves.map((t) => ({ id: t, nom: Parures.info(t).nom,
    portee: v.portes[t] ? v.portes[t].split('|')[0] : null }));
}

/*
 * LES PICTOS : un par parure, donné à la trouvaille. Ils ne sont pas de l'album
 * de 2006 (162 cases) et ne comptent donc pas dans la consécration — trouver
 * une couronne rare ne doit ni remplacer un picto d'époque, ni repousser les
 * cent pour cent de ceux qui y sont.
 */
const PICTOS = Parures.CATALOGUE.map((a) => ({
  type: a.type, item: '$pixiz_acc' + a.type, nom: a.nom, image: `public/minipixiz/pictos/${a.cle}.png` }));
const estPicto = (item) => PICTOS.some((p) => p.item === item);
/** Les pictos que vaut une garde-robe. */
function pictosDe(brut) {
  const { trouves } = Parures.normaliser(lire(brut));
  return PICTOS.filter((p) => trouves.includes(p.type));
}

const catalogue = () => Parures.CATALOGUE.map((a) => ({ id: a.type, nom: a.nom }));

module.exports = { reunir, offrir, resume, catalogue, PICTOS, estPicto, pictosDe, estParure: Parures.estAccessoire };
