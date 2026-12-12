/*
 * [Frutiparc] FICHIER PRODUIT par scripts/minicorridor-integrer.js — ne pas l'éditer.
 *
 * C'est « Mini Corridor », le remake de Sykka (https://github.com/Sykka/MiniCorridor),
 * gardé tel quel dans sources/minicorridor/src/corridor.js, avec les retouches du
 * parc : elles sont marquées [Frutiparc] et décrites, une par une, dans le script.
 * Pour changer quelque chose ici, on change le script (ou la source) et on le relance.
 */
// Mini Corridor — remake navigateur du jeu Flash (SWF 6 / ActionScript 2)
// Rendu : formes, police « Alba » et positions extraites du SWF (src/assets.js).
// Logique : traduction directe des fonctions AS2 d'origine (init, main, general, moveShip,
// checkCol, getY, scrollTunnel, timer, control, receiveScore) — voir README.md.
(function(){
'use strict';
const A=window.CORRIDOR_ASSETS;
// [Frutiparc] La page du parc pose MINICORRIDOR_HOTE avant ce fichier (voir scripts/minicorridor-integrer.js).
const HOTE=window.MINICORRIDOR_HOTE||{};
// [Frutiparc] La traduction d'un texte du jeu (/js/i18n.js) : vide en français — on dessine alors l'original.
const TR=cle=>(typeof window.T==='function'?window.T(cle,''):'')||'';
// Points d'intégration (voir README) : à définir avant de charger ce script
const CFG=Object.assign({submitScore:null,canPlay:null,onCannotPlay:null,onGameStart:null,onGameEnd:null},window.MiniCorridorConfig||{});
const W=400,SH=232,cv=document.getElementById('cv'),ctx=cv.getContext('2d');
// [Frutiparc] LE FORMAT CARRÉ : la scène prend la forme de la toile — H unités de haut pour W de large,
// 232 comme le SWF, ou davantage (téléphone tenu debout). Le bandeau du bas descend de DB, les écrans
// se recentrent de DM, l'aire de jeu s'étire en hauteur de KY. La logique, elle, ne change pas.
let H=SH,DB=0,DM=0,KY=1;
const VERD='Verdana,"DejaVu Sans","Bitstream Vera Sans",Geneva,sans-serif';

// ---------- rendu des formes / textes extraits du SWF ----------
const P={};const path=d=>P[d]||(P[d]=new Path2D(d));
const mat=(m)=>ctx.transform(m[0],m[1],m[2],m[3],m[4],m[5]);
function cxc(hex,cx){ // color transform Flash
  if(!cx)return hex;
  let r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);
  const [mr,mg,mb]=cx[0],[ar,ag,ab]=cx[1],cl=v=>Math.max(0,Math.min(255,Math.round(v)));
  return `rgb(${cl(r*mr+ar)},${cl(g*mg+ag)},${cl(b*mb+ab)})`;
}
function shape(id){
  for(const p of A.shapes[id]){
    if(p.length===3){ctx.globalAlpha=p[2];ctx.fillStyle=p[1]}
    else{
      const [d,t,m,st]=p,k=819.2;let g;
      if(t==='linear'){
        const x0=m[0]*-k+m[4],y0=m[1]*-k+m[5],x1=m[0]*k+m[4],y1=m[1]*k+m[5];
        // gradient orienté par la matrice (axes a/b et c/d)
        const ax=m[0]*k,ay=m[1]*k,bx=m[2]*k,by=m[3]*k;
        g=ctx.createLinearGradient(m[4]-ax,m[5]-ay,m[4]+ax,m[5]+ay);
        if(Math.abs(ax)+Math.abs(ay)<1e-6)g=ctx.createLinearGradient(m[4]-bx,m[5]-by,m[4]+bx,m[5]+by);
      }else g=ctx.createRadialGradient(m[4],m[5],0,m[4],m[5],Math.abs(m[0])*k);
      for(const [o,c] of st)g.addColorStop(o,c);
      ctx.fillStyle=g;ctx.globalAlpha=1;
    }
    ctx.fill(path(p[0]),'evenodd');
  }
  ctx.globalAlpha=1;
}
const F=A.font,FI={};F.c.forEach((c,i)=>FI[String.fromCharCode(c)]=i);
function glyph(i,x,y,size,color){
  const s=size/51.2;ctx.save();ctx.translate(x,y);ctx.scale(s,s);ctx.fillStyle=color;ctx.fill(path(F.g[i]),'evenodd');ctx.restore();
}
// [Frutiparc] La police embarquée ne porte que les lettres du jeu d'origine : celle qui manque
// s'écrit en Verdana grasse, à la même place, plutôt que de laisser un trou. Rend sa largeur.
function horsPolice(ch,x,y,size,color){
  if(ch===' ')return size*.3;
  ctx.save();ctx.font='bold '+(size*.78)+'px '+VERD;ctx.fillStyle=color;ctx.textAlign='left';ctx.fillText(ch,x,y);
  const w=ctx.measureText(ch).width;ctx.restore();return w;
}
function stext(id,cx){ // DefineText
  const t=A.texts[id];ctx.save();mat(t.m);
  // [Frutiparc] Traduit : la même police, la même taille, à la place de l'original.
  const tr=TR('corridor.texte.'+id);
  if(tr){const [col,x0,y,size,gl]=t.recs[0],s=size/51.2,larg=q=>{let w=0;for(const ch of q){const i=FI[ch];w+=i===undefined?size*.3:F.adv[i]*s}return w};
    // (Un titre reste centré ; un libellé — il finit par « : » — reste collé à ce qui le suit.)
    let x=x0+(gl.reduce((w,g)=>w+g[1],0)-larg(tr))*(/:\s*$/.test(tr)?1:.5);
    for(const ch of tr){const i=FI[ch];if(i===undefined){x+=horsPolice(ch,x,y,size,cxc(col,cx));continue}glyph(i,x,y,size,cxc(col,cx));x+=F.adv[i]*s}
    ctx.restore();return}
  for(const [col,x0,y,size,gl] of t.recs){let x=x0;for(const [g,adv] of gl){glyph(g,x,y,size,cxc(col,cx));x+=adv}}
  ctx.restore();
}
function edit(id,txt,cx){ // DefineEditText
  const e=A.edits[id],[x0,x1,y0]=e.b;
  if(e.f===7){ // police Alba embarquée
    const s=e.s/51.2;let x=x0+2;const y=y0+2+F.asc*s;
    for(const ch of String(txt)){const i=FI[ch];if(i===undefined){x+=horsPolice(ch,x,y,e.s,cxc(e.c,cx));continue}glyph(i,x,y,e.s,cxc(e.c,cx));x+=F.adv[i]*s} // [Frutiparc] horsPolice
    return;
  }
  // Verdana (police système dans l'original)
  const bold=/<B>/.test(e.t),lines=[];
  for(const para of e.t.split(/<\/P>/)){if(!/<P/.test(para))continue;
    const s=para.replace(/<SBR\/>/g,'\n').replace(/<[^>]+>/g,'').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
    lines.push(...s.split('\n'))}
  // [Frutiparc] Traduit : les lignes du dictionnaire remplacent celles du SWF (« \n » sépare deux lignes).
  {const tr=TR('corridor.champ.'+id);if(tr){lines.length=0;lines.push(...tr.split('\n'))}}
  ctx.font=`${bold?'bold ':''}${e.s}px ${VERD}`;ctx.fillStyle=cxc(e.c,cx);
  ctx.textAlign=e.a===2?'center':'left';
  const x=e.a===2?(x0+x1)/2:x0+2;
  lines.forEach((l,i)=>ctx.fillText(l.trim(),x,y0+2+e.s*1.005+i*e.s*1.415));
  ctx.textAlign='left';
}
const at=(x,y,f,sx=1,sy=sx)=>{ctx.save();ctx.translate(x,y);ctx.scale(sx,sy);f();ctx.restore()};

// ---------- boutons (DefineButton2 15/38/41/44) ----------
const BTN={retour:[12,14],jouer:[36,37],aide:[39,40]};
let hover=null,pressed=null,mouse={x:-1,y:-1};
const buttons=[]; // reconstruit à chaque image : {x,y,kind,act}
function button(x,y,kind,act){
  buttons.push({x,y,act});
  const over=hover&&hover.x===x&&hover.y===y;
  at(x,y,()=>{shape(9);shape(over?13:10);at(-95,-6,()=>edit(BTN[kind][over?1:0],''))});
}
const hitBtn=(px,py)=>buttons.find(b=>px>=b.x-90&&px<=b.x&&py>=b.y-10&&py<=b.y+10);

// ---------- état (timeline du clip "main", sprite 60) ----------
let scene='menu',G=null,panel=null,keys={},touch={y:null,boost:false};
let scores=[];try{scores=JSON.parse(localStorage.getItem('mini-corridor-scores')||'[]')}catch(e){}
const FLASH=[null,[[0,0,0],[255,128,128]],[[.109375,.109375,.109375],[227,114,114]],[[.4453125,.4453125,.4453125],[142,71,71]],null];
const PANEL_Y=[-106.7,-52.6,-10.7,19.4,37.4,43.4];

let frameMs=1000/60;
function goMenu(){scene='menu';G=null;panel=null}
async function start(){ // bouton « Jouer ! »
  if(CFG.canPlay){let ok=true;try{ok=await CFG.canPlay()}catch(e){ok=false}
    if(!ok){CFG.onCannotPlay&&CFG.onCannotPlay();return}}
  init();CFG.onGameStart&&CFG.onGameStart();
}
function init(){ // init() d'origine
  const mch=200,h=mch/2;
  G={ship:{x:5,y:h,rot:0,alive:true,flamme:false},tunnelList:[h,h,h,h,h,h],ecartement:120,largeur:mch/2,
     scrollSpeed:10,level:30,bord:5,vitesse:0,accelx:1,accely:1,friction:.95,score:0,scMod:0,vitx:0,vity:0,
     validate:false,gameover:false,chocs:0,t0:performance.now()/*[Frutiparc] le relevé*/,oldTimer:performance.now(),lag:frameMs,tmod:1,affScore:0,flash:0};
  scene='jeu';panel=null;
}
function getY(x){
  const t=G.tunnelList,p=(x-G.scMod)/G.ecartement,a=t[Math.floor(p)],b=t[Math.ceil(p)],c=p-Math.floor(p);
  return (a===undefined?NaN:a)*(1-c)+(b===undefined?NaN:b)*c;
}
// receiveScore() d'origine : affichait le panneau « Felicitation ! » avec la position renvoyée par le serveur.
// Ici : CFG.submitScore(score) si fourni par l'intégration, sinon classement local (localStorage).
const fmtPos=p=>typeof p==='number'?(HOTE.ordinal?HOTE.ordinal(p):p+(p===1?'er':'ème')):String(p); // [Frutiparc] HOTE.ordinal
function localRank(sc){
  scores.push(sc);scores.sort((a,b)=>b-a);scores=scores.slice(0,50);
  try{localStorage.setItem('mini-corridor-scores',JSON.stringify(scores))}catch(e){}
  return scores.indexOf(sc)+1;
}
async function receiveScore(){
  const sc=Math.round(G.score),game=G;let pos;
  if(CFG.submitScore){try{pos=await CFG.submitScore(sc,{chocs:game.chocs,duree:Math.round(performance.now()-game.t0)})} // [Frutiparc] le relevé
    catch(e){console.error('[MiniCorridor] submitScore',e)}}
  if(pos===undefined||pos===null)pos=localRank(sc);
  if(G!==game)return; // le joueur a quitté entre-temps
  panel={kind:'score',f:0,pos:fmtPos(pos)};
  CFG.onGameEnd&&CFG.onGameEnd({result:'valide',score:sc,position:pos});
}
function main(now){
  // timer()
  const clag=now-G.oldTimer;G.oldTimer=now;G.lag=G.lag*.95+clag*.05;G.tmod=Math.min(G.lag*24/1000,3);
  const tm=G.tmod,sh=G.ship;
  // general()
  G.largeur-=.01*tm;G.scrollSpeed+=.001*tm;
  if(!G.validate&&!G.gameover){G.score+=G.vitx/10*tm;G.affScore=Math.round(G.score)}
  else if(G.validate){
    if(sh.alive){sh.x*=Math.pow(1.03,tm);const k=Math.pow(.7,tm);sh.y=sh.y*k+getY(sh.x)*(1-k);sh.rot=0;
      if(sh.x>W+5){sh.alive=false;receiveScore()}}
  }else if(sh.alive){
    sh.x-=(G.scrollSpeed+G.vitx)*tm;if(sh.x<0)sh.alive=false;
  }
  // scrollTunnel()
  G.scMod-=(G.scrollSpeed+G.vitx)*tm;
  while(G.scMod<-G.ecartement){
    G.scMod+=G.ecartement;const oldY=G.tunnelList[G.tunnelList.length-1],m=G.largeur/2+G.bord;
    const newY=Math.min(200-m,Math.max(m,oldY+Math.floor(Math.random()*(G.level*2+1))-G.level));
    G.tunnelList.push(newY);G.tunnelList.shift();
  }
  if(!G.validate&&!G.gameover){
    // control()
    const ty=touch.y,up=keys.ArrowUp||(ty!==null&&ty<sh.y-4),dn=keys.ArrowDown||(ty!==null&&ty>sh.y+4);
    if(keys[' ']||touch.boost){G.vitx+=G.accelx*tm;sh.flamme=true}else sh.flamme=false;
    if(up)G.vity-=G.accelx*tm;
    if(dn)G.vity+=G.accelx*tm;
    if(keys.Enter)G.validate=true;
    // moveShip()
    const f=Math.pow(G.friction,tm);G.vitx*=f;G.vity*=f;
    sh.x=G.scrollSpeed+G.vitx*4;sh.y+=G.vity*tm;sh.rot=G.vity*2;
    // checkCol() — hauteur du clip ship : 12 px
    const dif=sh.y-getY(sh.x);
    if(Math.abs(dif)+6>G.largeur/2){
      G.vity=-dif/8;G.score-=100;G.flash=1;G.chocs++; // [Frutiparc] le relevé
      if(!(G.score>0)){G.gameover=true;G.affScore='';panel={kind:'perdu',f:0};
        CFG.onGameEnd&&CFG.onGameEnd({result:'perdu',score:Math.round(G.score),chocs:G.chocs,duree:Math.round(performance.now()-G.t0)})} // [Frutiparc] le relevé
    }
  }
}
function tick(now,dt){
  const fr=dt*24/1000; // fraction d'image Flash écoulée
  if(scene==='jeu'&&G){
    main(now);
    if(G.flash){G.flash+=fr;if(G.flash>=5)G.flash=0}
  }
  if(panel&&panel.f<5)panel.f=Math.min(5,panel.f+fr);
}
const lerp=(a,b,t)=>a+(b-a)*t;
function flashCx(f){ // interpole le color transform du clip scorePanel entre ses images clés
  if(!f)return null;const id=x=>x||[[1,1,1],[0,0,0]];
  const i=Math.floor(f),t=f-i,a=id(FLASH[i]),b=id(FLASH[Math.min(i+1,4)]);
  return [a[0].map((v,j)=>lerp(v,b[0][j],t)),a[1].map((v,j)=>lerp(v,b[1][j],t))];
}
function panelY(f){const i=Math.floor(f);return i>=5?PANEL_Y[5]:lerp(PANEL_Y[i],PANEL_Y[i+1],f-i)}

// ---------- dessin ----------
function draw(){
  const r=cv.getBoundingClientRect(),dpr=devicePixelRatio||1,w=Math.round(r.width*dpr),h=Math.round(r.height*dpr);
  if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
  // [Frutiparc] le format carré — à deux unités près, c'est le format du SWF, tel quel.
  H=r.width>0?W*r.height/r.width:SH;if(!(H>SH+2))H=SH;DB=H-SH;DM=DB/2;KY=(200+DB)/200;
  ctx.setTransform(w/W,0,0,h/H,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);
  buttons.length=0;
  at(0,DB,()=>shape(35)); // bandeau du bas — [Frutiparc] descendu de DB
  if(scene==='menu'){
    button(392.7,216.5+DB,'jouer',start);button(292.6,216.5+DB,'aide',()=>scene='aide'); // [Frutiparc] DB, DM
    at(31,-6.1+DM,()=>stext(42));at(31,-11.1+DM,()=>stext(43));
  }else if(scene==='aide'){
    button(392.7,216.5+DB,'retour',goMenu); // [Frutiparc] DB, DM
    [[45,18,7],[47,18,57],[48,-3,129],[49,15,147],[50,154.1,147],[51,15,165],[52,154.1,165],[53,15,183],[54,154.1,183],[55,18,24],[56,18,90]]
      .forEach(([id,x,y])=>at(x,y+DM,()=>edit(id,'')));
  }else if(scene==='jeu'&&G){
    at(0,0,()=>shape(27),1,KY); // fond vert (clip "mask" posé en profondeur 2) — [Frutiparc] étiré de KY
    at(2,190.2+DB,()=>at(0,0,()=>at(2,0,()=>edit(57,G.affScore,flashCx(G.flash)))));
    ctx.save();ctx.beginPath();ctx.rect(0,0,400,200*KY);ctx.clip();ctx.scale(1,KY); // [Frutiparc] le tunnel s'étire avec l'aire
    const t=G.tunnelList;
    ctx.strokeStyle='#73b134';ctx.lineWidth=Math.max(G.largeur,0);ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();ctx.moveTo(G.scMod,t[0]);for(let i=1;i<t.length;i++)ctx.lineTo(G.scMod+G.ecartement*i,t[i]);ctx.stroke();
    ctx.restore();
    const s=G.ship;
    // [Frutiparc] Le vaisseau grandit comme l'aire : sa hauteur à l'écran reste celle que les chocs mesurent.
    if(s.alive){ctx.save();ctx.translate(s.x,s.y*KY);ctx.rotate(s.rot*Math.PI/180);ctx.scale(KY,KY);shape(1);if(s.flamme)at(-4,0,()=>shape(2));ctx.restore()}
    if(panel){
      // [Frutiparc] Il part du même endroit (hors de la scène) et s'arrête DM plus bas : au milieu de l'aire.
      const DP=DM*(panelY(panel.f)-PANEL_Y[0])/(PANEL_Y[5]-PANEL_Y[0]);
      at(81,panelY(panel.f)+DP,()=>shape(5));
      if(panel.f>=5){
        ctx.save();ctx.translate(0,DP);
        if(panel.kind==='perdu'){
          at(156.8,41.1,()=>stext(8),.6);at(156.8,38.7,()=>stext(16),.6);
          at(128.7,87,()=>stext(17));at(128.7,85.2,()=>stext(18));
        }else{
          at(156.8,41.1,()=>stext(20),.6);at(93,91.1,()=>stext(21));at(234.6,91.1,()=>edit(22,panel.pos));
          at(156.8,38.7,()=>stext(23),.6);at(93,88.7,()=>stext(24));at(234.6,88.7,()=>edit(25,panel.pos));
        }
        ctx.restore();button(239.8,135.8+DP,'retour',goMenu); // [Frutiparc] DP
      }
    }
  }
  cv.style.cursor=hover?'pointer':'default';
}

// ---------- boucle à la fréquence de l'écran ; tmod garde la vitesse du SWF (24 i/s) ----------
let last=performance.now();
function loop(now){
  const dt=Math.min(now-last,250);last=now;frameMs=frameMs*.9+dt*.1;
  tick(now,dt);draw();
  requestAnimationFrame(loop);
}
draw();requestAnimationFrame(loop);

// ---------- entrées ----------
const toStage=e=>{const r=cv.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width*W,y:(e.clientY-r.top)/r.height*H}}; // [Frutiparc] H
cv.addEventListener('pointermove',e=>{const p=toStage(e);hover=hitBtn(p.x,p.y)||null;draw()});
cv.addEventListener('pointerleave',()=>{hover=null;draw()});
cv.addEventListener('pointerdown',e=>{const p=toStage(e);pressed=hitBtn(p.x,p.y);cv.focus()});
cv.addEventListener('pointerup',e=>{const p=toStage(e),b=hitBtn(p.x,p.y);if(b&&pressed&&b.x===pressed.x&&b.y===pressed.y){hover=null;b.act();draw()}pressed=null});
const GAME=[' ','ArrowUp','ArrowDown','Enter'];
addEventListener('keydown',e=>{if(GAME.includes(e.key)&&scene==='jeu'){e.preventDefault();keys[e.key]=true;if(e.key==='Enter'&&G&&!G.gameover)G.validate=true}});
addEventListener('keyup',e=>{keys[e.key]=false});
addEventListener('blur',()=>{keys={}});
function tp(e){
  if(scene!=='jeu'||!G||G.validate||G.gameover)return;
  const ts=[...e.touches];if(ts.length)e.preventDefault();
  if(ts.length>=2){G.validate=true;touch={y:null,boost:false};return}
  if(!ts.length){touch={y:null,boost:false};return}
  const p=toStage(ts[0]);touch={y:p.y/KY,boost:p.x>W/2}; // [Frutiparc] KY
}
['touchstart','touchmove','touchend','touchcancel'].forEach(n=>cv.addEventListener(n,tp,{passive:false}));
window.MiniCorridor={start,menu:goMenu};
// [Frutiparc] Pour les bancs d'essai : l'état du jeu, lisible d'ici — sur un poste local seulement.
if(HOTE.local)window.MiniCorridor.etat=()=>({scene,G,panel,hauteur:H,etire:KY,boutons:buttons.map(b=>({x:b.x,y:b.y}))});
})();
