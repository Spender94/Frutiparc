# Registre des activités de traitement — Frutiparc

*Article 30 du RGPD. Un traitement par fiche. À relire à chaque changement de
fonctionnalité qui touche aux données ; la date de dernière revue est en bas.*

**Responsable du traitement :** la personne ou l'association désignée par la
variable d'environnement `RGPD_RESPONSABLE` (affichée sur
`/confidentialite`). **Contact :** `RGPD_CONTACT`.
**Délégué à la protection des données :** aucun (non requis — art. 37).

Sauf mention contraire, les personnes concernées sont **les joueurs inscrits**
(un public adulte — cf. fiche 1), les destinataires sont **le serveur du site et l'équipe
bénévole** (accès administrateur journalisé), et les mesures de sécurité sont
celles de la fiche 10.

---

## 1. Compte joueur

| | |
|---|---|
| **Finalité** | Créer et tenir un compte, permettre la connexion, retrouver un code secret oublié |
| **Base légale** | Exécution du contrat (les conditions d'utilisation du parc) ; consentement pour l'e-mail |
| **Données** | pseudo, code secret (haché bcrypt), e-mail (facultatif), date de création, dernière connexion |
| **Source** | le joueur, à l'inscription et dans ses réglages |
| **Destinataires** | serveur ; Resend (e-mail) pour le seul envoi des e-mails de récupération et d'inactivité |
| **Durée** | vie du compte ; effacement après 3 ans sans connexion (préavis 35 j par e-mail) ; sur demande, 7 j après la demande |
| **Où** | `users` (colonnes `username`, `password`, `email`, `created_at`, `last_login`, `deletion_requested_at`, `inactivity_warned_at`), `sessions`, `password_resets` |

**L'âge n'est pas collecté.** Le parc s'adresse à un public adulte (ceux qui
l'ont connu). Demander une date de naissance à tous pour repérer un mineur
serait une collecte de plus chez tout le monde, contraire à la minimisation
(art. 5-1-c) — et l'article 8 ne joue que pour un service offert *directement*
à des enfants. La règle est donc **déclarée** (écran d'inscription et politique
de confidentialité : public adulte, accord parental avant 15 ans), pas mesurée.

## 2. Fiche du joueur (profil public)

| | |
|---|---|
| **Finalité** | Se présenter aux autres joueurs |
| **Base légale** | Consentement (tous les champs sont facultatifs et modifiables) |
| **Données** | prénom, nom (et son affichage), **date de naissance**, sexe, ville, pays, région, activité, site web, commentaire, anciens pseudos déclarés, signature de forum, frutibouille |
| **Source** | le joueur |
| **Destinataires** | tous les visiteurs connectés (fiche publique). De la date de naissance, seul l'**âge** sort, et seulement à partir de 18 ans ; la date elle-même n'est jamais montrée (`bdPublic`) |
| **Durée** | vie du compte |
| **Où** | `users` (`first_name`, `last_name`, `last_name_public`, `birthday`, `gender`, `city`, `country*`, `region*`, `real_job`, `site_url`, `comment`, `anciens_pseudos`, `forum_signature`, `fbouille`) |

## 3. Données de jeu

| | |
|---|---|
| **Finalité** | Jouer : scores, classements, inventaire, progression, monnaie du jeu |
| **Base légale** | Exécution du contrat |
| **Données** | scores et classements (publics), médailles, fruticards (sauvegardes de jeu), inventaire et accessoires, pictos, kikooz et leur historique, paris en kikooz sur les tournois (mise, joueur choisi, gain ; seuls les totaux des pots sont publics) et sur les médaillés du Challenge (mise, joueur choisi, gain, et la cote des anciens paris à cote fixe ; seuls les totaux misés par joueur et les pots sont publics) ; le classement hebdomadaire des parieurs (« Prunostiqueur de la semaine » : pseudo, bénéfice net, nombre de paris, pour qui a au moins 3 paris réglés dans la semaine) est public dans le registre des paris, et le premier est annoncé sur le forum ; un « gros coup » (bénéfice d'au moins le seuil fixé par l'admin, 100 kikooz d'origine) est rendu public : pseudo du parieur, pari, mise, cote et gain, dans le registre des paris (30 jours) et dans un message de Dimitri sur le forum (Jeux Frutiparc), où le parieur est mentionné ; les parties en différé de Grapiz et Frutibandas (les deux joueurs, la salle, le trait, l'échéance, l'état complet de la partie — y compris les poses cachées, que seul le serveur lit —, l'issue) ; quotas quotidiens, préférences, bureau |
| **Destinataires** | serveur ; classements publics pour les scores et médailles |
| **Durée** | vie du compte ; les archives de classement des jours passés gardent le pseudo (anonymisé à la suppression du compte) ; une partie en différé est effacée sept jours après sa fin (une invitation sans réponse, après trois jours), et avec le compte de l'un de ses joueurs |
| **Où** | `scores`, `challenge_score_archive`, `challenge_medals`, `fruti_slots`, `user_items`, `user_accessories`, `user_game_items`, `kikooz_log`, `kikooz_gifts`, `shop_purchases`, `shop_sales`, `tournament_*`, `swapou_ia_scores`, `parties_differees`, colonnes `xp`, `kikooz`, `fd_state`, `owned_*`, `desktop_items`, `prefs` de `users` |

## 4. Communication : salons, messages privés, courrier interne, forum

| | |
|---|---|
| **Finalité** | Permettre aux joueurs de se parler ; faire vivre les espaces publics ; les modérer |
| **Base légale** | Exécution du contrat ; intérêt légitime pour la modération (un espace sûr, notamment pour les mineurs) |
| **Données** | contenu des messages, auteur, destinataires, dates, humeur de la bouille ; carnet de contacts et liste noire |
| **Destinataires** | les autres joueurs (salons et forum : public ; MP et courrier : les destinataires) ; le staff du salon pour les journaux des 24 dernières heures |
| **Durée** | salons : 24 h ; MP et courrier : vie du compte du destinataire ; forum : conservé, l'auteur anonymisé (« compte_supprime ») à la suppression du compte |
| **Où** | `chat_history` (en base et en mémoire), `user_mails`, `forum_topics`, `forum_posts`, `forum_topic_reads`, `forum_topic_follows`, `contacts`, `blacklist`, `contact_folders` |

## 5. Modération

| | |
|---|---|
| **Finalité** | Faire respecter le règlement ; tracer les sanctions |
| **Base légale** | Intérêt légitime |
| **Données** | joueur visé, modérateur, sanction, motif (dont le mot interdit qui a déclenché une totoche automatique), date ; bannissement (jusqu'à, par, motif) |
| **Destinataires** | l'équipe de modération et l'administration |
| **Durée** | journaux de modération : 1 an ; bannissement : jusqu'à son terme |
| **Où** | `moderation_logs`, colonnes `banned_*` de `users`, `chat_banned_words` (pas de donnée personnelle) |

## 6. Lutte contre les multi-comptes (parrainage)

| | |
|---|---|
| **Finalité** | Empêcher qu'un joueur se parraine lui-même |
| **Base légale** | Intérêt légitime (l'équité du parc) |
| **Données** | adresse IP d'inscription, jeton d'appareil, pseudo du parrain, état du parrainage |
| **Destinataires** | serveur ; administration (revue des parrainages) |
| **Durée** | IP et jeton : 6 mois ; le lien de parrainage : vie du compte |
| **Où** | `users` (`register_ip`, `device_token`, `device_token_at`, `referred_by`, `referral_*`) |

## 6 bis. Lutte contre les multi-comptes (journal des connexions)

| | |
|---|---|
| **Finalité** | Repérer un même joueur derrière plusieurs pseudos (classements, tournois, kikooz) ; aux paris, traiter un compte du même appareil comme soi-même (pas de pari sur un match où il joue, cote du Challenge plafonnée à ×3) |
| **Base légale** | Intérêt légitime (l'équité du parc) |
| **Données** | jour, adresse IP retenue par le serveur, chaîne `X-Forwarded-For` brute, adresse de la socket, jeton d'appareil (`fp_device`, tiré au hasard), navigateur (User-Agent), origine (connexion, inscription, reprise), nombre de connexions du jour |
| **Destinataires** | serveur ; administrateur (clé maître seule), onglet « Comptes liés » |
| **Durée** | 6 mois (`RGPD_IP_JOURS`), purge par `rgpdBalayage()` |
| **Où** | `connexions` ; exporté (`connexions`), effacé à la suppression du compte, suivi au renommage |
| **Décision automatisée** | aucune : le rapprochement propose des groupes, l'administrateur tranche |

## 6 ter. Vérification des scores de Swapou Challenge

| | |
|---|---|
| **Finalité** | S'assurer qu'un score est réel, en rejouant la partie sur le serveur avant de le classer ; compter les combos (et donner leurs pictos) d'après les parties rejouées |
| **Base légale** | Intérêt légitime (l'équité des classements, des tournois et des pictos) |
| **Données** | numéro et graine de la partie, coups joués et temps de réflexion de chacun, score déclaré et score rejoué, verdict, durée déclarée et durée mesurée par le serveur, temps de jeu minimal, combos de la partie, rythme (médiane, régularité), accord avec l'IA du jeu (calculé à la demande) ; par joueur, les compteurs de combos vérifiés et ceux hérités de la fiche |
| **Destinataires** | serveur ; administrateur (clé maître seule), onglet « Swapou vérifié » ; un refus est aussi noté au registre des alertes (§ anti-triche) |
| **Durée** | parties : 6 mois (`RGPD_IP_JOURS`) ; une graine jamais jouée : 2 jours ; compteurs de combos : le temps du compte |
| **Où** | `swapou_parties`, `swapou_combos` ; exportés, effacés à la suppression du compte, suivis au renommage |
| **Décision automatisée** | oui, sur le classement seulement : un score dont la partie n'est pas rejouée conforme (graine donnée au joueur, rendue une fois, sans l'IA, dans un temps possible) n'est pas classé, et ses combos ne comptent pas. Le joueur en est averti (message neutre) ; l'administrateur revoit chaque refus et peut classer la partie à la main. Rien n'est décidé sur le compte lui-même |

## 6 quater. Vérification des scores de Mini-Pixiz (Arbre creux) et de Mini-Fever

| | |
|---|---|
| **Finalité** | Ne classer au challenge du jour que des parties réellement jouées, en les rejouant sur le serveur |
| **Base légale** | Intérêt légitime (l'équité des classements) |
| **Données** | numéro, graine et palier de la partie, journal de ce que le jeu a reçu (pas de temps, commandes, position du pointeur dans l'aire de jeu), score déclaré et score rejoué, verdict et sa raison, indices (pauses, cadence, rythme des commandes), durée réelle et temps de jeu ; les **battements** de la partie (toutes les deux secondes : l'heure d'arrivée au serveur, le nombre de pas joués, en pause ou non) et ce qu'on en tire (le jeu suit-il l'horloge du serveur) — en mémoire pendant la partie, puis gardés avec elle ; les scores refusés (envoyés sans partie) et les records d'arbre du bureau, notés sans journal |
| **Destinataires** | serveur ; administrateur (clé maître seule), onglet « Portages vérifiés » |
| **Durée** | 6 mois (`RGPD_IP_JOURS`), purge par `rgpdBalayage()` ; un jeton jamais rendu : 2 jours |
| **Où** | `parties_verifiees` ; exporté (`parties_verifiees`, sans le journal), effacé à la suppression du compte, suivi au renommage |
| **Décision automatisée** | sur le classement seulement : une partie qui ne se rejoue pas comme déclaré (ou rendue sans jeton, sur une horloge impossible, ou dont les battements montrent un jeu ralenti ou n'arrivent pas) n'entre pas au challenge du jour. Aucune sur le compte (ni sanction, ni bannissement) ; l'administrateur relit chaque partie écartée et peut la classer à la main |

## 7. Notifications push

| | |
|---|---|
| **Finalité** | Prévenir le joueur (courrier, MP, événements, défis, parties en différé : « X a joué ! À ton tour », invitation, rappel la veille de l'échéance, issue) quand il n'est pas devant l'écran |
| **Base légale** | Consentement (bouton « Activer les notifications » ; « Couper » le retire) |
| **Données** | adresse d'envoi chiffrée fournie par le navigateur, clés de chiffrement, navigateur, date |
| **Destinataires** | le service de push du navigateur (Google, Apple, Mozilla) — qui ne peut pas lire le contenu |
| **Durée** | jusqu'au retrait, ou jusqu'à ce que l'adresse ne réponde plus |
| **Où** | `push_subscriptions` |

## 8. Journaux techniques

| | |
|---|---|
| **Finalité** | Fonctionnement, dépannage, sécurité |
| **Base légale** | Intérêt légitime |
| **Données** | journaux du serveur (pseudo, adresse IP des tentatives d'inscription et des connexions admin, erreurs) |
| **Destinataires** | l'hébergeur ; l'équipe |
| **Durée** | celle de l'hébergeur (quelques semaines) |
| **Où** | la sortie standard du serveur, chez l'hébergeur |

## 9. Blindtest (YouTube)

| | |
|---|---|
| **Finalité** | Jouer un extrait musical dans un salon |
| **Base légale** | Consentement (le lecteur n'est chargé qu'au clic sur « Écouter » ; « Couper » retire le lecteur et le consentement) |
| **Données** | adresse IP du joueur, transmise à YouTube le temps de l'extrait ; aucune donnée conservée par le site |
| **Destinataires** | YouTube (`youtube-nocookie.com`, sans cookie publicitaire) |
| **Durée** | la durée de l'extrait |
| **Où** | nulle part sur le serveur |

## 9 bis. Mesure d'audience de la vitrine (Google Analytics)

| | |
|---|---|
| **Finalité** | Savoir comment les visiteurs découvrent le parc et quels jeux ils essaient |
| **Base légale** | Consentement (bandeau ; rien n'est chargé avant « Accepter » ; retrait sur `/confidentialite#mesure`) |
| **Personnes** | visiteurs de l'accueil et des jeux en mode invité — jamais l'appli, le forum ni un jeu connecté |
| **Données** | pages vues, provenance, type d'appareil, adresse IP (d'où le pays), identifiant de cookie `_ga` |
| **Destinataires** | Google (Tag Manager, conteneur `GTM-K9P8B639`, et Analytics) ; signaux publicitaires refusés |
| **Durée** | choix : 6 mois ; cookies : 2 ans au plus, effacés au refus ; données chez Google : 14 mois au plus (à régler dans Analytics) |
| **Où** | nulle part sur le serveur ; le choix dans `localStorage.fp_mesure` |

## 10. Mesures de sécurité (communes)

- Transport chiffré (HTTPS) ; codes secrets hachés (bcrypt) ; jetons de
  réinitialisation hachés et limités à une heure.
- Accès administrateur par clé ou rôle, journalisé, limité par adresse IP en
  cas d'échecs répétés.
- Base de données chez l'hébergeur, dans l'Union européenne, sauvegardée par
  lui.
- Minimisation : inscription à trois champs (dont un facultatif) et sans âge,
  fiche entièrement facultative, date de naissance jamais montrée, âge jamais
  montré en dessous de 18 ans.
- Purges automatiques des durées ci-dessus (`rgpdBalayage`, toutes les heures).
- Export et suppression de compte en libre-service (`/api/light/mes-donnees`,
  `/api/light/compte/suppression`).

---

## Transferts hors Union européenne

| Destinataire | Pays | Garantie |
|---|---|---|
| Resend (e-mails) | États-Unis | Clauses contractuelles types de la Commission européenne (dans les conditions de Resend) |
| Google / Apple / Mozilla (push) | États-Unis | Clauses contractuelles types ; le contenu est chiffré de bout en bout |
| YouTube (blindtest) | États-Unis | Consentement explicite du joueur, au clic |
| Google Analytics / Tag Manager (vitrine) | États-Unis | Cadre UE–États-Unis de protection des données ; à défaut, clauses contractuelles types |

L'hébergeur doit être configuré dans une région européenne (Render :
Frankfurt). À vérifier à chaque changement d'hébergement.

---

*Dernière revue : décembre 2026.*
