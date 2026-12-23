import sys,re
lines=open(sys.argv[1]).read().split('\n')
out=[];st=[];labels=set()
for l in lines:
    m=re.search(r'-> ([0-9a-f]{4})',l)
    if m:labels.add(m.group(1))
def toks(s):
    # split push args respecting quotes
    res=[];cur='';q=None
    for ch in s:
        if q:
            cur+=ch
            if ch==q:q=None
        elif ch in'"\'':q=ch;cur+=ch
        elif ch==',':res.append(cur.strip());cur=''
        else:cur+=ch
    if cur.strip():res.append(cur.strip())
    return res
def P():return st.pop() if st else '<?>'
def lit(x):
    if x.startswith('"') or x.startswith("'"):return '"'+x[1:-1]+'"'
    return x
def name(x):
    return x[1:-1] if x.startswith('"') else '['+x+']'
bin={'add':'+','add2':'+','subtract':'-','multiply':'*','divide':'/','less':'<','less2':'<','equals':'==','equals2':'==','greater':'>','modulo':'%','and':'&&','or':'||','stringAdd':'+','bitAnd':'&','bitOr':'|','bitXor':'^','bitLShift':'<<','bitRShift':'>>','bitURShift':'>>>','strictEquals':'===','stringEquals':'==','stringLess':'<','stringGreater':'>'}
for l in lines:
    m=re.match(r'^(\s*)([0-9a-f]{4}) (\S+) ?(.*)$',l)
    if not m:
        s=l.strip()
        if s.startswith('=====') : st=[];out.append(l);continue
        if s=='}' :out.append(l);continue
        if s.startswith('-- '):out.append(l);continue
        out.append(l);continue
    ind,addr,op,arg=m.groups()
    if addr in labels:
        out.append(ind+'L'+addr+':'+(('   /*stack:'+' | '.join(st)+'*/') if st else ''))
    E=lambda s:out.append(ind+s)
    if op in('function','function2','with'):
        st=[];out.append(ind+op+' '+arg);continue
    if op=='push':
        for t in toks(arg):
            st.append(lit(t) if not t.startswith('r') or not t[1:].isdigit() else t)
    elif op=='constantPool':pass
    elif op=='getVariable':v=P();st.append(name(v))
    elif op=='setVariable':v=P();n=P();E(name(n)+' = '+v+';')
    elif op=='defineLocal':v=P();n=P();E('var '+name(n)+' = '+v+';')
    elif op=='defineLocal2':n=P();E('var '+name(n)+';')
    elif op=='getMember':k=P();o=P();st.append(o+('.'+k[1:-1] if k.startswith('"') and re.match(r'^"[A-Za-z_$][\w$]*"$',k) else '['+k+']'))
    elif op=='setMember':v=P();k=P();o=P();E(o+('.'+k[1:-1] if k.startswith('"') and re.match(r'^"[A-Za-z_$][\w$]*"$',k) else '['+k+']')+' = '+v+';')
    elif op in bin:b=P();a=P();st.append('('+a+' '+bin[op]+' '+b+')')
    elif op=='not':a=P();st.append('!'+a)
    elif op=='increment':a=P();st.append('('+a+'+1)')
    elif op=='decrement':a=P();st.append('('+a+'-1)')
    elif op in('callFunction','newObject'):
        n=P();k=P()
        try:k=int(float(k))
        except:k=0
        a=[P() for _ in range(k)]
        st.append(('new ' if op=='newObject' else '')+name(n)+'('+', '.join(a)+')')
    elif op in('callMethod','newMethod'):
        n=P();o=P();k=P()
        try:k=int(float(k))
        except:k=0
        a=[P() for _ in range(k)]
        st.append(o+'.'+(n[1:-1] if n.startswith('"') else '['+n+']')+'('+', '.join(a)+')')
    elif op=='initArray':
        k=int(float(P()));a=[P() for _ in range(k)];st.append('['+', '.join(a)+']')
    elif op=='initObject':
        k=int(float(P()));a=[]
        for _ in range(k):v=P();n=P();a.append(n+':'+v)
        st.append('{'+', '.join(a)+'}')
    elif op=='pop':
        v=P();
        if v!='<?>':E(v+';')
    elif op=='pushDuplicate':
        v=st[-1] if st else '<?>';st.append(v)
    elif op=='stackSwap':
        a=P();b=P();st.append(a);st.append(b)
    elif op=='storeRegister':
        v=st[-1] if st else '<?>';E(arg+' = '+v+';');st[-1:]=[arg] if st else []
    elif op=='if':c=P();E('if '+c+' goto '+arg.split()[-1]+';')
    elif op=='jump':E('goto '+arg.split()[-1]+';')
    elif op=='return':E('return '+P()+';')
    elif op=='getProperty':i=P();t=P();st.append('getProp('+t+','+i+')')
    elif op=='setProperty':v=P();i=P();t=P();E('setProp('+t+','+i+','+v+');')
    elif op=='randomNumber':st.append('random('+P()+')')
    elif op=='toInteger':st.append('int('+P()+')')
    elif op=='toNumber':st.append('Number('+P()+')')
    elif op=='toString':st.append('String('+P()+')')
    elif op=='typeOf':st.append('typeof('+P()+')')
    elif op=='getTime':st.append('getTimer()')
    elif op=='removeSprite':E('removeMovieClip('+P()+');')
    elif op=='cloneSprite':d=P();t=P();s=P();E('duplicateMovieClip('+s+','+t+','+d+');')
    elif op=='delete':k=P();o=P();E('delete '+o+'['+k+'];')
    elif op=='delete2':E('delete '+P()+';')
    elif op=='trace':E('trace('+P()+');')
    elif op=='end':pass
    elif op=='enumerate2' or op=='enumerate':o=P();st.append('null');E('/*enumerate '+o+'*/')
    elif op=='startDrag':E('startDrag(...)')
    elif op=='stringLength':st.append('length('+P()+')')
    elif op=='stringExtract':c=P();i=P();s=P();st.append('substring('+s+','+i+','+c+')')
    elif op=='targetPath':st.append('targetPath('+P()+')')
    elif op=='instanceOf':c=P();o=P();st.append('('+o+' instanceof '+c+')')
    else:E(op+' '+arg+(('   /*stack:'+' | '.join(st)+'*/') if st else ''))
print('\n'.join(out))
