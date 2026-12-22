'use strict';
/*
 * `win.Alert` (main.swf 0x82c45) — LA POPIN DE TOUT LE PARC
 * ════════════════════════════════════════════════════════
 *
 * `_global.openAlert(texte, titre)` monte une `box.Alert`, et `win.Alert
 * extends WinStandard` : ce n'est pas un cartouche à part, c'est UNE FENÊTRE
 * de plus, avec le bandeau et le liseré des autres. C'est elle qu'on voit à
 * l'achat en boutique, à l'arrivée d'une demande de discussion privée, à
 * l'appel au modérateur — partout où le parc pose une question.
 *
 *   init()      flResizable = false ; topIconList.splice(0, 3) — pas un
 *               bouton dans le bandeau : on répond, on ne referme pas.
 *               puis setAlert(info) et moveToCenter().
 *   setAlert()  deux documents empilés :
 *                 `frameDoc`    cpDocument frSystem, min {w:200, h:80} ;
 *                 `frameButton` cpDocument frSystem, min {w:200, h:24},
 *                               marge y {min:8, ratio:1}, dont la ligne est
 *                               `spacer(big 1)` puis, POUR CHAQUE bouton, un
 *                               `butPushStandard` suivi d'un autre spacer —
 *                               deux boutons se répartissent donc entre trois
 *                               espaces élastiques.
 *
 * `butPushStandard` (#465) est la gélule de 16 px : anneau `#F28687`, fond
 * `#FFAAAD`, encre `#660000`, éclat `#FFEAEC` en haut et à droite — la même
 * que « valider » de l'éditeur de bouille et « créer un salon ».
 *
 * AUJOURD'HUI, deux habits, au choix de Sykka : ce qui alarme (modération,
 * refus) est ROUGE ; le reste prend le BLANC d'une fenêtre de salon, vide de
 * son contenu. Sur le bureau, de vraies fenêtres ; ailleurs, la popin.
 */

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const LIGHT = fs.readFileSync(path.join(ROOT, 'public/light.html'), 'utf8');
const CSS = LIGHT.slice(LIGHT.indexOf('#fp-popin-backdrop'),
  LIGHT.indexOf('/* ══ « MA FRUTIBOUILLE »'));

const BUREAU = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.js'), 'utf8');
const CSS_BUREAU = fs.readFileSync(path.join(ROOT, 'public/bureau-frutiz.css'), 'utf8');

test('le blanc d’une fenêtre de salon, avec sa croix', () => {
  assert.match(CSS, /\.fp-popin \{[^}]*background: #FFFFFF; border: 1px solid #6C6C6C; border-radius: 10px;/);
  const f = LIGHT.slice(LIGHT.indexOf('  function frutiConfirm(opts) {'), LIGHT.indexOf('  function buyShopItem(btn) {'));
  assert.match(f, /class="qa-tete"/, 'la tête des autres fenêtres');
  assert.match(f, /\[data-a="croix"\]'\)\.addEventListener\("click", function \(\) \{ close\(false\); \}\)/, 'la croix vaut « non »');
  assert.match(CSS_BUREAU, /\.fb-nom-panneau\.fb-blanc:not\(#_\) \{\s*background: #FFFFFF;/);
});

test('ce qui alarme est rouge, le reste est blanc', async () => {
  const vu = [];
  const src = LIGHT.slice(LIGHT.indexOf('  var questionsOuvertes = {};'), LIGHT.indexOf('  function buyShopItem(btn) {'));
  const ouvrir = (habit) => (titre, html, oui, non, faire, refuser) => {
    vu.push({ habit, titre, non, faire }); return refuser;
  };
  const BF = { actif: () => true, questionBlanche: ouvrir('blanc') };
  const frutiConfirm = new Function('window', 'BureauFrutiz', 'fenetreRouge', 'T',
    src + 'return frutiConfirm;')({ BureauFrutiz: BF }, BF, ouvrir('rouge'), (k, fr) => fr);
  const a = frutiConfirm({ title: 'Boutique', message: 'Acheter ?' });
  const b = frutiConfirm({ title: 'Bannir', message: 'Bannir ?', rouge: true });
  assert.deepEqual(vu.map((v) => v.habit), ['blanc', 'rouge']);
  // La même question reposée remplace la première, qui vaut « non ».
  const c = frutiConfirm({ title: 'Boutique', message: 'Acheter ?' });
  assert.equal(await a, false);
  vu[2].faire(); vu[1].faire();
  assert.equal(await c, true); assert.equal(await b, true);
  // Rien à demander : un seul bouton.
  frutiConfirm({ title: 'Salon', message: 'Prévenus.', sansAnnuler: true });
  assert.equal(vu[3].non, '');
});

test('la modération, les refus et le loup-garou passent par le rouge', () => {
  assert.match(LIGHT, /function confirmerModo\(titre, question, faire\) \{\s*frutiConfirm\(\{\s*title: titre, message: question, rouge: true,/);
  assert.match(LIGHT, /message: xmlEscape\(boTxt\), rouge: true,/);
  assert.match(BUREAU, /function refuserAppel\(texte\) \{\s*questionRouge\(/);
  assert.doesNotMatch(LIGHT, /[^\w.]confirm\(T\(/, 'plus de boîte du navigateur');
});

test('l’achat en boutique dit ce que dit `shop.confirm_buy`', () => {
  /* lang_french.as 505 :
       « Êtes-vous sûr de vouloir acheter "$n" pour $p kikooz ? »
     Des guillemets droits autour du nom, et RIEN en gras — le portage mettait
     le nom en vert et le prix en gras. */
  assert.match(LIGHT, /message: T\("light\.boConfirmerAchat", 'Êtes-vous sûr de vouloir acheter "\{nom\}" pour \{prix\} kikooz \?',\s*\n\s*\{ nom: xmlEscape\(it\.name\), prix: Number\(it\.price\) \|\| 0 \}\),/);
  assert.match(LIGHT, /okLabel: T\("light\.acheter", "Acheter"\),\s*\n\s*cancelLabel: T\("light\.annuler", "Annuler"\),/);
  assert.ok(!/« <strong>" \+ xmlEscape\(it\.name\)/.test(LIGHT), 'plus de nom en gras vert');
});

test('une seule popin pour les deux présentations', () => {
  // Le light s'en sert pour la boutique et les dons. (L'appel au modérateur,
  // sur le bureau, a désormais sa petite fenêtre rouge : `questionRouge`.)
  assert.match(LIGHT, /window\.frutiConfirm = frutiConfirm;/);
  assert.match(BUREAU, /function questionRouge\(titre, html, oui, non, faire, refuser\) \{/);
});

/* ── L'EMOTE « LARME » ─────────────────────────────────────────────────────
 *
 * `actionList` compte treize animations, et les deux dernières ne se
 * ressemblent pas : la 11 (`pleurer`) est la grosse crise — les yeux fermés,
 * le compteur à quatre tours — et la 12 (`larme`) une seule larme, l'œil
 * triste, jouée une fois. `lang_french.as` les nomme séparément :
 * `chat.action["11"] = "pleure"`, `["12"] = "laisse couler une larme"`.
 *
 * Le portage les envoyait TOUTES DEUX sur l'animation 11 : taper « larme »
 * donnait un sanglot. Le libellé, lui, était déjà le bon — d'où un décalage
 * entre ce qu'on lisait et ce qu'on voyait.
 */

test('« larme » joue la larme, pas le sanglot', () => {
  assert.match(LIGHT, /add\("larme", "laisse couler une larme", \[":'\(", ";\(", "larme", "snif"\]\);/);
  assert.match(LIGHT, /add\("pleurer", "pleure", \[':-"\(', ";\(\(", "pleure", "ouin"\]\);/);
  // L'indice de `playAnim` : 11 pour l'un, 12 pour l'autre. (La table s'est
  // allongée depuis — beurk, jutsu, tousse ; ces deux-là ne bougent pas.)
  assert.match(LIGHT, /pleurer:11, larme:12,/);
  assert.match(LIGHT, /pleurer:"pleure", larme:"laisse couler une larme",/);
  // Et le moteur connaît bien les deux pellicules.
  const MOTEUR = fs.readFileSync(path.join(ROOT, 'public/js/bouille-moteur.js'), 'utf8');
  assert.match(MOTEUR, /'miam', 'pleure', 'larme', 'beurk'/);
  assert.match(MOTEUR, /face\.allerImage\('larme', false\);/);
});
