import sys,struct,json,base64,io;sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from swflib import *
ver,rect,rate,count,tags=load(sys.argv[1])
CURSHAPE=[None];XMAX=[0]
OUT={'shapes':{},'sprites':{},'texts':{},'fonts':{},'sounds':{},'exports':{},'buttons':{},'edittexts':{},'bitmaps':{},'morphs':{}}
def rgb(r,alpha):
    c=r.bytes(4 if alpha else 3);return [c[0],c[1],c[2],(c[3] if alpha else 255)]
def gradient(r,alpha):
    b=r.u8();n=b&15;spread=b>>6;st=[]
    for i in range(n):st.append([r.u8()]+rgb(r,alpha))
    return st,spread
def fillstyle(r,ver,morph=False):
    t=r.u8();a=ver>=3 or morph
    if t==0:
        if morph:return {'t':0,'c':rgb(r,1),'c2':rgb(r,1)}
        return {'t':0,'c':rgb(r,a)}
    if t in(0x10,0x12,0x13):
        m=r.matrix()
        if morph:
            m2=r.matrix();b=r.u8();n=b&15;st=[];st2=[]
            for i in range(n):st.append([r.u8()]+rgb(r,1));st2.append([r.u8()]+rgb(r,1))
            return {'t':t,'m':m,'m2':m2,'g':st,'g2':st2}
        g,sp=gradient(r,a)
        if t==0x13:r.u16()
        return {'t':t,'m':m,'g':g}
    if t in(0x40,0x41,0x42,0x43):
        bid=r.u16();m=r.matrix()
        if morph:m2=r.matrix();return {'t':t,'b':bid,'m':m,'m2':m2}
        return {'t':t,'b':bid,'m':m}
    raise Exception('fill type %x'%t)
def styles(r,ver,morph=False):
    n=r.u8()
    if n==0xff and (ver>=2 or morph):n=r.u16()
    fills=[fillstyle(r,ver,morph) for _ in range(n)]
    n=r.u8()
    if n==0xff and (ver>=2 or morph):n=r.u16()
    lines=[]
    for _ in range(n):
        if morph:w=r.u16();w2=r.u16();c=rgb(r,1);c2=rgb(r,1);lines.append({'w':w,'w2':w2,'c':c,'c2':c2})
        else:w=r.u16();c=rgb(r,ver>=3);lines.append({'w':w,'c':c})
    return fills,lines
def records(r,ver,nf,nl,morph=False):
    """returns list of ('style',dict) / ('edge',(cx,cy,ax,ay) or (ax,ay))"""
    out=[];x=y=0
    while True:
        if r.ub(1)==0:
            fl=r.ub(5)
            if fl==0:break
            d={}
            if fl&1:n=r.ub(5);x=r.sb(n);y=r.sb(n);d['move']=(x,y)
            if fl&2:d['f0']=r.ub(nf)
            if fl&4:d['f1']=r.ub(nf)
            if fl&8:d['l']=r.ub(nl)
            if fl&16:
                r.align();f,l=styles(r,ver,morph);d['new']=(f,l);nf=r.ub(4);nl=r.ub(4)
            out.append(('s',d))
        else:
            if r.ub(1):
                n=r.ub(4)+2
                if r.ub(1):dx=r.sb(n);dy=r.sb(n)
                elif r.ub(1):dx=0;dy=r.sb(n)
                else:dx=r.sb(n);dy=0
                x+=dx;y+=dy;out.append(('l',(x,y)))
            else:
                n=r.ub(4)+2;cx=x+r.sb(n);cy=y+r.sb(n);x=cx+r.sb(n);y=cy+r.sb(n)
                out.append(('q',(cx,cy,x,y)))
    return out
def build(recs,fills,lines):
    """assemble into draw list"""
    groups=[];cur={'fills':fills,'lines':lines,'fe':{},'le':{}}
    groups.append(cur);x=y=0;f0=f1=ln=0
    for k,v in recs:
        if k=='s':
            if 'new' in v:
                cur={'fills':v['new'][0],'lines':v['new'][1],'fe':{},'le':{}};groups.append(cur);f0=f1=ln=0
            if 'move' in v:x,y=v['move']
            if 'f0' in v:f0=v['f0']
            if 'f1' in v:f1=v['f1']
            if 'l' in v:ln=v['l']
        else:
            if k=='l':seg=(x,y,None,None,v[0],v[1]);x,y=v
            else:seg=(x,y,v[0],v[1],v[2],v[3]);x,y=v[2],v[3]
            cur.setdefault('all',[]).append((seg,f0,f1))
            if f0 and f0==f1:
                # même remplissage des deux côtés : bord « ambigu », trié plus bas selon la règle du Player
                cur.setdefault('amb',{}).setdefault(f0,[]).append(seg)
            else:
                if f1:cur['fe'].setdefault(f1,[]).append(seg)
                if f0:cur['fe'].setdefault(f0,[]).append((seg[4],seg[5],seg[2],seg[3],seg[0],seg[1]))
            if ln:cur['le'].setdefault(ln,[]).append(seg)
    draws=[]
    def P(v):return round(v/20,3)
    for g in groups:
        amb=resolve_amb(g)
        if g.get('amb') and CURSHAPE[0] in AMB_BOUNDARY:
            u=underlay(g)
            if u:draws.append(u)
        for fi in sorted(set(g['fe'])|set(amb)):
            segs=g['fe'].get(fi,[])
            path=chain_fill(segs,amb.get(fi,[]))
            draws.append({'f':g['fills'][fi-1],'p':path})
        for li in sorted(g['le']):
            path=chain(g['le'][li],False)
            draws.append({'l':g['lines'][li-1],'p':path})
    return draws
def fmt(v):
    v=round(v/20,2)
    return ('%d'%v) if v==int(v) else ('%g'%v)
def chain(segs,closed):
    # build path string
    if not closed:
        out=[];px=py=None
        for s in segs:
            if (s[0],s[1])!=(px,py):out.append('M%s %s'%(fmt(s[0]),fmt(s[1])))
            if s[2] is None:out.append('L%s %s'%(fmt(s[4]),fmt(s[5])))
            else:out.append('Q%s %s %s %s'%(fmt(s[2]),fmt(s[3]),fmt(s[4]),fmt(s[5])))
            px,py=s[4],s[5]
        return ''.join(out)
    from collections import defaultdict
    byStart=defaultdict(list)
    for i,s in enumerate(segs):byStart[(s[0],s[1])].append(i)
    used=[False]*len(segs);out=[]
    for i in range(len(segs)):
        if used[i]:continue
        s=segs[i];start=(s[0],s[1]);out.append('M%s %s'%(fmt(s[0]),fmt(s[1])))
        j=i
        while True:
            used[j]=True;s=segs[j]
            if s[2] is None:out.append('L%s %s'%(fmt(s[4]),fmt(s[5])))
            else:out.append('Q%s %s %s %s'%(fmt(s[2]),fmt(s[3]),fmt(s[4]),fmt(s[5])))
            end=(s[4],s[5])
            if end==start:break
            nxt=[k for k in byStart[end] if not used[k]]
            if not nxt:break
            j=nxt[0]
        out.append('Z')
    return ''.join(out)
def _flat(seg,n=8):
    x0,y0,cx,cy,x1,y1=seg
    if cx is None:return [(x0,y0,x1,y1)]
    pts=[];px,py=x0,y0
    for i in range(1,n+1):
        t=i/n;x=(1-t)**2*x0+2*(1-t)*t*cx+t*t*x1;y=(1-t)**2*y0+2*(1-t)*t*cy+t*t*y1
        pts.append((px,py,x,y));px,py=x,y
    return pts
def _color_at(px,py,pieces):
    # règle du Flash Player : la couleur est celle du côté du dernier bord croisé à gauche,
    # et rien n'est peint après le dernier bord de la ligne
    left=None;right=False
    for (x0,y0,x1,y1,f0,f1) in pieces:
        if y0==y1:continue
        if not ((y0<=py<y1) or (y1<=py<y0)):continue
        x=x0+(py-y0)*(x1-x0)/(y1-y0)
        if x<px:
            if left is None or x>left[0]:left=(x,f0 if y1>y0 else f1)
        else:right=True
    if left is None or not right:return 0
    return left[1]
AMB_BOUNDARY=set(int(x) for x in (sys.argv[3].split(',') if len(sys.argv)>3 and sys.argv[3] else []))
def resolve_amb(g):
    # Par défaut (comme Ruffle) un bord à même remplissage des deux côtés s'annule.
    # Pour les formes listées (vérifiées à l'œil), ces bords délimitent réellement la zone.
    amb=g.get('amb',{})
    if not amb:return {}
    return {}
    pieces=[]
    for seg,f0,f1 in g.get('all',[]):
        for (a,b,c,d) in _flat(seg):pieces.append((a,b,c,d,f0,f1))
    out={}
    for fi,segs in amb.items():
        for seg in segs:
            x0,y0,cx,cy,x1,y1=seg
            if cx is None:mx,my=(x0+x1)/2,(y0+y1)/2;dx,dy=x1-x0,y1-y0
            else:mx=.25*x0+.5*cx+.25*x1;my=.25*y0+.5*cy+.25*y1;dx,dy=x1-x0,y1-y0
            L=(dx*dx+dy*dy)**.5 or 1;nx,ny=-dy/L*3,dx/L*3
            a=_color_at(mx+nx,my+ny+0.013,pieces);b=_color_at(mx-nx,my-ny+0.013,pieces)
            if a!=b:
                for c in (a,b):
                    if c:out.setdefault(c,[]).append(seg)
    return out
def underlay(g):
    # Silhouette complète (tous les bords, y compris ambigus), remplie de la couleur des bords
    # ambigus et dessinée SOUS le reste : elle ne se voit que dans les trous laissés par l'export.
    import numpy as np,cv2
    from collections import Counter
    S=0.5  # 10 px de raster par px écran
    segs=[s for s,f0,f1 in g['all']]
    pts=[]
    for s in segs:pts+= [(s[0],s[1]),(s[4],s[5])]+([(s[2],s[3])] if s[2] is not None else [])
    x0=min(p[0] for p in pts)-40;y0=min(p[1] for p in pts)-40;x1=max(p[0] for p in pts)+40;y1=max(p[1] for p in pts)+40
    W=int((x1-x0)*S)+2;H=int((y1-y0)*S)+2
    m=np.zeros((H,W),np.uint8)
    for s in segs:
        poly=np.array([[(a-x0)*S,(b-y0)*S] for (a,b,c,d) in _flat(s,16) for (a,b) in ((a,b),)]+[[(s[4]-x0)*S,(s[5]-y0)*S]],np.int32)
        cv2.polylines(m,[poly],False,255,2)
    ff=m.copy();mask=np.zeros((H+2,W+2),np.uint8);cv2.floodFill(ff,mask,(0,0),128)
    sil=((ff!=128)).astype(np.uint8)*255
    sil=cv2.erode(sil,np.ones((3,3),np.uint8),iterations=2)
    cs,_=cv2.findContours(sil,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    if not cs:return None
    out=[]
    for c in cs:
        c=cv2.approxPolyDP(c,1.2,True).reshape(-1,2)
        if len(c)<3:continue
        out.append('M'+'L'.join('%s %s'%(fmt(x/S+x0),fmt(y/S+y0)) for x,y in c)+'Z')
    col=Counter(fi for fi,segs2 in g['amb'].items() for _ in segs2).most_common(1)[0][0]
    return {'f':g['fills'][col-1],'p':''.join(out)}
def xor_fill(segs,xmax):
    # Remplissage par parité, bord par bord (règle de balayage du Player) : chaque bord forme
    # avec le bord droit de la forme une bande ; en pair-impair, l'union des bandes donne la
    # parité des bords croisés à droite de chaque point, sans aucune fermeture artificielle.
    out=[];X=fmt(xmax)
    for s in segs:
        out.append('M%s %s'%(fmt(s[0]),fmt(s[1])))
        if s[2] is None:out.append('L%s %s'%(fmt(s[4]),fmt(s[5])))
        else:out.append('Q%s %s %s %s'%(fmt(s[2]),fmt(s[3]),fmt(s[4]),fmt(s[5])))
        out.append('L%s %sL%s %sZ'%(X,fmt(s[5]),X,fmt(s[1])))
    return ''.join(out)
def chain_fill(segs,amb):
    # chaînage non orienté (rendu en pair-impair) ; les bords ambigus ne servent qu'à refermer une boucle
    from collections import defaultdict
    allsegs=[(s,False) for s in segs]+[(s,True) for s in amb]
    at=defaultdict(list)
    for i,(s,a) in enumerate(allsegs):
        at[(s[0],s[1])].append(i);at[(s[4],s[5])].append(i)
    used=[False]*len(allsegs);out=[]
    def rev(s):return (s[4],s[5],s[2],s[3],s[0],s[1])
    def emit(s):
        if s[2] is None:out.append('L%s %s'%(fmt(s[4]),fmt(s[5])))
        else:out.append('Q%s %s %s %s'%(fmt(s[2]),fmt(s[3]),fmt(s[4]),fmt(s[5])))
    for i,(s0,a0) in enumerate(allsegs):
        if used[i]:continue
        used[i]=True;start=(s0[0],s0[1]);out.append('M%s %s'%(fmt(s0[0]),fmt(s0[1])));emit(s0);cur=(s0[4],s0[5])
        while cur!=start:
            best=None
            for pri in (0,1,2):
                for j in at[cur]:
                    if used[j]:continue
                    s,a=allsegs[j]
                    fwd=(s[0],s[1])==cur
                    if pri==0 and not a and fwd:best=(j,s);break
                    if pri==1 and not a:best=(j,s if fwd else rev(s));break
                    if pri==2 and a:best=(j,s if fwd else rev(s));break
                if best:break
            if not best:break
            used[best[0]]=True;emit(best[1]);cur=(best[1][4],best[1][5])
        out.append('Z')
    return ''.join(out)
def defshape(b,ver):
    r=BR(b);cid=r.u16();CURSHAPE[0]=cid;bounds=r.rect();XMAX[0]=bounds[1]+40;f,l=styles(r,ver);nf=r.ub(4);nl=r.ub(4)
    recs=records(r,ver,nf,nl)
    return cid,{'b':[x/20 for x in bounds],'d':build(recs,f,l)}
def lerp(a,b,t):return a+(b-a)*t
def defmorph(b):
    r=BR(b);cid=r.u16();b1=r.rect();b2=r.rect();off=r.u32();endpos=r.p+off
    f,l=styles(r,1,True);nf=r.ub(4);nl=r.ub(4);s=records(r,1,nf,nl,True)
    r2=BR(b,endpos);nf2=r2.ub(4);nl2=r2.ub(4);e=records(r2,1,nf2,nl2,True)
    return cid,{'b1':b1,'b2':b2,'f':f,'l':l,'s':s,'e':e}
def morphAt(m,t):
    def ci(a,b):return [round(lerp(a[i],b[i],t)) for i in range(4)]
    def mi(a,b):return tuple(lerp(a[i],b[i],t) for i in range(6))
    fills=[]
    for f in m['f']:
        if f['t']==0:fills.append({'t':0,'c':ci(f['c'],f['c2'])})
        elif f['t']<0x40:fills.append({'t':f['t'],'m':mi(f['m'],f['m2']),'g':[[round(lerp(a[0],b[0],t))]+ci(a[1:],b[1:]) for a,b in zip(f['g'],f['g2'])]})
        else:fills.append({'t':f['t'],'b':f['b'],'m':mi(f['m'],f['m2'])})
    lines=[{'w':lerp(x['w'],x['w2'],t),'c':ci(x['c'],x['c2'])} for x in m['l']]
    # interpolate records
    E=[x for x in m['e']];ei=0;out=[];sx=sy=0;ex=ey=0
    for k,v in m['s']:
        if k=='s':
            d=dict(v)
            if 'move' in v:
                while E[ei][0]!='s' or 'move' not in E[ei][1]:ei+=1
                em=E[ei][1]['move'];ei+=1
                d['move']=(lerp(v['move'][0],em[0],t),lerp(v['move'][1],em[1],t))
                sx,sy=v['move'];ex,ey=em
            out.append(('s',d))
        else:
            while E[ei][0]=='s':
                if 'move' in E[ei][1]:ex,ey=E[ei][1]['move']
                ei+=1
            ek,ev=E[ei];ei+=1
            def asq(k,v,x0,y0):
                if k=='q':return v
                return ((x0+v[0])/2,(y0+v[1])/2,v[0],v[1])
            if k=='l' and ek=='l':
                out.append(('l',(lerp(v[0],ev[0],t),lerp(v[1],ev[1],t))));sx,sy=v;ex,ey=ev
            else:
                a=asq(k,v,sx,sy);c=asq(ek,ev,ex,ey)
                out.append(('q',tuple(lerp(a[i],c[i],t) for i in range(4))));sx,sy=a[2],a[3];ex,ey=c[2],c[3]
    bb=[lerp(m['b1'][i],m['b2'][i],t)/20 for i in range(4)]
    return {'b':bb,'d':build(out,fills,lines)}
def deffont2(b):
    r=BR(b);cid=r.u16();fl=r.u8();r.u8();nl=r.u8();name=r.bytes(nl).decode('latin-1').strip('\0');n=r.u16()
    base=r.p;wide=fl&8
    offs=[struct.unpack('<I' if wide else '<H',b[base+i*(4 if wide else 2):base+(i+1)*(4 if wide else 2)])[0] for i in range(n+1)]
    glyphs=[]
    for i in range(n):
        gr=BR(b,base+offs[i]);nf=gr.ub(4);nl2=gr.ub(4);recs=records(gr,1,nf,nl2)
        d=build(recs,[{'t':0,'c':[0,0,0,255]}],[])
        glyphs.append(d[0]['p'] if d else '')
        # bounds
    cp=base+offs[n];codes=[]
    for i in range(n):
        if fl&4:codes.append(struct.unpack('<H',b[cp+2*i:cp+2*i+2])[0])
        else:codes.append(b[cp+i])
    adv=None;asc=desc=None
    if fl&0x80:
        q=cp+(2 if fl&4 else 1)*n;asc,desc,lead=struct.unpack('<hhh',b[q:q+6]);q+=6
        adv=list(struct.unpack('<%dh'%n,b[q:q+2*n]))
    # glyph bounds from path numbers
    gb=[]
    import re
    for g in glyphs:
        nums=[float(x) for x in re.findall(r'-?[\d.]+',g)]
        xs=nums[0::2];ys=nums[1::2]
        gb.append([min(xs),max(xs),min(ys),max(ys)] if xs else [0,0,0,0])
    return cid,{'name':name,'g':glyphs,'codes':codes,'adv':adv,'gb':gb,'asc':asc,'desc':desc}
def deftext(b,v2):
    r=BR(b);cid=r.u16();bounds=r.rect();m=r.matrix();gb=r.u8();ab=r.u8()
    recs=[];font=None;col=None;x=0;y=0;h=0
    while True:
        f=r.u8()
        if f==0:break
        if f&8:font=r.u16()
        if f&4:col=rgb(r,v2)
        if f&1:x=r.s16()
        if f&2:y=r.s16()
        if f&8:h=r.u16()
        n=r.u8();gl=[]
        for i in range(n):
            gi=r.ub(gb);ad=r.sb(ab);gl.append([gi,x/20]);x+=ad
        r.align()
        recs.append({'font':font,'c':col,'y':y/20,'h':h,'g':gl})
    return cid,{'b':[v/20 for v in bounds],'m':m,'r':recs}
def placeobj(b):
    r=BR(b);f=r.u8();dep=r.u16();d={'depth':dep,'move':bool(f&1)}
    if f&2:d['id']=r.u16()
    if f&4:d['m']=r.matrix()
    if f&8:d['cx']=r.cxform(True)
    if f&0x10:d['ratio']=r.u16()
    if f&0x20:d['name']=r.string()
    if f&0x40:d['clip']=r.u16()
    return d
serial=[0]
def deftimeline(tl,sid):
    frames=[];labels={};scripts={};disp={};fr=0
    for t,b in tl:
        if t in(26,):
            p=placeobj(b);dep=p['depth']
            if not p['move'] or dep not in disp:
                serial[0]+=1;disp[dep]={'id':p['id'],'s':serial[0],'m':p.get('m',(1,0,0,1,0,0)),'cx':p.get('cx'),'ratio':p.get('ratio'),'name':p.get('name')}
            else:
                o=dict(disp[dep])
                if 'id' in p and p['id']!=o['id']:serial[0]+=1;o['s']=serial[0];o['id']=p['id']
                for k in('m','cx','ratio','name'):
                    if k in p:o[k]=p[k]
                disp[dep]=o
        elif t==28:disp.pop(struct.unpack('<H',b[:2])[0],None)
        elif t==5:disp.pop(struct.unpack('<H',b[2:4])[0],None)
        elif t==43:labels[b[:-1].decode('latin-1')]=fr
        elif t==1:
            frames.append([dict(depth=d,**v) for d,v in sorted(disp.items())]);fr+=1
    return {'frames':frames,'labels':labels}
morphs={}
def handle(tags,top=False):
    for t,b in tags:
        if t in(2,22,32):
            cid,s=defshape(b,{2:1,22:2,32:3}[t]);OUT['shapes'][cid]=s
        elif t==46:cid,m=defmorph(b);morphs[cid]=m
        elif t==48:cid,f=deffont2(b);OUT['fonts'][cid]=f
        elif t in(11,33):cid,x=deftext(b,t==33);OUT['texts'][cid]=x
        elif t==39:
            cid,nf=struct.unpack('<HH',b[:4]);OUT['sprites'][cid]=deftimeline(readtags(b,4),cid)
        elif t==56:
            r=BR(b);k=r.u16()
            for _ in range(k):i=r.u16();OUT['exports'][r.string()]=i
        elif t==14:
            cid=struct.unpack('<H',b[:2])[0];OUT['sounds'][cid]=base64.b64encode(b[9:]).decode()
        elif t==8:OUT['_jt']=b
        elif t==6:
            cid=struct.unpack('<H',b[:2])[0];jt=OUT['_jt']
            data=jt[:-2]+b[2+2:] if b[2:4]==b'\xff\xd8' else jt+b[2:]
            OUT['bitmaps'][cid]=data
        elif t==34:
            r=BR(b);cid=r.u16();r.u8();r.u16();recs=[]
            while True:
                f=r.u8()
                if f==0:break
                ch=r.u16();dep=r.u16();m=r.matrix();r.cxform(True)
                recs.append({'states':f&15,'id':ch,'depth':dep,'m':m})
            OUT['buttons'][cid]=recs
        elif t==37:
            r=BR(b);cid=r.u16();bounds=r.rect();f1=r.u8();f2=r.u8();info={'b':[x/20 for x in bounds]}
            if f1&1:info['font']=r.u16();info['h']=r.u16()/20
            if f1&4:info['c']=list(r.bytes(4))
            if f1&2:r.u16()
            if f2&0x20:info['align']=r.u8();r.u16();r.u16();r.u16();r.s16()
            info['var']=r.string()
            if f1&0x80:info['text']=r.string()
            info['outlines']=bool(f2&1)
            OUT['edittexts'][cid]=info
handle(tags)
OUT['root']=deftimeline(tags,0)
# morph instances: create shapes for each ratio used
for sid,sp in OUT['sprites'].items():
    for fr in sp['frames']:
        for o in fr:
            if o['id'] in morphs:
                rr=o.get('ratio') or 0
                key='%d_%d'%(o['id'],rr)
                if key not in OUT['shapes']:OUT['shapes'][key]=morphAt(morphs[o['id']],rr/65535)
                o['id']=key
# bitmaps -> png/jpeg base64
from PIL import Image
for cid,data in list(OUT['bitmaps'].items()):
    try:
        im=Image.open(io.BytesIO(data));im.load();print('bitmap',cid,im.size,im.mode)
        OUT['bitmaps'][cid]={'w':im.size[0],'h':im.size[1],'src':'data:image/jpeg;base64,'+base64.b64encode(data).decode()}
    except Exception as e:print('bitmap fail',cid,e,data[:8].hex());del OUT['bitmaps'][cid]
OUT.pop('_jt',None)
for k in('m',):pass
json.dump(OUT,open(sys.argv[2],'w'),separators=(',',':'))
print({k:len(v) for k,v in OUT.items() if isinstance(v,dict)})
