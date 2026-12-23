# fusionne la bibliothèque de choral.swf dans celle de costo (ids +1000, exports préfixés)
import json
OFF=1000
def rid(x):
    if isinstance(x,int):return x+OFF
    if isinstance(x,str) and x.isdigit():return str(int(x)+OFF)
    if isinstance(x,str) and '_' in x:a,b=x.split('_',1);return '%d_%s'%(int(a)+OFF,b)
    return x
def remap(L):
    O={}
    for k in('shapes','sprites','texts','fonts','buttons','edittexts','bitmaps'):
        O[k]={rid(i):v for i,v in L[k].items()}
    for t in O['texts'].values():
        for r in t['r']:r['font']=rid(r['font'])
    for e in O['edittexts'].values():
        if 'font' in e:e['font']=rid(e['font'])
    for b in O['buttons'].values():
        for r in b:r['id']=rid(r['id'])
    def fr(sp):
        for f in sp['frames']:
            for o in f:o['id']=rid(o['id']);o['s']=o['s']+500000
    for sp in O['sprites'].values():fr(sp)
    fr(L['root']);O['root']=L['root']
    O['exports']={'choral:'+k:rid(v) for k,v in L['exports'].items()}
    for sh in O['shapes'].values():
        for d in sh['d']:
            if 'f' in d and d['f']['t']>=0x40:d['f']['b']=rid(d['f']['b'])
    return O
