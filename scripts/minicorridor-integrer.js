#!/usr/bin/env node
'use strict';
/*
 * MINICORRIDOR — du jeu de Sykka à la page du parc.
 *
 *   node scripts/minicorridor-integrer.js            écrit public/corridor/corridor.js et assets.js
 *   node scripts/minicorridor-integrer.js --verifier  ne touche à rien : dit si public/corridor est à jour
 *
 * « Mini Corridor » est un remake en JavaScript pur (canvas 2D, sans moteur)
 * du jeu Flash du même nom : formes, police et positions extraites du SWF, la
 * logique traduite de l'ActionScript. Son auteur, Sykka, le publie sur GitHub
 * (https://github.com/Sykka/MiniCorridor) ; ses fichiers sont gardés TELS QUELS
 * dans sources/minicorridor/ (voir NOTES.md à côté). Le parc ne les réécrit
 * pas : il y pose une courte liste de RETOUCHES, toutes ici, chacune ancrée
 * sur un texte précis du fichier d'origine — une nouvelle version de l'auteur
 * se réintègre en relançant ce script, et une retouche dont l'ancre a bougé
 * s'arrête net en la nommant.
 *
 * LE JEU EST DÉJÀ FAIT POUR ÊTRE BRANCHÉ : `window.MiniCorridorConfig`
 * (canPlay, submitScore, onGameStart, onGameEnd — README de l'auteur). La
 * page du parc (public/corridor/index.html) s'en sert telle quelle. Les
 * retouches ne font donc que quatre choses, sans toucher à la mécanique :
 *
 *   · LES LANGUES. Les textes du jeu sont ceux du SWF : des tracés de glyphes
 *     de sa police embarquée (« Perdu ! », « Felicitation ! »…) et des champs
 *     en Verdana (les boutons, l'aide). En anglais, chacun se lit dans le
 *     dictionnaire (/corridor/lang/en.js, clés `corridor.texte.<id>` et
 *     `corridor.champ.<id>`) ; en français rien ne change, pas un pixel. La
 *     police du SWF n'embarque que les lettres dont le jeu avait besoin : une
 *     lettre qui manque s'écrit en Verdana plutôt que de laisser un trou (les
 *     traductions sont choisies pour ne pas en avoir besoin).
 *   · LE RELEVÉ DE PARTIE, pour la trace de l'admin : le nombre de chocs
 *     contre les parois et la durée, remis à `submitScore` avec le score.
 *   · LE FORMAT CARRÉ, pour le téléphone tenu debout : la scène prend la forme
 *     de sa toile, et l'aire de jeu s'étire en hauteur — le dessin seulement
 *     (le détail est plus bas, devant ces retouches-là).
 *   · LA POIGNÉE DE TEST (`MiniCorridor.etat()`), sur un poste local seulement.
 */
const fs = require('fs');
const path = require('path');

const RACINE = path.join(__dirname, '..');
const SOURCE = path.join(RACINE, 'sources/minicorridor/src');
const SORTIE = path.join(RACINE, 'public/corridor');

/*
 * Une retouche : { nom, cherche, remplace, fois = 1 }. `cherche` est un texte
 * EXACT du fichier d'origine, qui doit s'y trouver `fois` fois — ni plus, ni
 * moins — sans quoi le script s'arrête.
 */
const RETOUCHES = [
  {
    nom: 'l’hôte et les langues',
    cherche: "const A=window.CORRIDOR_ASSETS;\n",
    remplace: "const A=window.CORRIDOR_ASSETS;\n"
      + "// [Frutiparc] La page du parc pose MINICORRIDOR_HOTE avant ce fichier (voir scripts/minicorridor-integrer.js).\n"
      + "const HOTE=window.MINICORRIDOR_HOTE||{};\n"
      + "// [Frutiparc] La traduction d'un texte du jeu (/js/i18n.js) : vide en français — on dessine alors l'original.\n"
      + "const TR=cle=>(typeof window.T==='function'?window.T(cle,''):'')||'';\n",
  },
  {
    nom: 'un texte fixe (tracé de glyphes) se retrace dans la langue du joueur',
    cherche: "function stext(id,cx){ // DefineText\n  const t=A.texts[id];ctx.save();mat(t.m);\n",
    remplace: "function stext(id,cx){ // DefineText\n  const t=A.texts[id];ctx.save();mat(t.m);\n"
      + "  // [Frutiparc] Traduit : la même police, la même taille, à la place de l'original.\n"
      + "  const tr=TR('corridor.texte.'+id);\n"
      + "  if(tr){const [col,x0,y,size,gl]=t.recs[0],s=size/51.2,larg=q=>{let w=0;for(const ch of q){const i=FI[ch];w+=i===undefined?size*.3:F.adv[i]*s}return w};\n"
      + "    // (Un titre reste centré ; un libellé — il finit par « : » — reste collé à ce qui le suit.)\n"
      + "    let x=x0+(gl.reduce((w,g)=>w+g[1],0)-larg(tr))*(/:\\s*$/.test(tr)?1:.5);\n"
      + "    for(const ch of tr){const i=FI[ch];if(i===undefined){x+=horsPolice(ch,x,y,size,cxc(col,cx));continue}glyph(i,x,y,size,cxc(col,cx));x+=F.adv[i]*s}\n"
      + "    ctx.restore();return}\n",
  },
  {
    nom: 'une lettre que la police du SWF n’a pas s’écrit en Verdana',
    cherche: "function stext(id,cx){ // DefineText\n",
    remplace: "// [Frutiparc] La police embarquée ne porte que les lettres du jeu d'origine : celle qui manque\n"
      + "// s'écrit en Verdana grasse, à la même place, plutôt que de laisser un trou. Rend sa largeur.\n"
      + "function horsPolice(ch,x,y,size,color){\n"
      + "  if(ch===' ')return size*.3;\n"
      + "  ctx.save();ctx.font='bold '+(size*.78)+'px '+VERD;ctx.fillStyle=color;ctx.textAlign='left';ctx.fillText(ch,x,y);\n"
      + "  const w=ctx.measureText(ch).width;ctx.restore();return w;\n"
      + "}\n"
      + "function stext(id,cx){ // DefineText\n",
  },
  {
    nom: 'un champ dans la police du SWF : pas de trou non plus',
    cherche: "for(const ch of String(txt)){const i=FI[ch];if(i===undefined){x+=e.s*.3;continue}glyph(i,x,y,e.s,cxc(e.c,cx));x+=F.adv[i]*s}",
    remplace: "for(const ch of String(txt)){const i=FI[ch];if(i===undefined){x+=horsPolice(ch,x,y,e.s,cxc(e.c,cx));continue}glyph(i,x,y,e.s,cxc(e.c,cx));x+=F.adv[i]*s} // [Frutiparc] horsPolice",
  },
  {
    nom: 'un champ en Verdana (boutons, aide) se lit dans la langue du joueur',
    cherche: "  ctx.font=`${bold?'bold ':''}${e.s}px ${VERD}`;ctx.fillStyle=cxc(e.c,cx);\n",
    remplace: "  // [Frutiparc] Traduit : les lignes du dictionnaire remplacent celles du SWF (« \\n » sépare deux lignes).\n"
      + "  {const tr=TR('corridor.champ.'+id);if(tr){lines.length=0;lines.push(...tr.split('\\n'))}}\n"
      + "  ctx.font=`${bold?'bold ':''}${e.s}px ${VERD}`;ctx.fillStyle=cxc(e.c,cx);\n",
  },
  {
    nom: 'le rang s’écrit dans la langue du joueur',
    cherche: "const fmtPos=p=>typeof p==='number'?p+(p===1?'er':'ème'):String(p);",
    remplace: "const fmtPos=p=>typeof p==='number'?(HOTE.ordinal?HOTE.ordinal(p):p+(p===1?'er':'ème')):String(p); // [Frutiparc] HOTE.ordinal",
  },
  {
    nom: 'le relevé : les chocs et l’heure du départ',
    cherche: "validate:false,gameover:false,oldTimer:performance.now(),",
    remplace: "validate:false,gameover:false,chocs:0,t0:performance.now()/*[Frutiparc] le relevé*/,oldTimer:performance.now(),",
  },
  {
    nom: 'le relevé : un choc compté',
    cherche: "G.vity=-dif/8;G.score-=100;G.flash=1;",
    remplace: "G.vity=-dif/8;G.score-=100;G.flash=1;G.chocs++; // [Frutiparc] le relevé",
  },
  {
    nom: 'le relevé part avec le score',
    cherche: "try{pos=await CFG.submitScore(sc)}",
    remplace: "try{pos=await CFG.submitScore(sc,{chocs:game.chocs,duree:Math.round(performance.now()-game.t0)})} // [Frutiparc] le relevé\n    ",
  },
  {
    nom: 'la partie perdue dit aussi son relevé',
    cherche: "CFG.onGameEnd&&CFG.onGameEnd({result:'perdu',score:Math.round(G.score)})}",
    remplace: "CFG.onGameEnd&&CFG.onGameEnd({result:'perdu',score:Math.round(G.score),chocs:G.chocs,duree:Math.round(performance.now()-G.t0)})} // [Frutiparc] le relevé",
  },
  /*
   * LE FORMAT CARRÉ. Le SWF fait 400 × 232 : sur un téléphone tenu debout, c'est
   * une bande au milieu de l'écran, et un vaisseau de quelques pixels sous le
   * doigt. La page du parc y donne à la toile un cadre CARRÉ (comme Minipixiz ou
   * MiniWave) et le jeu suit la forme de sa toile : la scène fait H unités de
   * haut pour 400 de large — 232, ou davantage. On ne rogne rien et la logique
   * ne bouge pas d'une virgule (même tunnel, mêmes vitesses, mêmes chocs : un
   * score au carré vaut un score au format du SWF) ; seul le DESSIN change :
   *   · l'aire de jeu (400 × 200) s'ÉTIRE en hauteur de KY, tunnel compris, et le
   *     vaisseau grandit d'autant — sa hauteur reste celle que les chocs mesurent ;
   *   · le bandeau du bas (score, boutons) descend de DB ;
   *   · le menu, l'aide et le panneau de fin se recentrent de DM ;
   *   · le doigt se lit en unités de jeu (sa hauteur à l'écran, ramenée par KY).
   * Au format du SWF, DB = DM = 0 et KY = 1 : pas un pixel ne change.
   */
  {
    nom: 'le format carré : la hauteur de la scène et ce qui en découle',
    cherche: "const W=400,SH=232,cv=document.getElementById('cv'),ctx=cv.getContext('2d');\n",
    remplace: "const W=400,SH=232,cv=document.getElementById('cv'),ctx=cv.getContext('2d');\n"
      + "// [Frutiparc] LE FORMAT CARRÉ : la scène prend la forme de la toile — H unités de haut pour W de large,\n"
      + "// 232 comme le SWF, ou davantage (téléphone tenu debout). Le bandeau du bas descend de DB, les écrans\n"
      + "// se recentrent de DM, l'aire de jeu s'étire en hauteur de KY. La logique, elle, ne change pas.\n"
      + "let H=SH,DB=0,DM=0,KY=1;\n",
  },
  {
    nom: 'le format carré : la scène se mesure sur la toile, à chaque image',
    cherche: "ctx.setTransform(w/W,0,0,h/SH,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,W,SH);",
    remplace: "// [Frutiparc] le format carré — à deux unités près, c'est le format du SWF, tel quel.\n"
      + "  H=r.width>0?W*r.height/r.width:SH;if(!(H>SH+2))H=SH;DB=H-SH;DM=DB/2;KY=(200+DB)/200;\n"
      + "  ctx.setTransform(w/W,0,0,h/H,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);",
  },
  {
    nom: 'le format carré : le bandeau du bas descend',
    cherche: "  shape(35); // bandeau du bas\n",
    remplace: "  at(0,DB,()=>shape(35)); // bandeau du bas — [Frutiparc] descendu de DB\n",
  },
  {
    nom: 'le format carré : le menu',
    cherche: "    button(392.7,216.5,'jouer',start);button(292.6,216.5,'aide',()=>scene='aide');\n"
      + "    at(31,-6.1,()=>stext(42));at(31,-11.1,()=>stext(43));\n",
    remplace: "    button(392.7,216.5+DB,'jouer',start);button(292.6,216.5+DB,'aide',()=>scene='aide'); // [Frutiparc] DB, DM\n"
      + "    at(31,-6.1+DM,()=>stext(42));at(31,-11.1+DM,()=>stext(43));\n",
  },
  {
    nom: 'le format carré : l’aide, son bouton',
    cherche: "    button(392.7,216.5,'retour',goMenu);\n",
    remplace: "    button(392.7,216.5+DB,'retour',goMenu); // [Frutiparc] DB, DM\n",
  },
  {
    nom: 'le format carré : l’aide, ses lignes',
    cherche: "      .forEach(([id,x,y])=>at(x,y,()=>edit(id,'')));\n",
    remplace: "      .forEach(([id,x,y])=>at(x,y+DM,()=>edit(id,'')));\n",
  },
  {
    nom: 'le format carré : le fond, le score et le tunnel',
    cherche: "    shape(27); // fond vert (clip \"mask\" posé en profondeur 2)\n"
      + "    at(2,190.2,()=>at(0,0,()=>at(2,0,()=>edit(57,G.affScore,flashCx(G.flash)))));\n"
      + "    ctx.save();ctx.beginPath();ctx.rect(0,0,400,200);ctx.clip();\n",
    remplace: "    at(0,0,()=>shape(27),1,KY); // fond vert (clip \"mask\" posé en profondeur 2) — [Frutiparc] étiré de KY\n"
      + "    at(2,190.2+DB,()=>at(0,0,()=>at(2,0,()=>edit(57,G.affScore,flashCx(G.flash)))));\n"
      + "    ctx.save();ctx.beginPath();ctx.rect(0,0,400,200*KY);ctx.clip();ctx.scale(1,KY); // [Frutiparc] le tunnel s'étire avec l'aire\n",
  },
  {
    nom: 'le format carré : le vaisseau',
    cherche: "if(s.alive){ctx.save();ctx.translate(s.x,s.y);ctx.rotate(s.rot*Math.PI/180);shape(1);",
    remplace: "// [Frutiparc] Le vaisseau grandit comme l'aire : sa hauteur à l'écran reste celle que les chocs mesurent.\n"
      + "    if(s.alive){ctx.save();ctx.translate(s.x,s.y*KY);ctx.rotate(s.rot*Math.PI/180);ctx.scale(KY,KY);shape(1);",
  },
  {
    nom: 'le format carré : le panneau de fin glisse jusqu’au milieu de l’aire',
    cherche: "      at(81,panelY(panel.f),()=>shape(5));\n      if(panel.f>=5){\n",
    remplace: "      // [Frutiparc] Il part du même endroit (hors de la scène) et s'arrête DM plus bas : au milieu de l'aire.\n"
      + "      const DP=DM*(panelY(panel.f)-PANEL_Y[0])/(PANEL_Y[5]-PANEL_Y[0]);\n"
      + "      at(81,panelY(panel.f)+DP,()=>shape(5));\n      if(panel.f>=5){\n        ctx.save();ctx.translate(0,DP);\n",
  },
  {
    nom: 'le format carré : le bouton du panneau',
    cherche: "        button(239.8,135.8,'retour',goMenu);\n",
    remplace: "        ctx.restore();button(239.8,135.8+DP,'retour',goMenu); // [Frutiparc] DP\n",
  },
  {
    nom: 'le format carré : un point de l’écran, en unités de scène',
    cherche: "y:(e.clientY-r.top)/r.height*SH}};",
    remplace: "y:(e.clientY-r.top)/r.height*H}}; // [Frutiparc] H",
  },
  {
    nom: 'le format carré : la hauteur du doigt, en unités de jeu',
    cherche: "const p=toStage(ts[0]);touch={y:p.y,boost:p.x>W/2};",
    remplace: "const p=toStage(ts[0]);touch={y:p.y/KY,boost:p.x>W/2}; // [Frutiparc] KY",
  },
  {
    nom: 'la poignée de test, sur un poste local seulement',
    cherche: "window.MiniCorridor={start,menu:goMenu};",
    remplace: "window.MiniCorridor={start,menu:goMenu};\n"
      + "// [Frutiparc] Pour les bancs d'essai : l'état du jeu, lisible d'ici — sur un poste local seulement.\n"
      + "if(HOTE.local)window.MiniCorridor.etat=()=>({scene,G,panel,hauteur:H,etire:KY,boutons:buttons.map(b=>({x:b.x,y:b.y}))});",
  },
];

const ENTETE = `/*
 * [Frutiparc] FICHIER PRODUIT par scripts/minicorridor-integrer.js — ne pas l'éditer.
 *
 * C'est « Mini Corridor », le remake de Sykka (https://github.com/Sykka/MiniCorridor),
 * gardé tel quel dans sources/minicorridor/src/corridor.js, avec les retouches du
 * parc : elles sont marquées [Frutiparc] et décrites, une par une, dans le script.
 * Pour changer quelque chose ici, on change le script (ou la source) et on le relance.
 */
`;

function integrer() {
  let js = fs.readFileSync(path.join(SOURCE, 'corridor.js'), 'utf8');
  for (const r of RETOUCHES) {
    const fois = r.fois || 1;
    const vues = js.split(r.cherche).length - 1;
    if (vues !== fois) {
      throw new Error(`retouche « ${r.nom} » : l'ancre se trouve ${vues} fois dans corridor.js (attendu : ${fois}). `
        + 'Le jeu a changé à cet endroit : recaler la retouche dans scripts/minicorridor-integrer.js.');
    }
    js = js.split(r.cherche).join(r.remplace);
  }
  return { 'corridor.js': ENTETE + js, 'assets.js': fs.readFileSync(path.join(SOURCE, 'assets.js'), 'utf8') };
}

const fichiers = integrer();
const verifier = process.argv.includes('--verifier');
let ecarts = 0;
for (const [nom, contenu] of Object.entries(fichiers)) {
  const cible = path.join(SORTIE, nom);
  const actuel = fs.existsSync(cible) ? fs.readFileSync(cible, 'utf8') : null;
  if (actuel === contenu) { console.log(`${nom} : à jour`); continue; }
  ecarts++;
  if (verifier) { console.log(`${nom} : N'EST PAS à jour (relancer scripts/minicorridor-integrer.js)`); continue; }
  fs.mkdirSync(SORTIE, { recursive: true });
  fs.writeFileSync(cible, contenu);
  console.log(`${nom} : écrit (${Buffer.byteLength(contenu)} octets)`);
}
console.log(`${RETOUCHES.length} retouches posées.`);
if (verifier && ecarts) process.exit(1);
