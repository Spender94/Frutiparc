'use strict';
/*
 * PÈRE MELIN — le bonhomme des fêtes : barbe blanche, bonnet rouge, une hotte.
 * Le meneur (Kasparov ou Lama1) le fait entrer dans un salon par « /peremelin » ; il
 * demande qui a été sage et retient ceux qui répondent. Le meneur en tire
 * trois au sort dans sa fenêtre verte, choisit pour chacun un article de la
 * boutique ou des kikooz, et envoie.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const R = path.join(__dirname, '..');
const lire = (f) => fs.readFileSync(path.join(R, f), 'utf8');
const SERVEUR = lire('server.js');
const LIGHT = lire('public/light.html');
const BUREAU = lire('public/bureau-frutiz.js');
const MOTEUR = lire('public/js/bouille-moteur.js');
const M = require('../peremelin.js');
const EN = require('../i18n-serveur/en/melin.js');

test('il entend « moi » sous toutes ses formes, et pas les refus', () => {
  for (const oui of ['moi', 'MOIIII !!', 'Moi moi moi', 'oui', 'ouiiii', "j'ai été sage", 'présente !', 'me!',
    'moi aussi stp', 'cadeau ?', 'je veux un cadeau', '@Père Melin moi !', 'nous', '🙋', 'o/']) {
    assert.ok(M.entend(oui), oui);
  }
  for (const non of ['pas moi', 'non', 'jamais sage', 'salut ça va', 'la vache', 'il me dit quoi', '',
    'moi ' + 'x'.repeat(80)]) {
    assert.ok(!M.entend(non), non);
  }
});

test('chaque réplique française a sa traduction, au même rang', () => {
  for (const moment of Object.keys(M.REPLIQUES)) {
    M.REPLIQUES[moment].forEach((fr, i) => {
      assert.ok(EN['melin.' + moment + '.' + i], `melin.${moment}.${i} manque en anglais`);
    });
  }
  // La question appelle toujours un « moi ».
  for (const q of M.REPLIQUES.question) assert.match(q, /[Qq]ui /);
});

test('le lot part entre deux marques, en français comme en anglais', () => {
  for (const type of Object.keys(M.LOTS)) {
    const l = M.lot(type, 15);
    assert.ok(l.fr.startsWith(M.MARQUE) && l.fr.endsWith(M.MARQUE), type);
    const en = EN['melin.lot.' + type];
    assert.ok(en && en.startsWith(M.MARQUE) && en.endsWith(M.MARQUE), type + ' (en)');
  }
});

test('le cadeau s\'annonce à un garçon, à une fille, ou sans le dire', () => {
  for (const g of ['M', 'F', 'N']) {
    assert.ok(M.REPLIQUES['cadeau' + g].length >= 2, g);
    for (const fr of M.REPLIQUES['cadeau' + g]) assert.ok(fr.includes('@{nom}') && fr.includes('{cadeau}'), fr);
  }
  assert.ok(M.REPLIQUES.cadeauM.some((x) => /mon petit frutiz|pour lui|mon grand/.test(x)));
  assert.ok(M.REPLIQUES.cadeauF.some((x) => /ma petite frutiz|pour elle|ma grande/.test(x)));
  assert.ok(!M.REPLIQUES.cadeauN.some((x) => /\b(lui|elle|mon grand|ma grande)\b/.test(x)));
  assert.match(SERVEUR, /PereMelin\.replique\('cadeau' \+ pereMelinGenre\(user\), \{ nom, cadeau: texteLot \}\)/);
  assert.match(SERVEUR, /function pereMelinGenre\(user\) \{\s+const g = String\(\(user && user\.gender\) \|\| ''\)\.toUpperCase\(\);\s+return g === 'M' \|\| g === 'F' \? g : 'N';/);
});

test('son compte : un bot, bonnet rouge, pilosité blanche — et rien qui dise qui il est', () => {
  assert.match(SERVEUR, /NPC_USERNAMES = new Set\(\[[^\]]*'peremelin'/);
  const fiche = /users\.peremelin = \{[\s\S]*?\n\};/.exec(SERVEUR)[0];
  assert.match(fiche, /fbouille: '0d00000100000Q00000m0Q0Q',/);
  assert.match(fiche, /displayName: 'Père Melin',/);
  // Le secret : ni sa fiche, ni ses répliques (fr, en) ne parlent de Gromelin ou de Légumia.
  // Seule entorse, voulue : sa fiche NIE être Gromelin (et se trahit d'un « Grumpf! »).
  const dementi = 'Non, je ne suis pas Gromelin et je ne sais pas qui est cette personne. Grumpf!';
  assert.ok(fiche.includes(dementi));
  const dit = fiche.replace(dementi, '') + JSON.stringify(M.REPLIQUES) + JSON.stringify(EN);
  assert.ok(!/gromelin|l[ée]gumia/i.test(dit));
  // « Grumpf » ne lui échappe que sur le bouton du meneur, jamais ailleurs.
  for (const [moment, liste] of Object.entries(M.REPLIQUES)) {
    if (moment !== 'grumpf') assert.ok(!/grumpf/i.test(liste.join(' ')), moment);
  }
  assert.ok(!/grumpf/i.test(fiche.replace(dementi, '')));
  // Gromelin, lui, garde sa couleur de cheveux à 0 : il reste vert.
  assert.match(SERVEUR, /gromelin: \{ etat: '0d00000100000000000m0Q0Q' \}/);
  assert.match(MOTEUR, /this\.pilosite = \(n\(0\) === 13 && secondColor\) \? \(P\[secondColor\] \|\| null\) : null;/);
  assert.match(MOTEUR, /const rgb = \(this\.pilosite && c\.rgb\) \? repoiler\(c\.rgb, this\.pilosite\) : c\.rgb;/);
});

test('Gromelin et lui ne se croisent jamais', () => {
  assert.match(SERVEUR, /function gromelinGronde\(g, username, ensuite\) \{[\s\S]{0,300}?if \(pereMelinEstLa\(\)\) return false;/);
  assert.match(SERVEUR, /async function gromelinVisit\(force\) \{[\s\S]{0,400}?if \(pereMelinEstLa\(\)\) return \{ cible: null, def: null \};/);
  assert.match(SERVEUR, /if \(npcChannel\.gromelin && !pnjIncarne\('gromelin'\)\) \{[\s\S]{0,160}?npcLeave\('gromelin'\);/);
});

test('il ne passe plus tout seul : quatre meneurs possibles, par « /peremelin »', () => {
  assert.ok(!/pereMelinRdv|pereMelinDemiHeure|api\/admin\/visiteurs\/pere-melin/.test(SERVEUR));
  assert.ok(!/function tickVisiteurs[\s\S]{0,1600}?pereMelin/.test(SERVEUR));
  // Quatre meneurs possibles, et eux seuls ; la fenêtre suit celui qui tape.
  assert.match(SERVEUR, /const PERE_MELIN_INVOCATEURS = new Set\(\['kasparov', 'lama1'\]\);/);   // Kobbs et Sykka n'en sont plus
  assert.match(SERVEUR, /if \(PERE_MELIN_INVOCATEURS\.has\(quiMene\) && \(gift \|\| \/\^\\\/peremelin\(\\s\|\$\)\/i\.test\(brut\)\)\) \{/);
  assert.match(SERVEUR, /: pereMelinCommande\(g, brut\.slice\(PERE_MELIN_COMMANDE\.length\)\.trim\(\), quiMene\);/);
  assert.match(SERVEUR, /if \(qui !== pereMelinMeneur\) \{\s+if \(P && pereMelinMeneur\) pereMelinDire\(\{ genre: 'fin' \}\);\s+pereMelinMeneur = qui;/);
  // Sa fenêtre ne part qu'à lui, et qu'à ses clients Light.
  assert.match(SERVEUR, /for \(const sock of getSocketsForUsername\(pereMelinMeneur\)\) \{\s+const cl = xmlSocketClients\.get\(sock\);\s+if \(!cl \|\| !cl\.estLight\) continue;/);
  // Suivi d'une phrase, il la dit.
  assert.match(SERVEUR, /if \(npcChannel\.peremelin === ou\) npcSay\('peremelin', ou, reste\.slice\(0, 400\)\);/);
  assert.strictEqual((SERVEUR.match(/pereMelinEcoute\(g, client\.username, unescapeXml\(text\)\);/g) || []).length, 2);
  assert.match(SERVEUR, /const cle = PereMelin\.entend\(texte\);[\s\S]{0,120}?P\.parle\.add\(u\);\s+if \(cle\) P\.sages\.add\(u\);/);
});

test('trois Frutiz au sort ; à chacun un article de la boutique ou 15, 30, 50, 100 kikooz', () => {
  assert.match(SERVEUR, /const PERE_MELIN_KIKOOZ = \[15, 30, 50, 100\];/);
  assert.match(SERVEUR, /const PERE_MELIN_TIRES = 3;/);
  assert.match(SERVEUR, /while \(urne\.length && tires\.length < PERE_MELIN_TIRES\)/);
  // Seuls les tirés au sort, encore dans le salon, reçoivent.
  assert.match(SERVEUR, /if \(!P\.elus\.includes\(u\) \|\| !users\[u\] \|\| file\.some\(\(x\) => x\.u === u\)\) return \{ ok: false/);
  assert.match(SERVEUR, /return PERE_MELIN_KIKOOZ\.includes\(n\) \? \{ type: 'kikooz', n \} : \{ error: 'montant inconnu' \};/);
  // Les kikooz sont créés : crédités, jamais pris à qui que ce soit.
  const offre = /function pereMelinOffre\(g, u, lot\) \{[\s\S]*?\n\}/.exec(SERVEUR)[0];
  assert.match(offre, /user\.kikooz = \(Number\(user\.kikooz\) \|\| 0\) \+ lot\.n;/);
  assert.ok(!/-= lot\.n|getAnimatorWeekRecord|enveloppe/.test(offre));
  // Un article offert : un achat sans débit, sans registre, sans commission.
  assert.match(offre, /purchaseShopPack\(user, u, lot\.pack\.id, \{ offert: true \}\)/);
  assert.match(SERVEUR, /if \(!offert && user\.kikooz < pack\.price\) return \{ ok: false, code: 3 \};\s+if \(!offert\) user\.kikooz -= pack\.price;/);
  assert.match(SERVEUR, /if \(!offert\) verserCommission\(pack, username\);/);
  // L'annonce porte le lot (`cd`), l'icône d'un article (`ci`), et nomme le gagnant.
  assert.match(offre, /mn="\$\{escapeXml\(nom\)\}" cd="\$\{lot\.type\}"\$\{ico \? ` ci="\$\{escapeXml\(ico\)\}"` : ''\}>/);
});

test('les icônes : console et cartouche inchangées, la puce pour un accessoire', () => {
  assert.match(SERVEUR, /if \(p\.gameFeature === 'miniFrusion'\) return \{ t: 'frusion' \};\s+if \(p\.gameFeature === 'cartoucheCorridor'\) return \{ t: 'cartouche' \};/);
  assert.match(SERVEUR, /return img \? \{ t: 'img', u: img \} : \{ t: 'cube' \};/);
  assert.match(LIGHT, /if \(CADEAUX\[t\]\) return CADEAUX\[t\];/);
  assert.match(LIGHT, /return '<span class="cadeau-ico cube"><img src="\/frutiz\/sprites\/shop-puce-article\.svg" alt=""><\/span>';/);
  assert.ok(fs.existsSync(path.join(R, 'public/frutiz/sprites/shop-puce-article.svg')));
});

test('la fenêtre « Père Melin » : verte, une case et un menu par Frutiz, Envoyer', () => {
  assert.match(LIGHT, /if \(ty === "pm"\) \{\s+try \{ pmRecevoir\(JSON\.parse\(stripCdata\(bodyOf\(xml\)\)\)\); \} catch \(e\) \{\}\s+break;/);
  assert.match(LIGHT, /titre\.textContent = T\("light\.pm\.titre", "Père Melin"\);/);
  assert.match(LIGHT, /#pm-panel\.qa-corps \{ background: #CCF599; border-color: #ADE76B; color: #335511; \}/);
  assert.match(LIGHT, /c\.type = "checkbox"; c\.checked = pm\.coches\[e\.u\];/);
  assert.match(LIGHT, /var dons = d\.elus\.filter\(function \(e\) \{ return pm\.coches\[e\.u\]; \}\)\.map\(function \(e\) \{ return \{ u: e\.u, v: pm\.choix\[e\.u\] \}; \}\);/);
  assert.match(LIGHT, /pmEnvoyer\(\{ a: "envoyer", dons: dons \}\);/);
  // L'icône de sa fenêtre : la banane.
  assert.match(BUREAU, /if \(nom === 'peremelin'\) nom = 'winExplorer';/);
  assert.match(BUREAU, /peremelin:\s+\{ panneau: '#pm-panel', titre: T\('light\.pm\.titre', 'Père Melin'\)/);
  assert.match(lire('public/bureau-frutiz.css'), /body\.bureau-frutiz \.fen #pm-panel \{\s+background:[\s\S]{0,120}?#CCF599;/);
});

test('un cadeau ouvre la console et SA cartouche', () => {
  assert.match(SERVEUR, /return userOwnsGameFeature\(users\[u\], 'miniFrusion'\);/);
  assert.match(SERVEUR, /const CARTOUCHES_OFFERTES = \{ cart_corridor: 'cartoucheCorridor', cart_zibal: 'cartoucheZibal', cart_poulpi: 'cartouchePoulpi', cart_costomate: 'cartoucheCostomate' \};/);
  assert.match(SERVEUR, /function packPermis\(p, username\) \{ return true; \}/);   // la boutique est ouverte à tous (26 décembre 2026)
  assert.match(SERVEUR, /if \(!aCartouche\(resolveUsernameFromSid\(String\(req\.query\.sid \|\| ''\)\), 'cart_corridor'\)\) return res\.status\(404\)\.end\(\);/);
  assert.match(SERVEUR, /cartouches: Object\.keys\(CARTOUCHES_BUREAU\)\.filter\(\(uid\) => aCartouche\(username, uid\)\)/);
  assert.match(BUREAU, /cartouchesPermises = Array\.isArray\(d\.cartouches\) \? d\.cartouches : \[\];/);
});

test('dans le salon : l\'icône du lot, puis son nom en gras', () => {
  assert.match(LIGHT, /cadeau: attr\(xml, "cd"\), cadeauIco: xmlUnescape\(attr\(xml, "ci"\) \|\| ""\),/);
  assert.match(LIGHT, /ecrireCorps\(bd, o\.body, o\.mentions, o\.cadeau, o\.cadeauIco\);/);
  for (const img of ['/frutiz/frusion/console.webp', '/frutiz/cartouches/corridor.webp', '/fb/icone_kikooz.svg']) {
    assert.ok(LIGHT.includes(img), img);
    assert.ok(fs.existsSync(path.join(R, 'public', img.split('?')[0])), img + ' existe');
  }
  assert.match(LIGHT, /lot\.innerHTML = dessin \+ "<b><\/b>";/);
});

test('avant de fouiller dans sa hotte, il réagit aux réponses', () => {
  assert.ok(M.REPLIQUES.foule.some((x) => /pas tous en même temps/.test(x)));
  assert.ok(M.REPLIQUES.peu.length >= 2);
  assert.match(SERVEUR, /const dit = reponses \? \[PereMelin\.replique\(reponses >= PERE_MELIN_FOULE \? 'foule' : 'peu'\)\] : \[\];/);
});

test('la fenêtre dit combien de cadeaux il a déjà remis à chacun — et plus son sexe', () => {
  assert.match(SERVEUR, /user\.pereMelinCadeaux = \(Number\(user\.pereMelinCadeaux\) \|\| 0\) \+ 1;\s+if \(user\._dbId\) db\.updateUser\(u, \{ pere_melin_cadeaux: user\.pereMelinCadeaux \}\)/);
  assert.match(SERVEUR, /pereMelinCadeaux: Number\(row\.pere_melin_cadeaux\) \|\| 0,/);
  assert.match(SERVEUR, /recus: Number\(users\[u\] && users\[u\]\.pereMelinCadeaux\) \|\| 0,/);
  assert.match(lire('db.js'), /ADD COLUMN IF NOT EXISTS pere_melin_cadeaux INTEGER NOT NULL DEFAULT 0;/);
  assert.match(LIGHT, /dj\.textContent = e\.recus \? \(e\.recus > 1 \? T\("light\.pm\.recus"/);
  assert.ok(!/[♀♂]/.test(/function pmPeindre[\s\S]*?function pmDire/.exec(LIGHT)[0]));
});

test('rappelé juste après son au revoir, il ne ressort pas du nouveau passage', () => {
  assert.match(SERVEUR, /pereMelinSortie = setTimeout\(\(\) => \{ pereMelinSortie = null; if \(!pereMelinPassage\) npcLeave\('peremelin'\); \}/);
  assert.match(SERVEUR, /if \(pereMelinSortie\) \{ clearTimeout\(pereMelinSortie\); pereMelinSortie = null; \}\s+if \(npcChannel\.peremelin && npcChannel\.peremelin !== g\) npcLeave\('peremelin'\);\s+if \(npcChannel\.peremelin !== g\) npcJoin\('peremelin', g\);/);
});

test('« Demander console » et « Demander boutique » : la question au choix', () => {
  assert.ok(M.REPLIQUES.demande.length >= 3 && M.REPLIQUES.demande.every((x) => x.includes('@{nom}') && /boutique/.test(x)));
  assert.ok(M.REPLIQUES.demandeFrusion.length >= 3 && M.REPLIQUES.demandeFrusion.every((x) => x.includes('@{nom}') && /console toute neuve/.test(x)));
  for (const k of ['demande', 'demandeFrusion']) M.REPLIQUES[k].forEach((x, i) => assert.ok(EN['melin.' + k + '.' + i], k + i));
  // Deux boutons : c'est le meneur qui choisit la question.
  assert.match(SERVEUR, /const moment = quoi === 'console' \? 'demandeFrusion' : 'demande';/);
  assert.match(SERVEUR, /o\.a === 'demander' \? pereMelinDemander\(P, o\.u, o\.quoi\)/);
  assert.match(LIGHT, /T\("light\.pm\.demanderConsole", "Demander console"\)/);
  assert.match(LIGHT, /T\("light\.pm\.demanderBoutique", "Demander boutique"\)/);
  assert.match(LIGHT, /pmEnvoyer\(\{ a: "demander", u: e\.u, quoi: b\[0\] \}\);/);
  // Qui a déjà la console n'est pas interrogé sur la console : bouton grisé, et refus côté serveur.
  assert.match(LIGHT, /if \(b\[0\] === "console" && e\.aConsole\) \{ q\.disabled = true;/);
  assert.match(SERVEUR, /aConsole: userOwnsGameFeature\(users\[u\], 'miniFrusion'\),/);
  assert.match(SERVEUR, /if \(quoi === 'console' && userOwnsGameFeature\(users\[u\], 'miniFrusion'\)\) return \{ ok: false/);
});

test('sa fiche s\'ouvre depuis le salon, où l\'on ne connaît que son nom affiché', () => {
  assert.match(SERVEUR, /for \(const pnj of NPC_USERNAMES\) \{\s+if \(users\[pnj\] && String\(getDisplayName\(pnj\)\)\.toLowerCase\(\) === u\) return pnj;/);
  assert.match(SERVEUR, /  u = pnjParNomAffiche\(u\);\n\n  let ud = users\[u\];/);
  // Le suivi de statut aussi : sans cela sa bouille redevenait celle de base.
  assert.match(SERVEUR, /const u = pnjParNomAffiche\(String\(child\.attrs\.u\)\.toLowerCase\(\)\);/);
  assert.match(SERVEUR, /const targetUser = pnjParNomAffiche\(String\(msg\.attrs\.u \|\| ''\)\.toLowerCase\(\)\);/);
});

test('ses phrases varient : aucune ne revient avant que toutes soient dites', () => {
  assert.strictEqual(M.REPLIQUES.cadeauM.length, M.REPLIQUES.cadeauF.length);
  assert.ok(M.REPLIQUES.cadeauM.length >= 8 && M.REPLIQUES.cadeauN.length >= 6);
  for (const g of ['M', 'F', 'N']) M.REPLIQUES['cadeau' + g].forEach((x, i) => assert.ok(EN['melin.cadeau' + g + '.' + i], g + i));
  const n = M.REPLIQUES.cadeauM.length;
  // Garçons et filles mêlés : un tour complet sans deux fois la même tournure.
  for (let tour = 0; tour < 5; tour++) {
    const vus = new Set();
    for (let i = 0; i < n; i++) vus.add(M.replique(i % 2 ? 'cadeauM' : 'cadeauF', { nom: 'x', cadeau: 'y' }).k.split('.').pop());
    assert.strictEqual(vus.size, n);
  }
  // Et jamais deux fois de suite, même d'un tour au suivant.
  let avant = '';
  for (let i = 0; i < 200; i++) {
    const k = M.replique('cadeauN', { nom: 'x', cadeau: 'y' }).k;
    assert.notStrictEqual(k, avant);
    avant = k;
  }
});

test('« Grumpf! » : il ronchonne, puis se reprend dans son rôle', () => {
  assert.ok(M.REPLIQUES.grumpf.length >= 6 && M.REPLIQUES.grumpf.every((x) => /^Grumpf/.test(x)));
  assert.ok(M.REPLIQUES.grumpf.some((x) => /pas tout mon temps/.test(x)));
  assert.ok(M.REPLIQUES.reprise.length >= 5 && M.REPLIQUES.reprise.every((x) => /Ho ho ho !/.test(x)));
  assert.ok(M.REPLIQUES.reprise.some((x) => /je veux dire… Ho ho ho ! Dépêchons/.test(x)));
  for (const k of ['grumpf', 'reprise']) M.REPLIQUES[k].forEach((x, i) => assert.ok(EN['melin.' + k + '.' + i], k + i));
  assert.match(SERVEUR, /npcSaySequence\('peremelin', P\.salon, \[PereMelin\.replique\('grumpf'\), PereMelin\.replique\('reprise'\)\], null, 'm', 2600\);/);
  assert.match(SERVEUR, /o\.a === 'grumpf' \? pereMelinGrumpf\(P\)/);
  assert.match(LIGHT, /pmBouton\(T\("light\.pm\.grumpf", "Grumpf!"\), "pm-grumpf", function \(\) \{ pmEnvoyer\(\{ a: "grumpf" \}\); \}\);/);
});

test('avec la Mini-Frusion, une seconde phrase offre un jeu au hasard : Mini-Corridor ou Poulpi', () => {
  assert.ok(M.REPLIQUES.jeu.length >= 4 && M.REPLIQUES.jeu.every((x) => x.includes('{cadeau}')));
  assert.ok(M.REPLIQUES.jeu.some((x) => /une console sans jeu ne servirait pas à grand-chose… voici un jeu/.test(x)));
  M.REPLIQUES.jeu.forEach((x, i) => assert.ok(EN['melin.jeu.' + i], 'jeu' + i));
  assert.match(SERVEUR, /const PERE_MELIN_JEUX = \['cartoucheCorridor'\]\.concat\(PERE_MELIN_CARTOUCHES\.map\(\(c\) => c\.option\)\);/);
  assert.match(SERVEUR, /const PERE_MELIN_CARTOUCHES = \[\s+\{ option: 'cartouchePoulpi', uid: 'cart_poulpi', lot: 'cartouchePoulpi' \},\s+\{ option: 'cartoucheCostomate', uid: 'cart_costomate', lot: 'cartoucheCostomate' \},\s+\];/);
  assert.match(SERVEUR, /if \(lot\.type === 'frusion' && !PERE_MELIN_JEUX\.some\(\(o\) => userOwnsGameFeature\(user, o\)\)\) \{\s+setTimeout\(\(\) => pereMelinJeuOffert\(g, u\), PERE_MELIN_JEU_MS\);/);
  const jeu = /function pereMelinJeuOffert\(g, u, hasard\) \{[\s\S]*?\n\}/.exec(SERVEUR)[0];
  // Jamais deux fois : le tirage ne porte que sur les jeux qui lui manquent.
  assert.match(jeu, /const libres = PERE_MELIN_JEUX\.filter\(\(o\) => !userOwnsGameFeature\(user, o\)\);\s+if \(libres\.length < PERE_MELIN_JEUX\.length\) return;/);
  // Qui a déjà une cartouche ne reçoit que la console.
  assert.match(jeu, /const option = libres\[Math\.floor\(\(hasard \|\| Math\.random\)\(\) \* libres\.length\) % libres\.length\];/);
  assert.match(jeu, /purchaseShopPack\(user, u, pack\.id, \{ offert: true \}\)/);
  assert.match(jeu, /if \(hors\) pereMelinDonnerCartouche\(u, user, \{ type: hors\.lot, option \}\);/);
  assert.match(jeu, /PereMelin\.replique\('jeu', \{ nom, cadeau: PereMelin\.lot\(typeLot\) \}\)/);
  assert.match(jeu, /cd="\$\{typeLot\}">/);
});

test('Poulpi sort de la hotte par son option, pas par son article de boutique', () => {
  // En rayon depuis le 25 décembre 2026 ; la hotte la donne toujours par l'option, une seule fois dans le menu.
  const option = /cartouchePoulpi: \{[^}]*\}/.exec(SERVEUR)[0];
  assert.match(option, /shopId: 640104/);
  assert.match(option, /reserve: true/);
  assert.match(SERVEUR, /&& !PERE_MELIN_CARTOUCHES\.some\(\(c\) => c\.option === p\.gameFeature\)/);
  // Dans le menu du meneur : « g<option> », au rayon Cartouches, grisée pour qui l'a.
  assert.match(SERVEUR, /v: 'g' \+ c\.option, nom: GAME_FEATURES\[c\.option\]\.name, rayon: nomRayon\('Cartouches', lang\), ico: \{ t: c\.lot \},/);
  assert.match(SERVEUR, /const fin = liste\.map\(\(a\) => a\.rayon\)\.lastIndexOf\(hors\[0\]\.rayon\);/);
  assert.match(SERVEUR, /\.concat\(PERE_MELIN_CARTOUCHES\.filter\(\(c\) => userOwnsGameFeature\(users\[u\], c\.option\)\)\.map\(\(c\) => 'g' \+ c\.option\)\),/);
  assert.match(SERVEUR, /\? \{ error: `\$\{getDisplayName\(u\)\} a déjà « \$\{GAME_FEATURES\[hors\.option\]\.name\} »` \} : \{ type: hors\.lot, option: hors\.option \};/);
  // Donnée : l'option, sa ligne d'historique, et le compte de cadeaux comme pour tout lot.
  assert.match(SERVEUR, /function pereMelinDonnerCartouche\(u, user, lot\) \{\s+grantGameFeature\(u, user, lot\.option\);/);
  assert.ok(EN['melin.lot.cartouchePoulpi']);
  const HIST = require(path.join(__dirname, '..', 'i18n-serveur', 'en', 'historique.js'));
  assert.match(JSON.stringify(HIST), /historique\.pereMelin\.cartouchePoulpi/);
  // Son icône dans le salon et dans le menu : la cartouche, avec l'illustration de Poulpi.
  const LIGHT = fs.readFileSync(path.join(__dirname, '..', 'public', 'light.html'), 'utf8');
  assert.match(LIGHT, /cartouchePoulpi: '<span class="cadeau-ico cartouche">[\s\S]{0,260}\/frutiz\/cartouches\/poulpi\.webp/);
  // Costomate Symphonie, de même : en rayon, et dans la hotte par son option, avec son illustration.
  assert.match(/cartoucheCostomate: \{[^}]*\}/.exec(SERVEUR)[0], /shopId: 640005/);
  assert.ok(EN['melin.lot.cartoucheCostomate']);
  assert.match(JSON.stringify(HIST), /historique\.pereMelin\.cartoucheCostomate/);
  assert.match(LIGHT, /cartoucheCostomate: '<span class="cadeau-ico cartouche">[\s\S]{0,260}\/frutiz\/cartouches\/costomate\.webp/);
});

test('un cadeau a son image dans l’historique, et Père Melin écrit en rouge foncé', () => {
  // L'historique : les entrées de Père Melin (type « Salons ») montrent le dessin du cadeau.
  assert.match(SERVEUR, /const KIND_CADEAU = \{ icone: 'histo_cadeau', titre: 'Cadeau', ext: 'png' \};/);
  assert.match(SERVEUR, /return \/\^historique\\\.pereMelin\\\.\/\.test\(String\(\(e && e\.k\) \|\| ''\)\) \? KIND_CADEAU : null;/);
  assert.match(SERVEUR, /\(t === USER_LOG_TYPE\.CHAT && kindCadeau\(e\)\) \|\| kinds\[t\] \|\| defaut;/);
  const png = fs.readFileSync(path.join(R, 'public/fb/histo_cadeau.png'));
  assert.equal(Math.max(png.readUInt32BE(16), png.readUInt32BE(20)), 168);
  assert.equal(png[25], 6, 'transparent');
  // Le salon : sa ligne entière en rouge, avec un filet blanc.
  assert.match(LIGHT, /String\(o\.from \|\| ""\)\.toLowerCase\(\) === "père melin" \? " pere-melin" : ""/);
  // Posés à même la ligne : le mode nuit ne les repeint pas, le rouge reste foncé.
  assert.match(LIGHT, /n\.style\.color = "#B70000";/);
  // Sans contour : un filet blanc faisait paraître la ligne rose.
  assert.doesNotMatch(LIGHT, /FILET_MELIN|n\.style\.webkitTextStroke/);
  assert.doesNotMatch(lire('public/nuit.css'), /pere-melin/);
});

test('il neige dans la fenêtre des bouilles tant que Père Melin est dans le salon', () => {
  const maj = /function majNeige\(salon\) \{[\s\S]*?\n  \}/.exec(LIGHT)[0];
  // Sa présence se lit dans la liste du salon ; la nappe se pose une fois, la classe la montre.
  assert.match(maj, /Object\.keys\(state\.usersByRoom\[salon\] \|\| \{\}\)\.some\(/);
  assert.match(maj, /=== "peremelin"/);
  assert.match(maj, /z\.classList\.toggle\("neige", la\);/);
  // Le panneau mobile suit le salon regardé, chaque cadre du bureau le sien.
  assert.match(maj, /if \(salon === state\.room\) zones\.push\(document\.querySelector\("#bouille-overlay"\)\);/);
  assert.match(maj, /if \(cadres\[salon\]\) zones\.push\(dansCadre\(cadres\[salon\], "bouille-overlay"\)\);/);
  assert.match(LIGHT, /majNeige\(salon\);/);
  assert.match(LIGHT, /majNeige\(state\.room\);/);
  // La nappe ne prend aucun clic, et ne se voit que sous `.neige`.
  const nappe = /#bouille-overlay \.neige-melin \{[^}]*\}/.exec(LIGHT)[0];
  assert.match(nappe, /display: none;/);
  assert.match(nappe, /url\(\/fb\/neige-melin\.svg\?v=1\)/);      // un dessin : la nuit ne le repeint pas
  assert.ok(fs.existsSync(path.join(R, "public/fb/neige-melin.svg")));
  assert.match(nappe, /pointer-events: none;/);
  // Sur le bureau seulement : sur mobile la zone recouvre le fil.
  assert.doesNotMatch(LIGHT, /#bouille-overlay\.neige \.neige-melin \{ display: block; \}/);
  assert.match(lire('public/bureau-frutiz.css'), /#bouille-overlay\.neige \.neige-melin \{ display: block; \}/);
  assert.match(lire('public/bureau-frutiz.css'), /#bouille-overlay\.neige \{ position: relative; \}/);
});

// ── LE TIRAGE : tous les présents, avec des chances en plus ──
// Les fonctions du serveur, sorties telles quelles et jouées avec un faux salon.
function tirage() {
  const a = SERVEUR.indexOf('const PERE_MELIN_CHANCES');
  const b = SERVEUR.indexOf("// 'M', 'F' ou 'N'", a);
  const c = SERVEUR.indexOf('function pereMelinTirer(P, hasard)');
  const d = SERVEUR.indexOf('// Le cadeau est-il donnable', c);
  assert.ok(a > 0 && b > a && c > 0 && d > c);
  return new Function('channels', 'users', 'NPC_USERNAMES', 'PERE_MELIN_TIRES', 'PERE_MELIN_FOULE', 'npcChannel', 'PereMelin', 'npcSaySequence',
    SERVEUR.slice(a, b) + SERVEUR.slice(c, d) + 'return { pereMelinCandidats, pereMelinTirer };');
}
test('le tirage : tous les présents sont candidats ; parler donne 1 chance de plus, une réponse clé 5', () => {
  const noms = ['a', 'b', 'c', 'd', 'e'];
  const users = Object.fromEntries(noms.concat(['peremelin']).map((n) => [n, {}]));
  const channels = { s: { users: new Set(noms.concat(['peremelin', 'fantome'])) } };
  const F = tirage()(channels, users, new Set(['peremelin']), 3, 3, {}, M, () => {});
  const P = { salon: 's', sages: new Set(['a']), parle: new Set(['a', 'b']), elus: [] };
  // Ni le bot ni un inconnu ; a : 6 chances, b : 2, les muets : 1.
  assert.deepStrictEqual(F.pereMelinCandidats(P), [
    { u: 'a', chances: 6 }, { u: 'b', chances: 2 }, { u: 'c', chances: 1 }, { u: 'd', chances: 1 }, { u: 'e', chances: 1 }]);
  // Personne n'a rien dit : on tire quand même, trois Frutiz différents.
  const muet = { salon: 's', sages: new Set(), parle: new Set(), elus: [] };
  assert.strictEqual(F.pereMelinTirer(muet).ok, true);
  assert.strictEqual(new Set(muet.elus).size, 3);
  // Sur beaucoup de tirages, « a » sort bien plus souvent que « b », et « b » que « c ».
  const sorti = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < 4000; i++) { F.pereMelinTirer(P); const u = P.elus[0]; if (sorti[u] !== undefined) sorti[u]++; }
  assert.ok(sorti.a > sorti.b * 2 && sorti.b > sorti.c * 1.4, JSON.stringify(sorti));
  // Un salon vide ne tire rien.
  assert.strictEqual(F.pereMelinTirer({ salon: 'nulle-part', sages: new Set(), parle: new Set(), elus: [] }).ok, false);
  // La fenêtre liste les candidats et leurs chances.
  assert.match(LIGHT, /"light\.pm\.candidats"/);
  assert.match(LIGHT, /\}\)\.disabled = !presents\.length;/);
});

// ── « /gift » ──
test('« /gift » : un cadeau au Frutiz de son choix, et fermer la fenêtre le renvoie', () => {
  // Les mêmes quatre meneurs, la même porte.
  assert.match(SERVEUR, /const gift = \/\^\\\/gift\(\\s\|\$\)\/i\.test\(brut\);/);
  assert.match(SERVEUR, /const souci = gift \? pereMelinGiftCommande\(g, brut\.slice\(PERE_MELIN_GIFT\.length\)\.trim\(\), quiMene\)/);
  // La hotte sans les kikooz ; Zibal n'est dans aucune liste de cadeaux.
  assert.match(SERVEUR, /const pereMelinGiftCatalogue = \(lang\) => pereMelinCatalogue\(lang\)\.filter\(\(a\) => a\.v\.charAt\(0\) !== 'k'\);/);
  const cartouches = /const PERE_MELIN_CARTOUCHES = \[[\s\S]*?\];/.exec(SERVEUR)[0];
  assert.ok(!/zibal/i.test(cartouches));
  // (en boutique depuis le 25 décembre 2026, mais écartée de la hotte)
  assert.match(SERVEUR, /estPackEnRayon\(p\) && p\.gameFeature !== 'cartoucheZibal'/);
  // Seulement à un présent du salon ; pas de kikooz par cette porte.
  assert.match(SERVEUR, /if \(!users\[u\] \|\| !pereMelinPresents\(P\.salon\)\.includes\(u\)\) return \{ ok: false/);
  assert.match(SERVEUR, /if \(String\(v \|\| ''\)\.charAt\(0\) === 'k'\) return \{ ok: false/);
  // Il entre sans boniment ; fermer le fait sortir aussitôt, sans au revoir.
  assert.match(SERVEUR, /P = pereMelinPassage = \{ salon: g, mode: 'gift',/);
  assert.match(SERVEUR, /if \(o\.a === 'fermer'\) \{ pereMelinPartir\(P, false\); return null; \}/);
  // Les deux commandes ne se marchent pas dessus.
  assert.match(SERVEUR, /if \(P && P\.mode === 'gift'\) return 'Père Melin est occupé/);
  assert.match(SERVEUR, /if \(P && P\.mode !== 'gift'\) return 'Père Melin est déjà en tournée/);
  // La fenêtre : sa commande, et sa fermeture (la croix, le bouton, le bureau).
  assert.match(LIGHT, /\(pm\.mode === "gift" \? "\/gift " : "\/peremelin "\)/);
  assert.match(LIGHT, /function pmFermee\(\) \{\s+if \(!pm \|\| pm\.mode !== "gift" \|\| !pm\.vu\) return;\s+pmEnvoyer\(\{ a: "fermer" \}\);/);
  assert.match(LIGHT, /document\.addEventListener\("fb:fenetre-fermee", function \(ev\) \{ if \(ev\.detail === "pm-panel"\) pmFermee\(\); \}\);/);
  assert.match(BUREAU, /new CustomEvent\('fb:fenetre-fermee', \{ detail: idPanneau \}\)/);
});

test('la fenêtre « /gift » ne se rebâtit pas quand son état n’a pas changé (un message du salon ne la fait plus sauter)', () => {
  const corps = /function pmPeindreGift\(d\) \{([\s\S]*?)\n  \}\n/.exec(LIGHT)[1];
  // Même état : on sort AVANT de refermer la liste ou de vider les rangs.
  assert.match(corps, /var empreinte = JSON\.stringify\(d\);\s+if \(pm\.vu && pm\.empreinte === empreinte\) \{ pm\.vu = d; return; \}\s+pm\.empreinte = empreinte;/);
  assert.ok(corps.indexOf('pm.empreinte === empreinte') < corps.indexOf('pmFermerListe()'));
  assert.ok(corps.indexOf('pm.empreinte === empreinte') < corps.indexOf('pm.elus.textContent = ""'));
  // Une fenêtre rouverte repart de zéro.
  assert.match(LIGHT, /pm\.pour = ""; pm\.empreinte = "";\s+pmMontrer\(true\);/);
});
