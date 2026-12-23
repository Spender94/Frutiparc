import sys,struct;sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from swflib import *;from avm1 import dis
ver,rect,rate,count,tags=load(sys.argv[1])
def walk(tags,where):
    fr=0
    for t,b in tags:
        if t==1:fr+=1
        if t==12:
            print('===== %s frame %d'%(where,fr));print('\n'.join(dis(b)))
        if t==39:walk(readtags(b,4),'sprite%d'%struct.unpack('<H',b[:2])[0])
        if t==34:
            print('===== button %d'%struct.unpack('<H',b[:2])[0]);r=BR(b);r.u16();r.u8();off=r.u16()
            p=3+off
            while True:
                nx,cond=struct.unpack('<HH',b[p:p+4]);print('-- cond %x'%cond)
                end=p+nx if nx else len(b)
                print('\n'.join(dis(b[p+4:end])))
                if not nx:break
                p+=nx
walk(tags,'root')
