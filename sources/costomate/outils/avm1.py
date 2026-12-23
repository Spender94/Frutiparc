import struct
OPS={0x04:'nextFrame',0x05:'prevFrame',0x06:'play',0x07:'stop',0x08:'toggleQuality',0x09:'stopSounds',0x0A:'add',0x0B:'subtract',0x0C:'multiply',0x0D:'divide',0x0E:'equals',0x0F:'less',0x10:'and',0x11:'or',0x12:'not',0x13:'stringEquals',0x14:'stringLength',0x15:'stringExtract',0x17:'pop',0x18:'toInteger',0x1C:'getVariable',0x1D:'setVariable',0x20:'setTarget2',0x21:'stringAdd',0x22:'getProperty',0x23:'setProperty',0x24:'cloneSprite',0x25:'removeSprite',0x26:'trace',0x27:'startDrag',0x28:'endDrag',0x29:'stringLess',0x2A:'throw',0x2B:'castOp',0x2C:'implementsOp',0x30:'randomNumber',0x31:'mbStringLength',0x32:'charToAscii',0x33:'asciiToChar',0x34:'getTime',0x35:'mbStringExtract',0x36:'mbCharToAscii',0x37:'mbAsciiToChar',0x3A:'delete',0x3B:'delete2',0x3C:'defineLocal',0x3D:'callFunction',0x3E:'return',0x3F:'modulo',0x40:'newObject',0x41:'defineLocal2',0x42:'initArray',0x43:'initObject',0x44:'typeOf',0x45:'targetPath',0x46:'enumerate',0x47:'add2',0x48:'less2',0x49:'equals2',0x4A:'toNumber',0x4B:'toString',0x4C:'pushDuplicate',0x4D:'stackSwap',0x4E:'getMember',0x4F:'setMember',0x50:'increment',0x51:'decrement',0x52:'callMethod',0x53:'newMethod',0x54:'instanceOf',0x55:'enumerate2',0x60:'bitAnd',0x61:'bitOr',0x62:'bitXor',0x63:'bitLShift',0x64:'bitRShift',0x65:'bitURShift',0x66:'strictEquals',0x67:'greater',0x68:'stringGreater',0x69:'extends',
0x81:'gotoFrame',0x83:'getURL',0x87:'storeRegister',0x88:'constantPool',0x8A:'waitForFrame',0x8B:'setTarget',0x8C:'gotoLabel',0x8D:'waitForFrame2',0x8E:'defineFunction2',0x8F:'try',0x94:'with',0x96:'push',0x99:'jump',0x9A:'getURL2',0x9B:'defineFunction',0x9D:'if',0x9E:'call',0x9F:'gotoFrame2'}
def cstr(b,p):
    e=b.index(0,p);return b[p:e].decode('latin-1'),e+1
def dis(b,ind='',out=None,pool=None):
    if out is None:out=[]
    if pool is None:pool=[[]]
    p=0
    while p<len(b):
        op=b[p];start=p;p+=1
        if op==0:out.append(ind+'%04x end'%start);break
        L=0;data=b''
        if op>=0x80:L=struct.unpack('<H',b[p:p+2])[0];p+=2;data=b[p:p+L];p+=L
        name=OPS.get(op,'op%02x'%op);arg=''
        if op==0x88:
            n=struct.unpack('<H',data[:2])[0];q=2;pool[0]=[]
            for i in range(n):s,q=cstr(data,q);pool[0].append(s)
            arg=str(len(pool[0]))+' entries'
        elif op==0x96:
            q=0;items=[]
            while q<len(data):
                t=data[q];q+=1
                if t==0:s,q=cstr(data,q);items.append(repr(s))
                elif t==1:items.append(repr(struct.unpack('<f',data[q:q+4])[0]));q+=4
                elif t==2:items.append('null')
                elif t==3:items.append('undefined')
                elif t==4:items.append('r%d'%data[q]);q+=1
                elif t==5:items.append('true' if data[q] else 'false');q+=1
                elif t==6:
                    x=data[q:q+8];x=x[4:]+x[:4];items.append(repr(struct.unpack('<d',x)[0]));q+=8
                elif t==7:items.append(str(struct.unpack('<i',data[q:q+4])[0]));q+=4
                elif t==8:items.append('"%s"'%pool[0][data[q]]);q+=1
                elif t==9:items.append('"%s"'%pool[0][struct.unpack('<H',data[q:q+2])[0]]);q+=2
            arg=', '.join(items)
        elif op in(0x99,0x9D):
            off=struct.unpack('<h',data)[0];arg='-> %04x'%(p+off)
        elif op==0x87:arg='r%d'%data[0]
        elif op==0x81:arg=str(struct.unpack('<H',data)[0])
        elif op==0x8C:arg=cstr(data,0)[0]
        elif op==0x83:a,q=cstr(data,0);c,q=cstr(data,q);arg=a+' '+c
        elif op==0x9F:arg=data.hex()
        elif op==0x8B:arg=cstr(data,0)[0]
        elif op==0x9B:
            nm,q=cstr(data,0);n=struct.unpack('<H',data[q:q+2])[0];q+=2;ps=[]
            for i in range(n):s,q=cstr(data,q);ps.append(s)
            sz=struct.unpack('<H',data[q:q+2])[0]
            out.append(ind+'%04x function %s(%s) {'%(start,nm,','.join(ps)))
            dis(b[p:p+sz],ind+'    ',out,pool);out.append(ind+'}');p+=sz;continue
        elif op==0x8E:
            nm,q=cstr(data,0);n,rc,fl=struct.unpack('<HBH',data[q:q+5]);q+=5;ps=[]
            for i in range(n):
                r=data[q];q+=1;s,q=cstr(data,q);ps.append('%s=r%d'%(s,r) if r else s)
            sz=struct.unpack('<H',data[q:q+2])[0]
            out.append(ind+'%04x function2 %s(%s) regs=%d flags=%x {'%(start,nm,','.join(ps),rc,fl))
            dis(b[p:p+sz],ind+'    ',out,pool);out.append(ind+'}');p+=sz;continue
        elif op==0x94:
            sz=struct.unpack('<H',data)[0];out.append(ind+'%04x with {'%start)
            dis(b[p:p+sz],ind+'    ',out,pool);out.append(ind+'}');p+=sz;continue
        elif L:arg=data.hex()
        out.append(ind+'%04x %s %s'%(start,name,arg))
    return out
