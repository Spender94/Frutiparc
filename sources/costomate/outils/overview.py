import sys,struct;sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from swflib import *
ver,rect,rate,count,tags=load(sys.argv[1])
print('ver',ver,'rect',[x/20 for x in rect],'rate',rate,'frames',count)
def dump(tags,ind=''):
    for t,b in tags:
        n=TAGN.get(t,t);extra=''
        if t in(2,22,32,46,39,14,11,37,48,34,6,10):extra='id=%d'%struct.unpack('<H',b[:2])[0]
        if t==39:extra+=' frames=%d'%struct.unpack('<H',b[2:4])[0]
        if t==56:
            r=BR(b);k=r.u16();extra=' '.join('%d:%s'%(r.u16(),r.string()) for _ in range(k))
        if t==43:extra=b[:-1].decode('latin-1')
        if t==26:
            r=BR(b);f=r.u8();dep=r.u16();cid=r.u16() if f&2 else None
            extra='flags=%x depth=%d id=%s'%(f,dep,cid)
            if f&0x20:
                if f&4:r.matrix()
                if f&8:r.cxform(True)
                if f&0x10:r.u16()
                extra+=' name='+r.string()
        if t==9:extra=b.hex()
        if t==12:extra='len=%d'%len(b)
        print(ind+str(n),extra)
        if t==39:dump(readtags(b,4),ind+'   ')
dump(tags)
