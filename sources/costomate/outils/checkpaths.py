import json,re,sys
L=json.load(open(sys.argv[1]))
bad={}
for sid,sh in L['shapes'].items():
    for d in sh['d']:
        if 'f' not in d:continue
        for sub in d['p'].split('Z'):
            if not sub:continue
            nums=re.findall(r'-?[\d.]+',sub)
            if len(nums)<4:continue
            first=(nums[0],nums[1]);last=(nums[-2],nums[-1])
            if first!=last:bad[sid]=bad.get(sid,0)+1
print(len(bad),sorted(bad.items(),key=lambda x:-x[1])[:30])
