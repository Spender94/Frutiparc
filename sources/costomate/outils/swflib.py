import zlib,struct,collections
TAGN={0:'End',1:'ShowFrame',2:'DefineShape',4:'PlaceObject',5:'RemoveObject',6:'DefineBits',7:'DefineButton',8:'JPEGTables',9:'SetBackgroundColor',10:'DefineFont',11:'DefineText',12:'DoAction',13:'DefineFontInfo',14:'DefineSound',15:'StartSound',18:'SoundStreamHead',19:'SoundStreamBlock',20:'DefineBitsLossless',21:'DefineBitsJPEG2',22:'DefineShape2',24:'Protect',26:'PlaceObject2',28:'RemoveObject2',32:'DefineShape3',33:'DefineText2',34:'DefineButton2',35:'DefineBitsJPEG3',36:'DefineBitsLossless2',37:'DefineEditText',39:'DefineSprite',43:'FrameLabel',45:'SoundStreamHead2',46:'DefineMorphShape',48:'DefineFont2',56:'ExportAssets',59:'DoInitAction',62:'DefineFontInfo2'}
class BR:
    def __init__(s,b,p=0):s.b=b;s.p=p;s.bit=0
    def ub(s,n):
        v=0
        for i in range(n):
            byte=s.b[s.p];v=(v<<1)|((byte>>(7-s.bit))&1);s.bit+=1
            if s.bit==8:s.bit=0;s.p+=1
        return v
    def sb(s,n):
        v=s.ub(n)
        if n and v&(1<<(n-1)):v-=1<<n
        return v
    def fb(s,n):return s.sb(n)/65536
    def align(s):
        if s.bit:s.bit=0;s.p+=1
    def u8(s):s.align();v=s.b[s.p];s.p+=1;return v
    def u16(s):s.align();v=struct.unpack('<H',s.b[s.p:s.p+2])[0];s.p+=2;return v
    def s16(s):s.align();v=struct.unpack('<h',s.b[s.p:s.p+2])[0];s.p+=2;return v
    def u32(s):s.align();v=struct.unpack('<I',s.b[s.p:s.p+4])[0];s.p+=4;return v
    def bytes(s,n):s.align();v=s.b[s.p:s.p+n];s.p+=n;return v
    def string(s):
        s.align();e=s.b.index(0,s.p);v=s.b[s.p:e].decode('latin-1');s.p=e+1;return v
    def rect(s):
        n=s.ub(5);v=[s.sb(n) for _ in range(4)];s.align();return v
    def matrix(s):
        s.align();sx=sy=1;r0=r1=0
        if s.ub(1):n=s.ub(5);sx=s.fb(n);sy=s.fb(n)
        if s.ub(1):n=s.ub(5);r0=s.fb(n);r1=s.fb(n)
        n=s.ub(5);tx=s.sb(n);ty=s.sb(n);s.align()
        return (sx,r0,r1,sy,tx,ty)
    def cxform(s,alpha):
        s.align();ha=s.ub(1);hm=s.ub(1);n=s.ub(4);m=[256]*4;a=[0]*4
        k=4 if alpha else 3
        if hm:m=[s.sb(n) for _ in range(k)]+([256] if not alpha else [])
        if ha:a=[s.sb(n) for _ in range(k)]+([0] if not alpha else [])
        s.align();return (m,a)
def readtags(b,p=0):
    tags=[]
    while p<len(b):
        h=struct.unpack('<H',b[p:p+2])[0];p+=2;t=h>>6;l=h&63
        if l==63:l=struct.unpack('<I',b[p:p+4])[0];p+=4
        tags.append((t,b[p:p+l]));p+=l
        if t==0:break
    return tags
def load(path):
    d=open(path,'rb').read()
    body=zlib.decompress(d[8:]) if d[:3]==b'CWS' else d[8:]
    r=BR(body);rect=r.rect();rate,count=struct.unpack('<HH',body[r.p:r.p+4])
    return d[3],rect,rate/256,count,readtags(body,r.p+4)
