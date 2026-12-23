# Ajoute la pupille manquante de l'œil gauche (pomme = forme 49, ananas = forme 21) :
# copie exacte de la pupille de l'œil droit, placée à la même position relative,
# découpée à la forme du blanc de l'œil gauche.
import re
def _subs(p):
    out=[]
    for sp in p.split('Z'):
        if not sp.strip():continue
        n=[float(x) for x in re.findall(r'-?[\d.]+',sp)]
        out.append((sp+'Z',min(n[0::2]),max(n[0::2]),min(n[1::2]),max(n[1::2])))
    return out
def _shift(path,dx,dy):
    i=[0]
    def f(m):
        v=float(m.group(0))+(dx if i[0]%2==0 else dy);i[0]+=1
        return ('%.2f'%v).rstrip('0').rstrip('.')
    return re.sub(r'-?[\d.]+',f,path)
def _poly(path):
    # aplatit un tracé M/L/Q/Z en polygones
    toks=re.findall(r'[MLQZ]|-?[\d.]+',path);i=0;polys=[];cur=[];x=y=0
    while i<len(toks):
        t=toks[i];i+=1
        if t=='M':
            if cur:polys.append(cur)
            x,y=float(toks[i]),float(toks[i+1]);i+=2;cur=[(x,y)]
        elif t=='L':x,y=float(toks[i]),float(toks[i+1]);i+=2;cur.append((x,y))
        elif t=='Q':
            cx,cy,ax,ay=map(float,toks[i:i+4]);i+=4
            for k in range(1,9):
                u=k/8;cur.append(((1-u)**2*x+2*(1-u)*u*cx+u*u*ax,(1-u)**2*y+2*(1-u)*u*cy+u*u*ay))
            x,y=ax,ay
        elif t=='Z':
            if cur:polys.append(cur);cur=[]
    if cur:polys.append(cur)
    return polys
def _top_at(path,x):
    # plus petit y du blanc de l'œil sur la verticale x (intersections avec les bords)
    ys=[]
    for poly in _poly(path):
        for (x0,y0),(x1,y1) in zip(poly,poly[1:]+poly[:1]):
            if (x0-x)*(x1-x)<=0 and x0!=x1:ys.append(y0+(x-x0)*(y1-y0)/(x1-x0))
    return min(ys) if ys else None
def add_pupil(shape,shift=0,center=None):
    d=shape['d']
    wi=next(i for i,x in enumerate(d) if x.get('f',{}).get('c')==[255,255,255,255])
    bi=next(i for i,x in enumerate(d) if x.get('f',{}).get('c')==[0,0,0,255])
    whites=sorted(_subs(d[wi]['p']),key=lambda s:s[1])
    left,right=whites[0],whites[-1]
    # « orbite » = blanc + ombre grise de la paupière qui le touche (la pupille droite déborde sur l'ombre)
    gi=[i for i,x in enumerate(d) if x.get('f',{}).get('c')==[204,204,204,255]]
    def socket(w):
        parts=[w[0]]
        for i in gi:
            for g in _subs(d[i]['p']):
                if g[1]<w[2]+2 and g[2]>w[1]-2 and g[3]<w[4]+2 and g[4]>w[3]-6:parts.append(g[0])
        return ''.join(parts)
    lsock,rsock=socket(left),socket(right)
    pupil=_subs(d[bi]['p'])
    px0=min(s[1] for s in pupil);px1=max(s[2] for s in pupil);py0=min(s[3] for s in pupil);py1=max(s[4] for s in pupil)
    rx=((px0+px1)/2-right[1])/(right[2]-right[1])      # position horizontale relative dans le blanc
    cx=left[1]+rx*(left[2]-left[1])+shift
    dx=cx-(px0+px1)/2
    pcx=(px0+px1)/2
    # dans l'œil gauche, pupille logée dans le blanc, son haut légèrement caché par la paupière
    dy=(_top_at(left[0],cx)-0.2*(py1-py0))-py0
    if center:  # position imposée (centre de la pupille), sans découpe
        dx=center[0]-(px0+px1)/2;dy=center[1]-(py0+py1)/2
    path=''.join(_shift(s[0],dx,dy) for s in pupil)
    e={'f':{'t':0,'c':[0,0,0,255]},'p':path}
    if not center:e['clip']=left[0]
    d.insert(wi+1,e)
def apply(C):
    add_pupil(C['shapes']['49'])
    add_pupil(C['shapes']['21'],center=(-39.5,119.6))   # ananas : dans le renflement brun qui descend dans le blanc
