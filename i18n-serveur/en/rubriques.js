'use strict';
/*
 * DICTIONNAIRE ANGLAIS DU SERVEUR — LES RUBRIQUES DU FORUM : les noms des
 * catégories et des rubriques à AFFICHER (`rubriques.<nom sans accents ni
 * espaces>`, le `libelle` de /api/forum/index), et les descriptions des
 * rubriques livrées avec le code (`rubriques.desc.<nom>`, FORUM_DEFAULT_STRUCTURE).
 * Le NOM français reste la clé de la rubrique ; une description retouchée dans
 * l'admin n'est plus celle que l'on traduit, elle reste telle quelle.
 */
module.exports = {
  // ── Les catégories ──
  'rubriques.gestiondusite': 'Site management',
  'rubriques.laviefrutiz': 'Frutiz life',

  // ── Les rubriques ──
  'rubriques.animateur': 'Animators',
  'rubriques.moderationanimation': 'Moderation-Animation',
  'rubriques.annonces': 'Announcements',
  'rubriques.animationsofficielles': 'Official events',
  'rubriques.animationsfrutiz': 'Frutiz events',
  'rubriques.jeuxfrutiparc': 'Frutiparc games',
  'rubriques.jeuxvideos': 'Video games',
  'rubriques.creationslitteraires': 'Writing',
  'rubriques.creationsgraphiques': 'Artwork',
  'rubriques.musique': 'Music',
  'rubriques.vienonfrutiz': 'Non-Frutiz life',

  // ── Leurs descriptions ──
  'rubriques.desc.animateur': 'Animation, its general principles, its latest news, ...',
  'rubriques.desc.moderationanimation': 'Ho! It rhymes! (in French)',
  'rubriques.admindev': 'Admin / Dev',
  'rubriques.desc.admindev': 'The Devs’ corner: the site, its projects, its bugs.',
  'rubriques.desc.annonces': 'The official announcements of the Frutiparc team',
  'rubriques.desc.animationsofficielles': 'Announcements of upcoming events organised by the animators',
  'rubriques.desc.animationsfrutiz': 'Announcements of upcoming events organised by frutiz',
  'rubriques.desc.jeuxfrutiparc': 'The Frutiparc games: talk about them!',
  'rubriques.desc.frutiz': 'To talk about the life of the Frutiz, the people of Frutiparc!',
  'rubriques.desc.clans': 'All the Frutiparc clans.',
  'rubriques.desc.jeuxvideos': 'To talk about your passion: video games ;)',
  'rubriques.desc.creationslitteraires': 'For all your poems, texts and stories straight out of your imagination: get writing!',
  'rubriques.desc.creationsgraphiques': 'For all your drawings, edits and doodles straight out of your imagination: get drawing!',
  'rubriques.desc.musique': 'Because music is your passion, because you want to share it with your frutiz friends...',
  'rubriques.desc.vienonfrutiz': 'To talk about life... outside Frutiparc. Yes, it does exist!',
};
