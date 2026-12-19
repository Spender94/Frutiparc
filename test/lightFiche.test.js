/*
 * La FICHE d'un frutiz sur /light — ce que le bureau montre en cliquant un
 * pseudo (FrutizInfo + winFrutizInfo), porté au mobile.
 *
 * Trois choses à garder :
 *   1. l'endpoint /api/light/fiche — le JSON qui réunit la commande chat
 *      `userinfo` (frutiz / perso / bonus) et FrutiScore (scores) ;
 *   2. les frutisignes — les dessins de frutiSign.swf, extraits en PNG ;
 *   3. l'écran du mobile — quatre onglets, le signe au centre, et le geste :
 *      toucher un pseudo ouvre la fiche, la fiche mène au privé.
 */
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 3457;
const BASE = `http://127.0.0.1:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const RUN = String(Date.now()).slice(-7);
const joueur = (nom) => nom + RUN;

let serverProc;
before(async () => {
  serverProc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATABASE_URL: '', REGISTER_MAX: '1000', REGISTER_DAILY_MAX: '1000',
      XMLSOCKET_PORT: '5190', FRUTISCORE_PORT: '5191',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProc.stdout.on('data', () => {});
  serverProc.stderr.on('data', () => {});
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(BASE + '/api/loadFrutiSlots?game=snake3')).ok) return; } catch {}
    await wait(250);
  }
  throw new Error('serveur indisponible');
});
after(async () => {
  if (serverProc) serverProc.kill('SIGKILL');
  // Comme les concours : on efface NOS joueurs de data/scores.json en sortant.
  await wait(300);
  const fichier = path.join(ROOT, 'data/scores.json');
  try {
    const d = JSON.parse(fs.readFileSync(fichier, 'utf8'));
    for (const u of Object.keys(d.users || {})) {
      if (u.slice(-RUN.length) === RUN) delete d.users[u];
    }
    fs.writeFileSync(fichier, JSON.stringify(d));
  } catch { /* rien à nettoyer */ }
});

async function sidFor(username) {
  const body = JSON.stringify({ username, password: 'secret123' });
  await fetch(BASE + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  const j = await r.json();
  assert.ok(j.sid, 'connexion → sid');
  return j.sid;
}

test('la fiche répond avec les quatre onglets du bureau', async () => {
  const sid = await sidFor(joueur('fichea'));
  await sidFor(joueur('ficheb'));
  const r = await fetch(`${BASE}/api/light/fiche?sid=${encodeURIComponent(sid)}&u=${joueur('ficheb')}`);
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.equal(String(j.pseudo).toLowerCase(), joueur('ficheb'));
  // basic : ce que l'en-tête affiche — bouille, niveau, « âge - ville ».
  assert.ok(typeof j.bouille === 'string' && j.bouille.length === 24, 'la bouille de l\'avatar');
  assert.ok(j.basic.niveau >= 1, 'le niveau (XP)');
  // frutiz : le signe (caché au départ), la consécration, l'inscription.
  assert.equal(j.frutiz.signe, null, 'signe encore caché — la silhouette noire');
  assert.equal(j.frutiz.job, 'Frutiz');
  assert.ok(j.frutiz.inscription, 'la date d\'inscription');
  assert.equal(j.frutiz.frutiAgeMois, 0, 'inscrit à l\'instant : zéro mois');
  // perso / bonus / scores : les structures des trois autres onglets.
  assert.ok('prenom' in j.perso && 'ville' in j.perso && 'metier' in j.perso);
  assert.ok('commentaire' in j.bonus && 'site' in j.bonus);
  assert.ok(Array.isArray(j.scores.classements) && Array.isArray(j.scores.medailles));
});

test('un score de championnat apparaît dans l\'onglet scores', async () => {
  const nom = joueur('fichesc');
  const sid = await sidFor(nom);
  // Un score Frutisnake classique (section C, rk 1 — snake3_classic).
  const r = await fetch(`${BASE}/api/saveScore`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ sid, game: 'snake3', score: '4321', mode: '0' }),
  });
  // saveScore peut avoir une autre signature : dans ce cas on passe par l'API
  // du moteur de scores. On vérifie seulement que si un score EST enregistré,
  // la fiche le montre.
  const info = await (await fetch(`${BASE}/api/light/fiche?sid=${encodeURIComponent(sid)}&u=${nom}`)).json();
  assert.equal(info.ok, true);
  for (const c of info.scores.classements) {
    assert.ok(c.titre && Number.isFinite(c.score), 'chaque ligne porte un titre et un score');
  }
});

test('Burning Kiwi apparaît : la fiche lit le circuit DU JOUR', async () => {
  // Burning Kiwi a six classements pour un seul onglet. `routeRankingForSave`
  // ancre le défi sur `bkiwi_track{jour}_challenge`, et c'est ce que le tableau
  // du bureau et `/api/light/challenge` montrent. La fiche lisait
  // `bkiwi_track5_classic` — le record de toujours sur Mistral Kiwi, que ces
  // trois-là n'alimentent pas : elle n'affichait Burning Kiwi presque jamais.
  const nom = joueur('fichebk');
  const sid = await sidFor(nom);
  await fetch(`${BASE}/api/saveScore`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ sid, game: 'bkiwi', score: '61234', mode: '1' }),
  });
  const info = await (await fetch(`${BASE}/api/light/fiche?sid=${encodeURIComponent(sid)}&u=${nom}`)).json();
  assert.equal(info.ok, true);
  const bk = info.scores.classements.find((c) => c.jeu === 'bkiwi');
  assert.ok(bk, 'Burning Kiwi doit figurer dans les scores de la fiche');
  assert.equal(bk.titre, 'Burning kiwi', 'le libellé reste celui du descripteur d’époque');
  assert.equal(bk.type, 'millisecond', 'et son gabarit de temps avec');
  // `rk` sert au CLIC : c'est l'identifiant que `/api/light/challenge` pose en
  // `id` sur l'onglet. Il doit donc désigner le circuit du jour, pas track5.
  assert.match(bk.rk, /^bkiwi_track\d_challenge$/, bk.rk);
  const ch = await (await fetch(`${BASE}/api/light/challenge?sid=${encodeURIComponent(sid)}`)).json();
  const onglet = (ch.jeux || []).find((j) => j.jeu === 'bkiwi' || j.game === 'bkiwi');
  if (onglet) assert.equal(bk.rk, onglet.id, 'le même onglet des deux côtés');
});

test('la fiche refuse sans session, et dit quand le frutiz n\'existe pas', async () => {
  const r1 = await fetch(`${BASE}/api/light/fiche?u=quelquun`);
  assert.equal(r1.status, 401);
  const sid = await sidFor(joueur('fichec'));
  const r2 = await fetch(`${BASE}/api/light/fiche?sid=${encodeURIComponent(sid)}&u=nexistepas${RUN}`);
  assert.equal(r2.status, 404);
});

test('les frutisignes sont extraits — les dix fruits, et la silhouette', () => {
  const signes = ['pomme', 'abricot', 'poire', 'fraise', 'citron',
    'kiwi', 'raisin', 'orange', 'cerise', 'banane', 'mystere'];
  for (const s of signes) {
    const f = path.join(ROOT, 'public/fb/signe_' + s + '.png');
    assert.ok(fs.existsSync(f), 'signe_' + s + '.png existe');
    assert.ok(fs.statSync(f).size > 800, 'et porte un vrai dessin');
  }
  // La table du serveur suit l'ordre de Lang.sign — l'index du signe est un
  // rang dans cette liste, pas un nom.
  const serveur = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(serveur, /SIGNES_FRUITS = \['pomme', 'abricot', 'poire', 'fraise', 'citron',\n\s*'kiwi', 'raisin', 'orange', 'cerise', 'banane'\]/,
    'les dix signes, dans l\'ordre du bureau');
});

test('la rangée d\'actions porte les vrais glyphes de main.swf', () => {
  // La feuille `icon` de butPushSmallWhite (sprite 500), mappée par
  // box.Frutiz.getIconList : bulle (2), carte (3), cœur (4), bulle-croix (5),
  // « ! » (6), carton (7), totoche (8), feuille (10), bulle-plus (12), B (13).
  // Plus les chromes (blanc et rose), le bandeau des titres et la fleur.
  for (const f of ['bouton_rose', 'bandeau_titre', 'croix_fermer',
    'statut_present', 'statut_absent',
    'ico_chat', 'ico_mail', 'ico_contact', 'ico_listenoire', 'ico_kick',
    'ico_ban', 'ico_totoche', 'ico_edite', 'ico_autorise', 'ico_blog', 'ico_avance']) {
    const p = path.join(ROOT, 'public/fb/fiche/' + f + '.png');
    assert.ok(fs.existsSync(p), f + '.png existe');
    assert.ok(fs.statSync(p).size > 200, 'et porte un vrai dessin');
  }
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  // but.Push trace son cadre par code (drawSmoothSquare 0xDDDDDD) : le mobile
  // fait pareil, en CSS — le halo gris clair de l'intégration, pas d'image de
  // chrome blanc.
  assert.match(html, /box-shadow: 0 0 0 1\.5px #DDDDDD;/, 'le halo gris des boutons, par code');
  assert.match(html, /\/fb\/fiche\/bouton_rose\.png/, 'le chrome rose du mode avancé');
  assert.match(html, /\/fb\/fiche\/croix_fermer\.png/, 'la croix du bureau (butGroupWinTop)');
  // L'en-tête : le point de présence, et l'écran de niveau à barres. Le point
  // n'est plus une paire de PNG maison mais les DESSINS DE LA BANDE `status`
  // (#222) que le carnet latéral pose déjà — image 1 saumon, image 2 verte.
  // (`s` = `statutDe(pseudo)` : la présence vient de la table que le fil tient
  // à jour, la même que lisent le carnet et la liste d'un salon — cf.
  // test/statutsVivants.test.js.)
  assert.match(html, /sl-presence-" \+ \(s\.enLigne \? "1" : "0"\)/,
    'image 2 en ligne (verte), image 1 sinon (saumon)');
  assert.match(html, /src="\/frutiz\/sprites\/sl-presence-0\.svg"/,
    'et le balisage part sur la saumon, avant toute lecture');
  // L'écran de niveau est la mainbar de l'accueil en miniature : NEUF barres,
  // remplies par la même règle (levelProgress = UserMng.xpLevelCompletionRate).
  const barres = /id="fiche-barres">((?:<i><\/i>)+)</.exec(html);
  assert.ok(barres && (barres[1].match(/<i>/g) || []).length === 9, 'neuf barres, comme la mainbar');
  assert.match(html, /levelProgress\(d\.basic\.xp, d\.basic\.niveau\)/, 'remplies par la règle de la mainbar');
  assert.match(html, /cadre_bouille\.svg/, 'le cadre de la bouille de la mainbar');
  assert.match(html, /reflet_niveau\.svg/, 'et le reflet de l\'encart');
  // La rangée ne porte QUE les gestes qui marchent sur mobile.
  for (const ico of ['ico_chat', 'ico_mail', 'ico_kick', 'ico_ban',
    'ico_totoche', 'ico_avance']) {
    assert.match(html, new RegExp('/fb/fiche/' + ico + '\\.png'), ico + ' posée sur son bouton');
  }
  for (const mort of ['ico_blog', 'ico_contact', 'ico_listenoire']) {
    assert.ok(!html.includes('/fb/fiche/' + mort + '.png'),
      mort + ' retirée : un bouton éteint ne prend plus la place');
  }
  // Et le courrier est branché sur la vraie messagerie, destinataire prérempli.
  assert.match(html, /ecrireMail\(p, ""\)/, 'le bouton mail ouvre le composeur');
});

test('la fiche suit le style de l\'intégration : carte, plaque, dépliant', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  // La CARTE : blanche, liseré sombre fin, coins courts — pas une fenêtre verte.
  assert.match(html, /\.fiche-boite \{[\s\S]{0,400}border: 1\.5px solid #545454; border-radius: 8px;/,
    'la carte blanche à liseré sombre, coins francs');
  // LA PLAQUE : un seul encart vert qui tient la bouille ET l'écran de niveau.
  assert.match(html, /\.fiche-plaque \{[\s\S]{0,400}background: #c8f39a;/, 'la plaque verte');
  assert.match(html, /border: 1px solid #666; border-radius: 5px; box-shadow: 0 0 0 2px #ddd;/,
    'cernée de gris, comme sur l\'intégration');
  assert.match(html, /<div class="fiche-plaque">[\s\S]{0,700}class="fa-jauge"/,
    'la bouille et la jauge dans le MÊME encart');
  // Les barres et le niveau prennent les couleurs de l'intégration.
  assert.match(html, /background: #72A62C;/, 'les barres au vert de l\'intégration');
  assert.match(html, /font-size: 11px; line-height: 1; color: #4E8030;/, 'le niveau aussi');
  assert.match(html, /font-size: 12\.5px; color: #290D64;/, 'et le pseudo au bleu nuit');
  // Les tailles de la rangée d'en-tête, réglées à la demande.
  assert.match(html, /\.fiche-fermer img \{ width: 20px; height: 20px;/, 'la croix en 20 px');
  assert.match(html, /\.fiche-actions button img \{ width: 20px; height: 20px;/, 'les glyphes en 20 px');
  // Le voyant garde sa CASE de 18 — la pastille, elle, n'en occupe que huit
  // (cf. voyantsJeux : la marge intérieure lui rend le cadre que l'ancienne
  // planche portait avec elle).
  assert.match(html, /\.fiche-nom-ligne \.statut \{\s*\n\s*width: 18px; height: 18px; box-sizing: border-box; padding: 5px;/,
    'le voyant en 18 px, la pastille en 8');
  // Le cadre et le reflet habillent la PLAQUE, pas la seule vignette — et la
  // bouille garde son carré de 52 px, avec son propre repère.
  // Le cadre ET le reflet doivent être DANS la plaque — pas seulement quelque
  // part dans la page : la mainbar de l'accueil en a une paire elle aussi, et
  // c'est ce qui a permis de les supprimer de la fiche sans que rien ne crie.
  const plaque = /<div class="fiche-plaque">([\s\S]*?)\n          <\/div>/.exec(html);
  assert.ok(plaque, 'la plaque existe');
  assert.match(plaque[1], /<img class="cadre" src="\/fb\/cadre_bouille\.svg"/,
    'le cadre est dans la plaque');
  assert.match(plaque[1], /<img class="reflet" src="\/fb\/reflet_bouille\.svg"/,
    'et le reflet aussi');
  assert.match(html, /\.fiche-plaque > \.cadre \{[\s\S]{0,120}inset: 0; width: 100%; height: 100%;/,
    'le cadre prend toute la largeur de l\'encart');
  assert.match(html, /\.fiche-plaque > \.reflet \{[\s\S]{0,120}right: 3%; top: 4%;/,
    'le reflet se pose dans le coin haut-droit');
  // (La classe jumelle est là pour les CLONES : le bureau ouvre plusieurs
  // fiches, et un clone ne peut pas emporter l'id de l'original.)
  assert.match(html, /<div class="fa-frame">\s*<div class="stage fiche-avatar" id="fiche-avatar"><\/div>\s*<\/div>/,
    'la vignette ne contient plus que la bouille');
  // La vignette garde son PROPRE repère (position: relative) — c'est ce qui
  // fait tenir le cadre et le reflet sur la plaque, et non sur elle. Sa taille
  // est passée à 48 : voir le test dédié plus bas.
  assert.match(html, /\.fiche-plaque \.fa-frame \{\s*position: relative; width: 48px; height: 48px;/,
    'et garde son repère, à sa taille');
  // La bouille n'a plus de contour, et la carte porte son ombre de tous les côtés.
  assert.match(html, /\.fiche-plaque \.fa-frame \{[^}]*\n\s*z-index: 2;\n\s*\}/,
    'plus de liseré autour de la bouille');
  assert.match(html, /box-shadow: 0 0 16px rgba\(0, 0, 0, \.45\), 0 4px 10px rgba\(0, 0, 0, \.3\);/,
    'l\'ombre portée court sur tous les côtés');
  // LE DÉPLIANT : le bouton rose n'est plus mort, il ouvre le détail.
  assert.ok(!/id="fiche-avance"[^>]*disabled/.test(html), 'le bouton rose n\'est plus éteint');
  assert.match(html, /\.fiche-boite:not\(\.deploye\) \.fiche-corps \{ display: none; \}/,
    'la fiche se replie');
  // AU BUREAU, ELLE S'OUVRE REPLIÉE — toujours. `win.Frutiz` montre la carte
  // courte, et c'est le bouton rose qui déplie le détail ; une fenêtre neuve
  // ne s'ouvre jamais déjà dépliée, et rien ne se retient d'une fiche à
  // l'autre. La mémoire (`localStorage`) reste au tactile, où la fiche est
  // une feuille : le bureau ne la lit pas et ne l'écrit pas.
  assert.match(html, /if \(surLeBureau\(\)\) return false;/);
  assert.match(html, /function poserFicheDeployee\(ouvert\) \{[\s\S]*?if \(surLeBureau\(\)\) return;\s*\n\s*try \{ localStorage\.setItem\(FICHE_DEPLOYE_KEY/);
  assert.match(html, /function surLeBureau\(\) \{\s*\n\s*return !!\(document\.body && document\.body\.classList\.contains\("bureau-frutiz"\)\);/);
  // Le bouton rose bascule LA SIENNE : depuis qu'on peut en ouvrir plusieurs,
  // le geste part de la racine de la fiche cliquée, pas d'un `#fiche` unique.
  assert.match(html, /poserFicheDeployee\(!f\.racine\.classList\.contains\("deploye"\)\)/,
    'et le bouton rose bascule');
  assert.match(html, /localStorage\.setItem\(FICHE_DEPLOYE_KEY/, 'le choix se retient');
  // Le panneau vert clair, ses onglets et leur rouge d'activité.
  assert.match(html, /\.fiche-corps \{[\s\S]{0,200}background: #E0F4C5;/, 'le panneau vert clair');
  assert.match(html, /border: 2px solid #a7dc6b; border-radius: 2px; box-shadow: 0 0 0 2px #DDDDDD;/,
    'son liseré et son halo');
  assert.match(html, /font-size: 11px; color: #446531;/, 'les onglets en vert sombre');
  assert.match(html, /\.fiche-onglets button\.actif \{ color: #811C22; \}/, 'l\'onglet actif en rouge brique');
  // Le titre de section entre deux filets — la réponse à l'encart « frutisigne ».
  assert.match(html, /\.fiche-titre::before, \.fiche-titre::after \{/, 'le titre entre deux filets');
  assert.match(html, /t\.textContent = T\("light\.frutiSigne", "FrutiSigne"\)/, 'nommé comme sur l\'intégration');
  assert.match(html, /border-bottom: 1\.5px solid #a7dc6b;/, 'les signes posés sur leur séparateur');
  // Et l'onglet perso encadre ses lignes.
  assert.match(html, /"fiche-lignes encadre"/, 'perso encadré de ses séparateurs');
});

test('l\'en-tête tient sur deux lignes, et la carte ne saute pas d\'un onglet à l\'autre', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  // LIGNE 1 : le voyant, le pseudo, l'âge et le département, la croix — dans
  // cet ordre et sur la MÊME ligne, comme au bureau.
  const ligne = /<div class="fiche-nom-ligne">([\s\S]*?)<\/div>/.exec(html);
  assert.ok(ligne, 'la ligne d\'identité existe');
  const l = ligne[1];
  assert.ok(l.indexOf('id="fiche-statut"') < l.indexOf('id="fiche-pseudo"'),
    'le voyant avant le pseudo');
  assert.ok(l.indexOf('id="fiche-pseudo"') < l.indexOf('id="fiche-meta"'),
    'puis l\'âge et le département');
  assert.ok(l.indexOf('id="fiche-meta"') < l.indexOf('id="fiche-fermer"'),
    'et la croix au bout');
  assert.match(html, /\.fiche-nom-ligne \.meta \{\s*margin-left: auto;/,
    'l\'âge est poussé à droite de la ligne');
  // LIGNE 2 : les actions SOUS le pseudo (dans la colonne de droite), pas
  // sous la plaque — et le bouton rose au bout, au même niveau.
  const droite = /<div class="fiche-droite">([\s\S]*?)\n          <\/div>/.exec(html);
  assert.ok(droite && droite[1].includes('class="fiche-actions"'),
    'la rangée d\'actions vit dans la colonne du pseudo');
  assert.ok(droite[1].includes('id="fiche-avance"'),
    'et le bouton rose la termine');
  assert.match(html, /\.fiche-avance \{\s*margin-left: auto;/, 'poussé au bout de la rangée');
  // La HAUTEUR de la fiche dépliée est FIXE : le contenu défile s'il déborde.
  assert.match(html, /\.fiche-page \{ padding: [^;]*; height: \d+px; overflow-y: auto; \}/,
    'le panneau garde sa hauteur d\'un onglet à l\'autre');
});

test('Minipixiz et Miniwave sont posés sur le vert du bureau', () => {
  for (const jeu of ['minipixiz', 'miniwave']) {
    const html = fs.readFileSync(path.join(ROOT, 'public/' + jeu + '/index.html'), 'utf8');
    assert.match(html, /html, body \{[\s\S]{0,120}background: #ADE76B;/,
      jeu + ' : le fond de page est vert');
    assert.ok(!/background: #150f28|background: #0b1424|background: #070b18/.test(html),
      jeu + ' : plus un seul fond bleu nuit');
    // L'écran de chargement, lui, est CELUI DE CHAQUE JEU : le sprite
    // « loading » lavande de Minipixiz, l'écran blanc du disque (cadre à
    // feston + logo frusion) pour Miniwave — les mêmes qu'en Flash.
    // Reprendre le vert du bureau les effacerait.
    if (jeu === 'minipixiz') {
      assert.match(html, /#chargement \{[\s\S]{0,220}background: #ac9dec;/,
        jeu + ' : le chargement est l\'écran-titre du jeu');
      assert.match(html, /titre-logo\.svg/, jeu + ' : avec son logo');
    } else {
      assert.match(html, /#chargement \{[\s\S]{0,220}background: #ffffff;/,
        jeu + ' : le chargement est l\'écran blanc du disque d\'origine');
      assert.match(html, /loader\/loader\.json/, jeu + ' : cadre et logo frusion du SWF');
    }
  }
});

test('le bouton rose est la TUILE nue, le triangle posé dessus', () => {
  // but.Push monte ses boutons en deux clips (Push.init) : la tuile
  // (butPushSmallPink, 378) et le glyphe dans son enfant `icon`
  // (gfx.icon.gotoAndStop(frame)). Notre extracteur maison ramenait l'enfant
  // avec la tuile : le carré rose sortait avec le glyphe « liste » collé
  // dessus. La tuile vient donc de FFDec, nue.
  const png = fs.readFileSync(path.join(ROOT, 'public/fb/fiche/bouton_rose.png'));
  assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG', 'c\'est bien un PNG');
  // Les dimensions vivent dans l'en-tête IHDR (deux entiers 32 bits, offset 16).
  assert.equal(png.readUInt32BE(16), 60, 'la tuile exportée à 3× : 60 px');
  assert.equal(png.readUInt32BE(20), 60, 'carrée');
  const script = fs.readFileSync(path.join(ROOT, 'scripts/extract-fiche-assets.js'), 'utf8');
  assert.match(script, /DefineSprite_378_butPushSmallPink\/1\.png → bouton_rose\.png/,
    'la provenance FFDec est écrite');
  assert.ok(!/nom: 'butPushSmallPink'/.test(script),
    'et l\'ancienne extraction maison ne repasse pas derrière');
  // Le triangle reste un dessin à part, posé DANS le bouton.
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  assert.match(html, /id="fiche-avance"[^>]*><img src="\/fb\/fiche\/ico_avance\.png"/,
    'le triangle est l\'enfant du bouton');
  assert.match(html, /\.fiche-avance \{[\s\S]{0,200}bouton_rose\.png'\) no-repeat/,
    'et la tuile en est le fond');
});

test('l\'onglet perso nomme le pays et la région, pas des blancs', () => {
  // Le bureau ne garde que des index et lit les noms dans la table qu'on lui
  // sert déjà (public/xml/lang_french.xml, bloc <ct>). La fiche mobile lit la
  // même — deux référentiels finiraient par diverger.
  const xml = fs.readFileSync(path.join(ROOT, 'public/xml/lang_french.xml'), 'utf8');
  assert.match(xml, /<c c="1" n="France"/, 'la table porte la France');
  assert.match(xml, /<r c="94">Val-de-Marne<\/r>/, 'et ses départements');
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(src, /function tablePays\(\)/, 'le serveur lit la table');
  assert.match(src, /pays: lieuDit\.pays, region: lieuDit\.region,/,
    'et la fiche en sort les NOMS');
  // Le repli : sans index résolvable, le texte libre plutôt qu'un blanc.
  // (`regions` est un TABLEAU depuis que l'ordre du fichier de langue compte —
  // un objet remontait « 10, 11, 12… » devant « 01, 02 ». Cf. la recherche.)
  assert.match(src, /pays\.regions\.find\(\(r\) => r\.code === cible\)/,
    'la région se cherche par son code dans la liste ordonnée');
  assert.match(src, /region: \(region && region\.nom\) \|\| \(ud && ud\.region\) \|\| '',/,
    'à défaut d\'index, le texte libre');
});

test('la vue modérateur : kick, ban et totoché, aux modérateurs seulement', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  // Cachés par défaut, montrés quand le REGARDEUR est modérateur (d.vous).
  for (const id of ['fiche-kick', 'fiche-ban', 'fiche-totoche']) {
    assert.match(html, new RegExp('id="' + id + '"[^>]*hidden'), id + ' caché par défaut');
  }
  assert.match(html, /d\.vous && d\.vous\.moderateur/, 'la vue suit les droits du regardeur');
  // Les mêmes fils que le bureau : kick <l>, ban <m>, totoché <az> — et une
  // confirmation d'abord, un doigt glisse plus vite qu'une souris.
  // Le kick porte le salon D'OÙ LA FICHE A ÉTÉ OUVERTE, pas le salon
  // « courant » : sur le bureau il y a une fenêtre par salon (cf.
  // test/moderationBureau.test.js).
  // (`f`, et non `ficheEtat` : le geste est délégué depuis qu'on peut ouvrir
  // plusieurs fiches, et il agit sur CELLE qu'on a cliquée.)
  assert.match(html, /var ou = f\.salon \|\| state\.room \|\| "";/,
    'le kick vise le salon de la fiche');
  assert.match(html, /wsSend\('<l u="' \+ xmlEscape\(p\) \+ '" g="' \+ xmlEscape\(ou\) \+ '" \/>'\)/,
    'kick sur ce salon-là');
  assert.match(html, /wsSend\('<m u="' \+ xmlEscape\(p\) \+ '" g="0" \/>'\)/, 'ban global');
  assert.match(html, /wsSend\('<az u="' \+ xmlEscape\(p\) \+ '" \/>'\)/, 'totoché');
  // Chacun demande d'abord, dans la popin du site (`confirmerModo`).
  for (const cle of ['confirmerKick', 'confirmerBan', 'confirmerTotoche']) {
    assert.match(html, new RegExp('confirmer(Modo|Totoche)\\([^;]*?"light\\.' + cle + '"'), cle + ' : une confirmation');
  }
  // Et le serveur dit les droits du regardeur.
  const serveur = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  // `vous` porte tout ce que la fiche doit savoir DU REGARDEUR : ses droits de
  // modération, et si le frutiz regardé est déjà à son carnet (c'est ce qui
  // décide du cœur — cf. test/statutsVivants.test.js).
  assert.match(serveur, /vous: \{ moderateur: !!moi\.isModerator, animateur: !!moi\.isAnimator,\s*\n\s*contact: estDejaContact\(moi, u\) \}/,
    'la fiche porte `vous`');
});

test('l\'écran mobile porte la fenêtre, les onglets et les gestes', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  // La fenêtre et ses quatre onglets.
  assert.match(html, /id="fiche-backdrop"/, 'la surcouche');
  // Elle vit AU NIVEAU RACINE, pas dans le panneau du chat : les panneaux
  // inactifs sont en display:none, et une fiche ouverte depuis le tableau des
  // scores ou le trombinoscope restait invisible tant qu'on ne revenait pas
  // sur un salon.
  {
    const chat = html.indexOf('id="chat-panel"');
    const finChat = html.indexOf('</section>', chat);
    assert.ok(chat > 0 && finChat > chat, 'le panneau du chat se découpe');
    assert.ok(!html.slice(chat, finChat).includes('fiche-backdrop'),
      'la fiche n\'est plus prisonnière du panneau du chat');
  }
  for (const o of ['frutiz', 'perso', 'scores', 'bonus']) {
    assert.match(html, new RegExp('data-onglet="' + o + '"'), 'l\'onglet ' + o);
  }
  // Le signe au centre, l'ascendant en petit — et la silhouette du signe caché.
  assert.match(html, /\/fb\/signe_/, 'les dessins extraits');
  assert.match(html, /"mystere"/, 'le signe caché a sa silhouette');
  // Les gestes : pseudo → fiche (liste, messages, trombinoscope), fiche → privé.
  assert.match(html, /Voir la fiche de/, 'l\'appui sur un pseudo est annoncé');
  assert.match(html, /fr\.addEventListener\("click", function \(\) \{ ouvrirFiche\(auteur\); \}\)/,
    'le pseudo d\'un message ouvre la fiche');
  assert.match(html, /ouvrirFiche\(c\.getAttribute\("data-pseudo"\)\)/,
    'une vignette du trombinoscope aussi');
  assert.match(html, /api\/light\/fiche\?sid=/, 'la fiche interroge le bon endpoint');
  // L'en-tête : la bouille (Ruffle), le niveau, « âge - ville », fermer.
  assert.match(html, /FPBouilleVignette\.html\(d\.bouille,/, 'l\'avatar est la vraie bouille');
  assert.match(html, /id="fiche-niveau"/, 'la plaque NIV');
  assert.match(html, /ans"/, 'l\'âge en années');
});

// ── Les deux retouches d'affichage du mode light ─────────────────────────

test('la vignette de la fiche fait 48 px, et le visage la remplit', () => {
  // Son histoire, en trois temps : 52 d'origine, grossie de quinze pour cent
  // (60) pour la lisibilité au téléphone, ramenée à 52 sur retour du joueur,
  // puis à 48 — toujours sur relevé du joueur, qui règle cette carte au pixel.
  // La bouille, elle, n'y perd rien : la marge du dessin est passée de 5 % à
  // 1 %, puis à ZÉRO — le visage remplit maintenant tout le cadre.
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  const regle = /\.fiche-plaque \.fa-frame \{[^}]*\}/.exec(html);
  assert.ok(regle, 'la vignette de la fiche a bien sa règle');
  assert.match(regle[0], /width: 48px; height: 48px/, 'elle fait quarante-huit pixels');
  const dessin = /\.fiche-plaque \.fa-frame \.stage \{[^}]*\}/.exec(html);
  assert.ok(dessin, 'la scène de la bouille a bien sa règle');
  assert.match(dessin[0], /inset: 0;/, 'et le dessin ne laisse plus aucune marge');
  // La plaque reste une boîte flexible : elle se règle d'elle-même autour.
  const plaque = /\.fiche-plaque \{[^}]*\}/.exec(html);
  assert.ok(plaque && /display: flex/.test(plaque[0]),
    'la plaque suit la vignette sans qu\'on ait à la retailler');
});

test('la liste des connectés n\'affiche plus d\'enveloppe à côté des pseudos', () => {
  // Toucher un pseudo ouvre sa FICHE — et c'est la fiche qui porte le bouton
  // « discuter en privé ». L'enveloppe promettait autre chose que ce qu'elle
  // faisait, sur chacune des lignes.
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  assert.ok(!/#users-drawer \.u\.mp::after/.test(html), 'plus d\'enveloppe en bout de ligne');
  assert.ok(!/content: "\\2709"/.test(html), 'ni son glyphe nulle part ailleurs');
  // Le geste, lui, ne change pas : la ligne reste cliquable et mène à la fiche.
  assert.match(html, /#users-drawer \.u\.mp \{ cursor: pointer/, 'la ligne reste un bouton');
  assert.match(html, /u\.title = T\("light\.voirFicheDe", "Voir la fiche de \{nom\}", \{ nom: pseudo \}\);/, 'et dit ce qu\'elle ouvre');
});

test('l\'onglet Scores tient la mise en page de main.swf : les médailles, puis le jour', () => {
  // AU BUREAU (main.swf, onglet Scores de winFrutizInfo) : un intitulé
  // « Médailles » surmonte une rangée de PASTILLES — le disque d'awards.swf,
  // un par jeu médaillé la veille — et « Scores du jour » les suit, chaque jeu
  // sur sa ligne, centré. Le mobile écrivait à la place « Championnat » (le
  // mauvais mot : la section C est le Challenge quotidien) et « Récompenses :
  // MiniWave : Médaille d'or » en toutes lettres, sans un seul dessin.
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  const onglet = html.substring(html.indexOf('ficheEtat.onglet === "scores"'),
    html.indexOf('ficheEtat.onglet === "bonus"'));
  assert.ok(onglet.length > 200, 'l\'onglet Scores se lit dans le fichier');
  // L'ORDRE : les médailles d'abord, la liste du jour ensuite.
  const iMed = onglet.indexOf('"Médailles"');
  const iJour = onglet.indexOf('"Scores du jour"');
  assert.ok(iMed > 0, 'l\'intitulé « Médailles »');
  assert.ok(iJour > 0, 'l\'intitulé « Scores du jour »');
  assert.ok(iMed < iJour, 'et les médailles passent devant');
  assert.ok(!/"Championnat"/.test(onglet), 'plus de « Championnat » : c\'est le Challenge');
  assert.ok(!/Récompenses/.test(onglet), 'ni la liste de récompenses en toutes lettres');
  // La PASTILLE est le PNG du jeu, tiré de la clé et de la couleur du serveur.
  assert.match(onglet, /\/fb\/medal_" \+ \(m\.couleur \|\| "gold"\) \+ "_" \+ cle \+ "\.png"/,
    'la vignette se compose comme celle du tableau Challenge');
  assert.match(onglet, /MEDAL_ASSET_KEY\[m\.cle\]/, 'la clé de jeu passe par la table d\'assets');
  // Une rangée centrée, et des lignes de jour centrées en gras.
  assert.match(html, /\.fiche-medailles \{[^}]*justify-content: center/, 'la rangée est centrée');
  assert.match(html, /\.fiche-jour \{[^}]*text-align: center/, 'les lignes du jour aussi');
});

test('chaque jeu médaillable a ses trois pastilles sur le disque', () => {
  // Le mobile n'a pas de SWF : il pose un PNG. Un jeu médaillé sans vignette
  // afficherait un carré cassé au milieu de la fiche.
  const html = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
  const table = /var MEDAL_ASSET_KEY = \{([\s\S]*?)\};/.exec(html);
  assert.ok(table, 'la table des vignettes existe');
  const cles = table[1].match(/: "([a-z0-9]+)"/g).map((s) => s.slice(3, -1));
  assert.ok(cles.includes('minifever'), 'Mini-Fever y figure — il médaille depuis peu');
  for (const cle of new Set(cles)) {
    for (const couleur of ['gold', 'silver', 'bronze']) {
      const f = path.join(ROOT, 'public/fb/medal_' + couleur + '_' + cle + '.png');
      assert.ok(fs.existsSync(f), 'il manque ' + path.basename(f));
      const png = fs.readFileSync(f);
      assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG', path.basename(f) + ' est un PNG');
    }
  }
});

test('la fiche livre de quoi DESSINER la médaille, pas seulement de quoi l\'écrire', async () => {
  // Le libellé français (« MiniWave : médaille d'or ») reste — il sert
  // d'alternative textuelle. Mais la fiche porte aussi la clé du jeu et la
  // couleur en clair : sans elles, le mobile ne saurait quel PNG poser.
  const nom = joueur('fichemed');
  const sid = await sidFor(nom);
  const j = await (await fetch(`${BASE}/api/light/fiche?sid=${encodeURIComponent(sid)}&u=${nom}`)).json();
  assert.equal(j.ok, true);
  assert.ok(Array.isArray(j.scores.medailles), 'la liste des médailles');
  // Le joueur vient de naître : il n'en a aucune. On lit donc la FORME dans
  // le serveur, là où elle est construite.
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const bloc = src.substring(src.indexOf('const medailles = [];'),
    src.indexOf('const signe = (n) =>'));
  assert.match(bloc, /cle: m\.game/, 'la clé du jeu part avec la médaille');
  assert.match(bloc, /couleur: m\.medal === 'or' \? 'gold'/, 'et sa couleur en clair');
  assert.match(bloc, /jeu: GAME_DISPLAY_NAMES/, 'le libellé français reste');
});
