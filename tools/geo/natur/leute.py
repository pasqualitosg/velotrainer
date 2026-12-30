# Fussgänger aus dem MakeHuman-Grundmodell (CC0): vier Personen, Gehzyklus und Standbilder → people.bin
import sys; sys.path.insert(0,'/tmp/as')
from man import *
import man, struct, fast_simplification as fs
from scipy.spatial import cKDTree
SC=.1; BODY=13380; D=math.radians
GR={}; g=None
for l in open('mh_base.obj'):
    if l.startswith('g '): g=l.split()[1]
    elif l.startswith('f '): GR.setdefault(g,[]).append([int(t.split('/')[0])-1 for t in l.split()[1:]])
def tris(q): q=np.array(q); return np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]])
def vnorm(P,T):
    n=np.zeros_like(P); f=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]])
    for k in range(3): np.add.at(n,T[:,k],f)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
N=len(man.V); nbr=[set() for _ in range(N)]
for q in sum(GR.values(),[]):
    for k in range(4): a,b=q[k],q[(k+1)%4]; nbr[a].add(b); nbr[b].add(a)
nbr=[np.array(sorted(a)) if a else np.array([i]) for i,a in enumerate(nbr)]
def smooth(P,w,it,lam=.6):
    P=P.copy(); I=np.nonzero(w>.001)[0]
    for _ in range(it): A=np.array([P[nbr[i]].mean(0) for i in I]); P[I]+=(A-P[I])*(w[I,None]*lam)
    return P
ss=lambda a,b,x: (lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def wt(p):
    w=np.zeros(N)
    for b,q in W.items():
        if re.match(p,b):
            for i,z in q: w[i]+=z
    return w
WA=wt(r'(upperarm|lowerarm|shoulder|clavicle)'); WH=wt(r'(wrist|finger|metac)'); WK=wt(r'(head|neck0[23]|jaw|eye|oris|orb|lev|risor|temp|spec|ocu|tong)'); WL=wt(r'(upperleg|lowerleg)'); WF=wt(r'(foot|toe)')
def tab(t,f): # periodische Tabelle (10 Stützstellen), Grad
    x=(f%1)*10; i=int(x); u=x-i; u=u*u*(3-2*u); return t[i%10]*(1-u)+t[(i+1)%10]*u
HIP=[24,21,12,2,-7,-12,-6,11,24,27]; KNEE=[4,14,15,8,5,11,36,58,44,14]; ANK=[1,-6,3,7,10,4,-16,-8,0,3]
def lx(a): return rot([1,0,0],D(a))
def arm(r,s,side,ab,flex,elb,inn=0,tw=0): # Oberarm: ab = seitlich, flex = nach vorn; elb = Beugung
    sg=1 if s=='L' else -1; S=r.head('upperarm01.'+s); d=np.array([math.sin(D(ab))*sg,-math.cos(D(ab))*math.cos(D(flex)),math.sin(D(flex))*math.cos(D(ab))]); r.world('upperarm01.'+s,between(r.head('lowerarm01.'+s)-S,d))
    E=r.head('lowerarm01.'+s); u=d/np.linalg.norm(d); fw=np.array([-math.sin(D(inn))*sg,0,1.]); fw-=u*(fw@u); fw/=np.linalg.norm(fw); e=u*math.cos(D(elb))+fw*math.sin(D(elb)); r.world('lowerarm01.'+s,between(r.head('wrist.'+s)-E,e)); ax=e/np.linalg.norm(e)
    v=r.head('finger2-1.'+s)-r.head('finger5-1.'+s); p=lambda v:(v-ax*(v@ax))/max(1e-6,np.linalg.norm(v-ax*(v@ax))); want=np.array([0.15*sg,0.25,1.]) if tw==0 else np.array([-sg*.9,.35,.2]); an=math.atan2(np.cross(p(v),p(want))@ax,p(v)@p(want)); r.world('lowerarm02.'+s,rot(ax,an*.5)); r.world('wrist.'+s,rot(ax,an*.5)); hd=r.head('finger3-1.'+s)-r.head('wrist.'+s); r.world('wrist.'+s,between(hd,ax*1.0+np.array([0,0,.05])))
    for f in range(2,6):
        for k in (1,2,3):
            b=f'finger{f}-{k}.{s}'; n=r.G[b]@r.plane(b); A=D((14,20,12)[k-1]+f*2); R0=r.R[b].copy(); best=None; palm=(r.head('finger3-1.'+s)+r.head('wrist.'+s))/2
            for q in (1,-1): r.R[b]=R0.copy(); r.fk(); r.world(b,rot(n,A*q)); e2=np.linalg.norm(r.tail(f'finger{f}-3.{s}')-palm); best=min(best,(e2,q)) if best else (e2,q)
            r.R[b]=R0; r.fk(); r.world(b,rot(n,A*best[1]))
def leg(r,s,hip,knee,ank,ab=0,turn=0):
    sg=1 if s=='L' else -1; r.world('upperleg01.'+s,rot([0,0,1],D(ab*sg))@lx(-hip)); r.world('lowerleg01.'+s,lx(knee)); r.world('foot.'+s,lx(-ank)); 
    if turn: r.world('upperleg01.'+s,rot([0,1,0],D(turn*sg)))
def base(X):
    r=Rig(X); r.fk(); 
    for s,sg in (('L',1),('R',-1)): # Beine senkrecht stellen
        h=r.head('upperleg01.'+s); a=r.head('foot.'+s); r.world('upperleg01.'+s,between(a-h,np.array([.028*sg,-1,0.0]))); f=r.head('toe1-1.'+s)-r.head('foot.'+s) if f'toe1-1.{s}' in r.P else np.array([0,-.3,1.]); 
    return r
def pose(X,name,f=0):
    r=base(X); 
    if name=='walk':
        r.world('root',rot([0,1,0],D(4*math.cos(2*math.pi*f)))@lx(2)); r.world('spine03',rot([0,1,0],D(-8*math.cos(2*math.pi*f)))); r.world('neck02',rot([0,1,0],D(4*math.cos(2*math.pi*f))))
        for s,o in (('L',0),('R',.5)): leg(r,s,tab(HIP,f+o),tab(KNEE,f+o),tab(ANK,f+o)-tab(HIP,f+o)*0+0)
        for s,o in (('L',.5),('R',0)): q=math.cos(2*math.pi*(f+o)); arm(r,s,0,7,2+19*q,18+12*max(0,q),12)
    elif name=='stand':
        r.world('root',rot([0,0,1],D(2.5))); r.world('spine03',rot([0,0,1],D(-4))); leg(r,'L',0,1,0,1.5); leg(r,'R',9,17,-8,5,10); arm(r,'L',0,7,-3,14,10); arm(r,'R',0,9,4,22,14); r.world('neck02',rot([0,1,0],D(16)))
    elif name=='talk':
        r.world('root',rot([0,0,1],D(-2.5))); r.world('spine03',rot([0,0,1],D(4))@lx(2)); leg(r,'R',0,1,0,1.5); leg(r,'L',8,15,-7,6,12); arm(r,'L',0,8,14,82,32,1); arm(r,'R',0,24,-14,78,72,1); r.world('neck02',rot([0,1,0],D(-14))@lx(4))
    elif name=='phone':
        r.world('spine03',lx(5)); leg(r,'L',2,4,-2,2); leg(r,'R',2,5,-3,4,8); arm(r,'L',0,9,22,96,34,1); arm(r,'R',0,9,20,92,36,1); r.world('neck01',lx(8)); r.world('neck02',lx(10)); r.world('head',lx(12))
    elif name=='sit':
        r.world('root',lx(-6)); r.world('spine03',lx(10)); leg(r,'L',78,84,6,7); leg(r,'R',76,72,2,9); arm(r,'L',0,14,34,64,24,1); arm(r,'R',0,16,30,82,30,1); r.world('neck02',rot([0,1,0],D(12))@lx(-2))
    out,tot=r.skin(); return out/np.maximum(tot,1e-6)[:,None],r
PEOPLE=[dict(n='mann',sex='male',mu=.25,tall=.03,hair=0,skirt=0),dict(n='herr',sex='male',mu=.05,tall=-.1,hair=0,skirt=0,belly=.075),dict(n='frau',sex='female',mu=0,tall=0,hair=1,skirt=0),dict(n='kleid',sex='female',mu=0,tall=0,hair=1,skirt=1)]
OUT=[]; blob=bytearray()
def put(a): 
    while len(blob)%4: blob.append(0)
    o=len(blob); blob.extend(np.ascontiguousarray(a).tobytes()); return o
for P in PEOPLE:
    X=person(P['sex'],P['mu'],P['tall'])*SC; J=joints(X); X-=np.array([0,X[:BODY,1].min(),0]); r=base(X); 
    y=X[:,1]; hipy=r.h['upperleg01.L'][1]; ank=r.h['foot.L'][1]; neck=r.h['neck01'][1]; a0,a1=r.h['upperarm01.L'],r.h['lowerarm01.L']; a2=r.h['wrist.L']; al=X*[1,1,1]; al[:,0]=np.abs(al[:,0]); tarm=(al-a0)@((a1-a0)/np.linalg.norm(a1-a0)**2); t2=(al-a1)@((a2-a1)/np.linalg.norm(a2-a1)**2); tarm=np.where(tarm>1,1+np.clip(t2,0,2),tarm)
    part=np.zeros(N,np.uint8); part[(WA>.5)&(tarm>.12)]=1; part[WH>.5]=3; part[WK>.5]=2; 
    for k,v in (('helper-hair',4),('helper-l-eye',5),('helper-r-eye',5),('helper-skirt',6)): part[np.unique(np.array(GR[k]))]=v
    T=tris(GR['body']); R=X.copy()
    if P.get('belly'): b=np.exp(-((y-hipy-.16)/.13)**2)*ss(-.02,.12,X[:,2])*(WA<.3); R[:,2]+=b*P['belly']; R[:,0]*=1+.10*np.exp(-((y-hipy-.10)/.16)**2)*(WA<.3)
    e0=X[np.unique(np.array(GR['helper-l-eye']))]; EYE=e0.mean(0); EYE=np.array([abs(EYE[0]),EYE[1],EYE[2]+.012])
    re_=X-EYE; hz=re_[:,2]; line=np.where(hz>-.045,.058+.25*np.abs(X[:,0])*0-.012*ss(.0,.07,np.abs(X[:,0])),np.where(hz>-.075,.018,np.where(hz>-.10,.030,-.062))); hairv=ss(-.012,.012,re_[:,1]-line)*(part==2)*(1-P['hair']*0)
    R=R if 0 else R
    HAIR=hairv
    # Schuhe: Zehen glätten, Sohle
    fo=np.clip(WF*1.2,0,1)*(part==0); R=smooth(R,fo,22,.5); n=vnorm(R,T); R+=n*(fo*.009)[:,None]; m=R[:BODY,1].min(); R[:BODY][fo[:BODY]>.6,1]=np.maximum(R[:BODY][fo[:BODY]>.6,1],m+.004)
    n=vnorm(R,T); R+=n*(HAIR*(.009 if not P['hair'] else .001))[:,None]
    # Kleidung: glätten und etwas weiter als der Körper
    cloth=((part==0)|(part==1))*(1-ss(neck-.03,neck+.01,y)*(np.abs(X[:,0])<.09))*(1-fo)*(tarm<1.9); R=smooth(R,cloth*.9,9 if P['sex']=='male' else 15,.5); n=vnorm(R,T); leg_=ss(hipy-.02,hipy-.20,y)*(part==0); R+=n*(cloth*(.010+.010*leg_*ss(hipy-.3,ank+.05,y)))[:,None]
    for sx in (1,-1): # Hosenbein: unten gerade
        I=np.nonzero((leg_>.2)&(X[:,0]*sx>0)&(fo<.3)&(np.arange(N)<BODY))[0]; k=r.h['lowerleg01.'+('L' if sx>0 else 'R')]; f=r.h['foot.'+('L' if sx>0 else 'R')]; t=np.clip((k[1]-R[I,1])/(k[1]-f[1]),0,1.0); cx=k[0]+(f[0]-k[0])*t; cz=k[2]+(f[2]-k[2])*t+.004; d=np.stack([R[I,0]-cx,R[I,2]-cz],1); l=np.linalg.norm(d,axis=1)+1e-6; want=np.where(l<.066,.066+(l-.066)*.25,.066+(l-.066)*.35)-.004*t; w=ss(-.55,.05,(k[1]-R[I,1])/(k[1]-f[1])); R[I,0]=cx+d[:,0]/l*(l+(want-l)*w); R[I,2]=cz+d[:,1]/l*(l+(want-l)*w)
    # Netz: Körper vereinfacht, Haare, Augen, Rock
    pts,tr=[],[]
    def add(tri,target):
        u,inv=np.unique(tri,return_inverse=True); t=inv.reshape(-1,3); p=R[u]
        if target and len(t)>target:
            q,s=fs.simplify(p.astype(np.float32),t.astype(np.int32),target_count=target,agg=4); _,i=cKDTree(p).query(q); s=i[s]; s=s[(s[:,0]!=s[:,1])&(s[:,1]!=s[:,2])&(s[:,0]!=s[:,2])]; w,inv=np.unique(s,return_inverse=True); u=u[w]; t=inv.reshape(-1,3)
        b=sum(len(x) for x in pts); pts.append(u); tr.append(t+b)
    HB=np.array([q for q in GR['body']]); hw=(WK[HB].mean(1)>.5); hd=(WH[HB].mean(1)>.5); add(tris(HB[WK[HB].mean(1)>.22]),1150); add(tris(HB[WH[HB].mean(1)>.25]),560); add(tris(HB[(WK[HB].mean(1)<.62)&(WH[HB].mean(1)<.62)]),2500)
    add(tris(GR['helper-l-eye']+GR['helper-r-eye']),90)
    if P['hair']: 
        hn=vnorm(R,tris(GR['helper-hair'])); I=np.unique(np.array(GR['helper-hair'])); R[I]+=hn[I]*.004; ht=tris(GR['helper-hair']); c=R[ht].mean(1); rel=c-EYE; keep=~((rel[:,2]>-.055)&(rel[:,1]<.052))&~((rel[:,2]>-.03)&(rel[:,1]<.085)&(np.abs(c[:,0])<.055))&(c[:,1]>neck-.06); ht=ht[keep]; par=list(range(N))
        def find(a):
            while par[a]!=a: par[a]=par[par[a]]; a=par[a]
            return a
        for a,b,c in ht: par[find(a)]=find(b); par[find(b)]=find(c)
        cid=np.array([find(a) for a,_,_ in ht]); q,c=np.unique(cid,return_counts=True); zc=R[ht].mean(1)-EYE; big={int(x) for x,k in zip(q,c) if k>=60 or (zc[cid==x][:,2].mean()<-.075) or (zc[cid==x][:,1].mean()>.07)}; ht=ht[[int(x) in big for x in cid]]; add(ht,0)
    if P['skirt']: sn=vnorm(R,tris(GR['helper-skirt'])); I=np.unique(np.array(GR['helper-skirt'])); R[I]+=sn[I]*.016; st=tris(GR['helper-skirt']); add(st[R[st][:,:,1].mean(1)>r.h['lowerleg01.L'][1]-.03],0)
    shoes=[]; 
    if not P['skirt']:
        fw=W and None; w=WF.copy(); 
        for s,sg in (('L',1),('R',-1)):
            I=np.nonzero((w>.55)&(X[:,0]*sg>0)&(np.arange(N)<BODY))[0]; F=X[I]; heel=F[np.argmin(F[:,2])]; toe=F[np.argmax(F[:,2])]; mid=lambda z0,z1:F[(F[:,2]>=z0)&(F[:,2]<=z1)][:,[0,2]]; zz0,zz1=F[:,2].min(),F[:,2].max(); a=mid(zz0,zz0+.05); b=mid(zz1-.09,zz1-.03); a=(a.min(0)+a.max(0))/2; b=(b.min(0)+b.max(0))/2; d=(b-a)/np.linalg.norm(b-a); d=np.array([d[0],0,d[1]]); q=np.cross([0,1,0],d); o3=np.array([a[0],0,a[1]]); lo=(F-o3)@d; la=(F-o3)@q; L0,L1=lo.min(),lo.max(); LL=L1-L0; pv=[]; NS=15; NR=16; sole=X[:BODY,1].min()
            for k in range(NS):
                f=k/(NS-1); e=L0-.010+(LL+.026)*f; near=np.abs(lo-np.clip(e,L0+.012,L1-.022))<.016; wl,wr=la[near].min()-.006,la[near].max()+.006; c=(wl+wr)/2; h=(wr-wl)/2; tip=1.0 if .10<f<.80 else math.sqrt(max(.03,1-((.10-f)/.13)**2)) if f<=.10 else math.sqrt(max(.03,1-((f-.80)/.222)**2)); h*=tip; top=[.088,.092,.092,.092,.090,.088,.084,.078,.070,.063,.057,.052,.047,.041,.030][k]
                for m in range(NR): # Querschnitt: flache Sohle, runde Oberseite
                    an=2*math.pi*m/NR; cx,sy=math.cos(an),math.sin(an); x=np.sign(cx)*abs(cx)**(.55 if sy<0 else .75)*h; yy=.012+(top-.012)*max(0,sy)**.8 if sy>=0 else .012-.016*min(1,-sy*2.2); pv.append(o3+d*e+q*(c+x*(1-.22*max(0,sy)))+np.array([0,sole+yy,0]))
            tt=[]; 
            for k in range(NS-1):
                for m in range(NR): A=k*NR+m; B=k*NR+(m+1)%NR; tt+=[[A,B,A+NR],[B,B+NR,A+NR]]
            for k in (0,NS-1):
                for m in range(1,NR-1): tt.append([k*NR,k*NR+m,k*NR+m+1] if k else [k*NR,k*NR+m+1,k*NR+m])
            pv=np.array(pv); tt=np.array(tt); n=np.cross(pv[tt[:,1]]-pv[tt[:,0]],pv[tt[:,2]]-pv[tt[:,0]]); 
            if (n*(pv[tt].mean(1)-pv.mean(0))).sum()<0: tt=tt[:,::-1]
            shoes.append((pv,tt,I[w[I]>.9]))
    ub=np.concatenate(pts); tb=np.concatenate(tr)
    if shoes: kp=~((WF[ub][tb].min(1)>.80)&(R[ub][tb][:,:,1].max(1)<ank-.005)); tb=tb[kp]; uu,inv=np.unique(tb,return_inverse=True); ub=ub[uu]; tb=inv.reshape(-1,3)
    u=ub; t=tb; nb=len(u); nv=nb+sum(len(a) for a,_,_ in shoes); off=nb; tl=[t]
    for a,b,_ in shoes: tl.append(b+off); off+=len(a)
    t=np.concatenate(tl); SR=np.concatenate([a for a,_,_ in shoes]) if shoes else np.zeros((0,3)); assert nv<65535
    def rigid(A,B): ca,cb=A.mean(0),B.mean(0); U,_,Vt=np.linalg.svd((A-ca).T@(B-cb)); D3=np.diag([1,1,np.sign(np.linalg.det(Vt.T@U.T))]); Q=Vt.T@D3@U.T; return Q,cb-Q@ca
    r2=Rig(X); 
    def frame(name,f=0):
        q,rg=pose(R*1.0 if 0 else R,name,f); 
        full=q; F=[]; n=np.zeros((N,3))
        for k in ('body','helper-l-eye','helper-r-eye','helper-hair','helper-skirt'): a=vnorm(full,tris(GR[k])); I=np.unique(np.array(GR[k])); n[I]=a[I]
        p=full[u].copy(); nn=n[u]
        for a,b,I in shoes: Q,tv=rigid(R[I],full[I]); q2=(Q@a.T).T+tv; p=np.concatenate([p,q2]); nn=np.concatenate([nn,vnorm(q2,b)])
        p[:,1]-=((p[nb:,1].min() if shoes else full[:BODY,1].min()) if name!='sit' else rg.head('upperleg01.L')[1]-.52)
        if p[:,1].min()<0: p[:,1]-=p[:,1].min()
        return p,nn
    # Gelenke gehören zum unveränderten Körper
    J0=joints(X); _jj=man.joints; man.joints=lambda Z:J0; Rig.__init__.__globals__['joints']=lambda Z:J0
    names=['walk']*8+['stand','talk','phone','sit']; fr=[frame('walk',k/8) for k in range(8)]+[frame(x) for x in names[8:]]; Rig.__init__.__globals__['joints']=_jj; man.joints=_jj
    ti=np.argmin(np.abs(R[u]-r.h['foot.L']).sum(1)); stride=2*abs(float(fr[0][0][ti,2]-fr[4][0][ti,2])); UN=8000; head=dict(stride=stride,n=P['n'],nv=int(nv),ni=int(t.size),hip=float(hipy),neck=float(neck),ank=float(ank),rest=put(np.round(np.concatenate([R[u],SR])*UN).astype(np.int16)),meta=put(np.concatenate([np.stack([part[u],np.clip(np.round(tarm[u]*60)+60,0,255).astype(np.uint8),np.round(HAIR[u]*255).astype(np.uint8),np.zeros(nb,np.uint8)],1),np.tile(np.array([[7,60,0,0]],np.uint8),(nv-nb,1))])),eye=[float(v) for v in EYE],knee=float(r.h['lowerleg01.L'][1]),idx=put(t.astype(np.uint16)),f=[[put(np.round(p*UN).astype(np.int16)),put(np.round(np.concatenate([n,np.zeros((nv,1))],1)*127).astype(np.int8))] for p,n in fr]); OUT.append(head); print('Schritt',round(stride,3),P['n'],'Punkte',nv,'Dreiecke',t.size//3,'Höhe',round(float(fr[8][0][:,1].max()),3),'sitz',fr[11][0][:,1].min().round(3))
h=json.dumps(dict(unit=8000,poses=['walk']*8+['stand','talk','phone','sit'],M=OUT)).encode(); h+=b' '*((4-len(h)%4)%4); open('people.bin','wb').write(struct.pack('<I',len(h))+h+bytes(blob)); print('Datei',4+len(h)+len(blob))
