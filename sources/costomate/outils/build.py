# Reconstruit index.html à partir des sources et des données extraites.
# Usage :  python3 outils/build.py   (depuis le dossier costomate-symphonie ; nécessite Pillow)
import json,os,sys,base64
B=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P=lambda *a:os.path.join(B,*a)
sys.path.insert(0,P('outils'))
from remap import remap
import pupils
from PIL import Image
L=json.load(open(P('donnees','costo_lib.json')));L.pop('sounds',None);L.pop('morphs',None)
S=open(P('donnees','sounds.json')).read()
C=json.load(open(P('donnees','choral_lib.json')));C.pop('sounds',None)
pupils.apply(C)            # pupilles gauches ajoutées (pomme, ananas)
C=remap(C)                 # ids de la Chorale décalés de +1000
for k in('shapes','sprites','texts','fonts','buttons','edittexts','bitmaps','exports'):L[k].update(C[k])
for f in C['root']['frames']:f[:]=[o for o in f if o['id'] not in (1073,1075)]  # pas de champ pseudo
L['root2']=C['root']
hd=P('originaux','ecran-titre-hd.jpg');W,H=Image.open(hd).size
L['bitmaps']['110']={'w':W,'h':H,'src':'data:image/jpeg;base64,'+base64.b64encode(open(hd,'rb').read()).decode()}
for d in L['shapes']['111']['d']:
    if 'f' in d and d['f']['t']>=0x40:d['f']['m']=[20*600/W,0,0,20*500/H,0,0]
src=lambda n:open(P('sources',n)).read()
h=src('shell.html').replace('/*LIB*/',json.dumps(L,separators=(',',':'))).replace('/*SND*/',S)
h=h.replace('/*ENGINE*/',src('engine.js')).replace('/*GAME*/',src('game.js')).replace('/*MENUS*/',src('menus.js')).replace('/*CHORALE*/',src('chorale.js'))
open(P('index.html'),'w').write(h);print('index.html :',len(h),'octets')
