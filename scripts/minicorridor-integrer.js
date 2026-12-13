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
 * (canPlay, getSeed, submitScore, onGameStart, onGameEnd — README de
 * l'auteur). La page du parc (public/corridor/index.html) s'en sert telle
 * quelle. Depuis la version du 13 décembre 2026, le jeu tire son tunnel d'une
 * GRAINE (la même pour tous, servie par le parc) et rend avec le score ses
 * STATISTIQUES : chaque image, son pas de temps et ses touches, de quoi
 * rejouer la partie au serveur (sources/minicorridor/tools/). Les retouches
 * ne touchent pas à la mécanique ; elles font quatre choses :
 *
 *   · LES LANGUES. Les textes du jeu sont de trois sortes : des tracés de
 *     glyphes de la police du SWF (« Perdu ! », « Felicitation ! »…), des
 *     champs en Verdana repris du SWF (boutons, titres) et, depuis l'écran
 *     Options, des textes écrits dans le code (les touches, la pause). En
 *     anglais, chacun se lit dans le dictionnaire (/corridor/lang/en.js, clés
 *     `corridor.texte.<id>`, `corridor.champ.<id>`, `corridor.v.*` et
 *     `corridor.touche.*`) ; en français rien ne change, pas un pixel. La
 *     police du SWF n'embarque que les lettres dont le jeu avait besoin : une
 *     lettre qui manque s'écrit en Verdana plutôt que de laisser un trou.
 *   · LE DOIGT. Cette version se joue au clavier seulement ; le parc y remet
 *     le tactile, et le fait passer PAR LES MÊMES ENTRÉES que le clavier (les
 *     bits « monter, descendre, accélérer » de chaque image) : ce que le
 *     statisticien du jeu enregistre est ce que le doigt a fait, et le rejeu
 *     du serveur retombe sur le même score. Sur un téléphone tenu debout, la
 *     toile est carrée : la scène en haut, à sa proportion, et dessous la
 *     ZONE DU POUCE — sa hauteur guide le vaisseau sans jamais le cacher
 *     (l'idée est de l'auteur ; la bande verte y montre le tunnel au droit du
 *     vaisseau). Deux doigts valident.
 *   · LE RELEVÉ : le nombre de chocs contre les parois, ajouté aux
 *     statistiques (le contrôle de l'auteur l'ignore ; la trace de l'admin le
 *     montre).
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
  // ── Les langues ─────────────────────────────────────────────────────────
  {
    nom: 'l’hôte et les langues',
    cherche: "const A=window.CORRIDOR_ASSETS;\n",
    remplace: "const A=window.CORRIDOR_ASSETS;\n"
      + "// [Frutiparc] La page du parc pose MINICORRIDOR_HOTE avant ce fichier (voir scripts/minicorridor-integrer.js).\n"
      + "const HOTE=window.MINICORRIDOR_HOTE||{};\n"
      + "// [Frutiparc] La traduction d'un texte du jeu (/js/i18n.js) : vide en français — on dessine alors l'original.\n"
      + "const TR=cle=>(typeof window.T==='function'?window.T(cle,''):'')||'';\n"
      + "// [Frutiparc] Un texte écrit dans le code : sa traduction, sinon le français d'origine.\n"
      + "const TX=(cle,fr)=>TR('corridor.'+cle)||fr;\n",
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
    nom: 'un champ en Verdana (boutons, titres) se lit dans la langue du joueur',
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
    nom: 'le menu : « Options »',
    cherche: "button(292.6,216.5,'Options',()=>{scene='options';waiting=null});",
    remplace: "button(292.6,216.5,TX('v.options','Options'),()=>{scene='options';waiting=null}); // [Frutiparc] TX",
  },
  {
    nom: 'les options : « Par défaut »',
    cherche: "button(292.6,216.5,'Par défaut',",
    remplace: "button(292.6,216.5,TX('v.parDefaut','Par défaut'), /*[Frutiparc] TX*/",
  },
  {
    nom: 'les options : le but du jeu',
    cherche: "  ['Dirigez le vaisseau dans le tunnel sans toucher les parois.',\n"
      + "   'Accélérez pour gagner du score.','Toucher les murs fait perdre du score.',\n"
      + "   'Validez la partie avant que le tunnel ne se referme !']",
    remplace: "  // [Frutiparc] Les quatre lignes, chacune dans la langue du joueur.\n"
      + "  [TX('v.but.0','Dirigez le vaisseau dans le tunnel sans toucher les parois.'),\n"
      + "   TX('v.but.1','Accélérez pour gagner du score.'),TX('v.but.2','Toucher les murs fait perdre du score.'),\n"
      + "   TX('v.but.3','Validez la partie avant que le tunnel ne se referme !')]",
  },
  {
    nom: 'les options : le nom de chaque action',
    cherche: "label=ACTIONS.find(x=>x[0]===a)[1];",
    remplace: "label=TX('v.action.'+a,ACTIONS.find(x=>x[0]===a)[1]); // [Frutiparc] TX",
  },
  {
    nom: 'les options : le nom des touches',
    cherche: "const keyName=k=>KEYNAME[k]||(k.length===1?k.toUpperCase():k);",
    remplace: "// [Frutiparc] Le nom d'une touche, dans la langue du joueur (« Espace » : clé corridor.touche.Space).\n"
      + "const keyName=k=>KEYNAME[k]?TX('touche.'+(k===' '?'Space':k),KEYNAME[k]):(k.length===1?k.toUpperCase():k);",
  },
  {
    nom: 'les options : « Appuyez… »',
    cherche: "button(lx+96,y,w?'Appuyez…':keyName(BIND[a]),",
    remplace: "button(lx+96,y,w?TX('v.appuyez','Appuyez…'):keyName(BIND[a]), /*[Frutiparc] TX*/",
  },
  {
    nom: 'la pause : la phrase et le bouton',
    cherche: "      vtext(`Appuyez sur ${keyName(BIND.pause)} pour reprendre.`,202,108,{align:'center',color:'#666666'});\n"
      + "      button(239.8,135.8,'Reprendre',()=>setPause(false));\n",
    remplace: "      // [Frutiparc] Dans la langue du joueur ; au doigt, pas de touche à nommer : le bouton suffit.\n"
      + "      vtext(HOTE.tactile?TX('v.reprendreDoigt','Touchez « Reprendre » pour continuer.')\n"
      + "        :TX('v.reprendreTouche','Appuyez sur {touche} pour reprendre.').replace('{touche}',keyName(BIND.pause)),202,108,{align:'center',color:'#666666'});\n"
      + "      button(239.8,135.8,TX('v.reprendre','Reprendre'),()=>setPause(false));\n",
  },

  // ── Le relevé : les chocs ────────────────────────────────────────────────
  {
    nom: 'le relevé : le compteur de chocs',
    cherche: "validate:false,gameover:false,oldTimer:performance.now(),",
    remplace: "validate:false,gameover:false,chocs:0/*[Frutiparc] le relevé*/,oldTimer:performance.now(),",
  },
  {
    nom: 'le relevé : un choc compté',
    cherche: "G.vity=-dif/8;G.score-=100;G.flash=1;",
    remplace: "G.vity=-dif/8;G.score-=100;G.flash=1;G.chocs++; // [Frutiparc] le relevé",
  },
  {
    nom: 'le relevé : les chocs partent avec les statistiques',
    cherche: "return{seed:r.seed,frames:r.tm.length,",
    remplace: "return{seed:r.seed,chocs:G.chocs/*[Frutiparc] le relevé*/,frames:r.tm.length,",
  },

  // ── Le doigt, et la zone du pouce ────────────────────────────────────────
  {
    nom: 'le doigt : son état',
    cherche: "let scene='menu',G=null,panel=null,keys={};",
    remplace: "let scene='menu',G=null,panel=null,keys={};\n"
      + "// [Frutiparc] LE DOIGT : la hauteur visée (en unités du tunnel, 0 à 200) et l'accélérateur.\n"
      + "// H : la hauteur de la scène, d'après la toile — 232, ou davantage quand la zone du pouce est dessous.\n"
      + "let touch={y:null,boost:false},H=SH;",
  },
  {
    nom: 'le doigt : il passe par les mêmes entrées que le clavier (le rejeu les relit)',
    cherche: "  const inp=(keys[BIND.up]?1:0)|(keys[BIND.down]?2:0)|(keys[BIND.boost]?4:0)|(G.validate?8:0);\n",
    remplace: "  // [Frutiparc] Le doigt vise une hauteur : il « appuie » sur monter ou descendre tant que le vaisseau\n"
      + "  // n'y est pas (à 4 près), comme le ferait le clavier — et c'est CE QUI S'ENREGISTRE ici.\n"
      + "  const ty=touch.y,tu=ty!==null&&ty<sh.y-4,td=ty!==null&&ty>sh.y+4;\n"
      + "  const inp=(keys[BIND.up]||tu?1:0)|(keys[BIND.down]||td?2:0)|(keys[BIND.boost]||touch.boost?4:0)|(G.validate?8:0);\n",
  },
  {
    nom: 'la scène prend la hauteur de sa toile (la zone du pouce est dessous)',
    cherche: "const s=w/W;ctx.setTransform(s,0,0,s,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,W,SH);",
    remplace: "const s=w/W;ctx.setTransform(s,0,0,s,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,W,SH);\n"
      + "  H=r.width>0?Math.max(SH,W*r.height/r.width):SH; // [Frutiparc] la zone du pouce",
  },
  {
    nom: 'la zone du pouce : dessinée sous la scène',
    cherche: "  cv.style.cursor=hover?'pointer':'default';\n}\n",
    remplace: "  if(H>=SH+PAD_MIN)zonePouce(); // [Frutiparc]\n"
      + "  cv.style.cursor=hover?'pointer':'default';\n}\n"
      + "/*\n"
      + " * [Frutiparc] LA ZONE DU POUCE — sous la scène, quand la toile est plus haute que le jeu (un\n"
      + " * téléphone tenu debout). Sa hauteur est celle du tunnel en réduction : le pouce y vise, et ne\n"
      + " * cache jamais le vaisseau. La bande verte, c'est le tunnel au droit du vaisseau ; le trait, le\n"
      + " * vaisseau lui-même. À droite du pointillé, on accélère.\n"
      + " */\n"
      + "const PAD_MIN=60;\n"
      + "const padHaut=()=>SH+24,padBas=()=>H-22;                   // la plage où le pouce vise\n"
      + "const versPad=y=>padHaut()+Math.max(0,Math.min(200,y))/200*(padBas()-padHaut());\n"
      + "const duPad=y=>(y-padHaut())/(padBas()-padHaut())*200;\n"
      + "function zonePouce(){\n"
      + "  ctx.save();\n"
      + "  ctx.fillStyle='#fff';ctx.fillRect(0,SH,W,H-SH);\n"
      + "  const x0=8,y0=SH+8,x1=W-8,y1=H-8;\n"
      + "  ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x0,y0,x1-x0,y1-y0,10);else ctx.rect(x0,y0,x1-x0,y1-y0); // (un vieux Safari n'a pas roundRect)\n"
      + "  ctx.fillStyle='#f7fbef';ctx.fill();\n"
      + "  ctx.lineWidth=1;ctx.strokeStyle='#cfe3ad';ctx.stroke();\n"
      + "  const enJeu=scene==='jeu'&&G&&!G.paused&&!G.validate&&!G.gameover;\n"
      + "  if(enJeu){\n"
      + "    const sh=G.ship,c=getY(sh.x),demi=Math.max(G.largeur,0)/2;\n"
      + "    if(c===c){const a=versPad(c-demi),b=versPad(c+demi);ctx.fillStyle='#d6ecb5';ctx.fillRect(x0+1,a,x1-x0-2,Math.max(1,b-a))}\n"
      + "    const y=versPad(sh.y);ctx.fillStyle='#73b134';ctx.fillRect(x0+1,y-1,x1-x0-2,2);\n"
      + "    at(20,y,()=>shape(1),1.4);\n"
      + "    if(touch.y!==null){ctx.beginPath();ctx.arc(touch.boost?300:100,versPad(touch.y),9,0,Math.PI*2);ctx.fillStyle='rgba(115,177,52,.35)';ctx.fill()}\n"
      + "  }\n"
      + "  ctx.setLineDash([4,4]);ctx.strokeStyle='#cfe3ad';ctx.beginPath();ctx.moveTo(W/2,y0+6);ctx.lineTo(W/2,y1-6);ctx.stroke();ctx.setLineDash([]);\n"
      + "  vtext(TX('v.pouce.viser','viser'),W/4,y0+12,{align:'center',color:'#7a9a55'});\n"
      + "  vtext(TX('v.pouce.accelerer','viser et accélérer'),W*3/4,y0+12,{align:'center',color:'#7a9a55'});\n"
      + "  vtext(TX('v.pouce.valider','deux doigts : valider la partie'),W/2,y1-5,{align:'center',color:'#9aaf80'});\n"
      + "  ctx.restore();\n"
      + "}\n",
  },
  {
    nom: 'le doigt : les gestes',
    cherche: "addEventListener('keyup',e=>{keys[normKey(e.key)]=false});\n",
    remplace: "addEventListener('keyup',e=>{keys[normKey(e.key)]=false});\n"
      + "// [Frutiparc] LE DOIGT. Un doigt vise : sur la scène, à sa hauteur ; dans la zone du pouce, à la\n"
      + "// hauteur qu'il y a. À droite de la scène, il accélère aussi. Deux doigts valident la partie.\n"
      + "const enScene=e=>{const r=cv.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width*W,y:(e.clientY-r.top)/r.width*W}};\n"
      + "function tp(e){\n"
      + "  if(scene!=='jeu'||!G||G.validate||G.gameover||G.paused){touch={y:null,boost:false};return}\n"
      + "  const ts=[...e.touches];if(ts.length)e.preventDefault();\n"
      + "  if(ts.length>=2){G.validate=true;touch={y:null,boost:false};return}\n"
      + "  if(!ts.length){touch={y:null,boost:false};return}\n"
      + "  const p=enScene(ts[0]);\n"
      + "  // (sous la scène sans zone du pouce dessinée : le bas du tunnel)\n"
      + "  touch={y:p.y<SH||H<SH+PAD_MIN?Math.min(p.y,200):duPad(p.y),boost:p.x>W/2};\n"
      + "}\n"
      + "['touchstart','touchmove','touchend','touchcancel'].forEach(n=>cv.addEventListener(n,tp,{passive:false}));\n",
  },

  // ── La poignée de test ───────────────────────────────────────────────────
  {
    nom: 'la poignée de test, sur un poste local seulement',
    cherche: "window.MiniCorridor={start,menu:goMenu,pause:()=>setPause(true),resume:()=>setPause(false)};",
    remplace: "window.MiniCorridor={start,menu:goMenu,pause:()=>setPause(true),resume:()=>setPause(false)};\n"
      + "// [Frutiparc] Pour les bancs d'essai : l'état du jeu, lisible d'ici — sur un poste local seulement.\n"
      + "if(HOTE.local)window.MiniCorridor.etat=()=>({scene,G,panel,hauteur:H,touch,touches:{...BIND},\n"
      + "  boutons:buttons.map(b=>({x:b.x,y:b.y,w:b.w})),pad:H>=SH+PAD_MIN?{haut:padHaut(),bas:padBas()}:null});",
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
