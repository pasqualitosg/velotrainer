import sys; sys.path[:0]=['/tmp/geo3']
from roofs import *
from road3 import sample
r=pickle.load(open('roofs.pkl','rb')); sd=np.array([-.970,.242]); L_=[]
allU=unary_union([x['p'] for x in r])
for x in r:
    x['L']=np.nan
    if x['k'] in('stadt','agostino','duomo','gesu','gesu2','bernardo','porta','spital','dach'): continue
    V=x['V'][:x['nb']]; c=np.array(x['p'].centroid.coords[0]); m=[]
    for i in range(len(V)):
        a,b=V[i-1],V[(i+1)%len(V)]; e=b-a; n=np.array([e[1],-e[0]]); n/=max(np.hypot(*n),1e-6)
        if n@sd<.45: continue
        t=np.arange(.6,24,.3); P_=V[i]+t[:,None]*sd; col=sample(P_); lum=col.mean(1); dk=(lum<78)
        ins=shapely.contains_xy(allU,P_[:,0],P_[:,1])
        k=0; miss=0; 
        for j in range(len(t)):
            if ins[j] and t[j]>1: k=-1; break
            if dk[j]: k=j;miss=0
            else:
                miss+=1
                if miss>2: break
        if k>2: m.append(t[k])
    if len(m)>=3: x['L']=np.percentile(m,50)
L_=np.array([x['L'] for x in r if x['k'] in('vorstadt','hof') and x['p'].area>70]); print('Schatten gemessen',np.isfinite(L_).sum(),'von',len(L_),np.nanpercentile(L_,[10,25,50,75,90]).round(1))
tan=7.3/np.nanmedian(L_); print('Sonnenhöhe etwa',np.degrees(np.arctan(tan)).round(1))
rng=np.random.default_rng(5)
for x in r:
    A=x['p'].area; k=x['k']; 
    if x['h']: h=x['h']
    elif k=='stadt':
        d=line.distance(x['p']); s_=SR[hroad(x['p'].centroid.coords[0])[2]]; h=(rng.uniform(11.5,14.5) if A>220 else rng.uniform(10,12.5)) if d<9 and s_>6370 else (rng.uniform(8.5,11.5) if A>60 else rng.uniform(5.5,8))
        if A<22: h=rng.uniform(4,7)
    else:
        h=np.clip(x['L']*tan,*((4.6,9.4) if k=='hof' else (3,10.5))) if np.isfinite(x['L']) else (6.4 if A>70 else 3)
        if A<45: h=min(h,3.6)
    x['H']=float(h)
pickle.dump(r,open('roofs2.pkl','wb')); print(np.percentile([x['H'] for x in r if x['k'] in('vorstadt','hof')],[10,50,90]).round(1))
