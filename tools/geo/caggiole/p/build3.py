from roofs import *
from mos import crop
import cv2,os,struct,collections
from scipy.spatial import cKDTree
OUT='/home/claude/velotrainer/beta/geo/caggiole/'; os.makedirs(OUT,exist_ok=True)
OX,OY=728100,4777000; r=pickle.load(open('roofs2.pkl','rb')); rng=np.random.default_rng(11)
what=set(sys.argv[1:]) or {'data','near'}
L=float(SR[-1])
def tileset(): # 128-m-Kacheln entlang der Strasse
    S=set(); 
    for p in C[SR<4793+60][::8]:
        for dx in (-88,0,88):
            for dy in (-88,0,88): S.add((int((p[0]+dx-OX)//128),int((p[1]+dy-OY)//128)))
    import json as J_; alt={tuple(q) for q in J_.load(open('/home/claude/velotrainer/beta/geo/montepulciano/data.json'))['tiles']}; return sorted(S-alt)
def png16(a,f): # 16-bit Höhe in R,G
    a=np.clip(np.round(a),0,65535).astype(np.uint16); im=np.zeros(a.shape+(3,),np.uint8); im[...,2]=a>>8; im[...,1]=a&255; cv2.imwrite(OUT+f,im,[cv2.IMWRITE_PNG_COMPRESSION,9])
def side(x): # Strassenmeter und Seite (+1 links) der strassennahen Wand
    c=np.array(nearest_points(x['p'],line)[1].coords[0]); i=int(np.hypot(*(C-c).T).argmin()); i=min(max(i,1),len(C)-2); t=C[i+1]-C[i-1]; q=np.array(x['p'].centroid.coords[0])-C[i]; return SR[i],(1 if t[0]*q[1]-t[1]*q[0]>0 else -1),line.distance(x['p'])
from shapely.ops import nearest_points
# Stil: 0 Putz ländlich, 1 Putz Stadt, 2 Backstein, 3 Travertin-Palast, 4 Bruchstein, 5 neuer Block, 6 Schuppen/Halle, 7 Dom roh, 8 Kirche Renaissance, 9 Tor
PLA=['#ead9b8','#e6d2a8','#efe4cb','#e2caa2','#f0e8d8','#e3bfa4','#ead2b6','#dcc7a4','#f0e2bf','#dfb294']; TOWN=['#cfbe9b','#d8c8a7','#c8b592','#bfad90','#dccfb3','#c9ac8c','#d2bd98','#baa88b','#cfad90','#dac7a0']; BR=['#a08a76','#94806c','#aa917b','#9c8772']; TR=['#cfc3a8','#d6ccb4','#c6b899','#cbbd9d']
hexc=lambda h:[int(h[i:i+2],16) for i in (1,3,5)]
OVR=[];LOC=[]
if 'data' in what:
    Bj=[]; cnt=collections.Counter()
    for x in r:
        k=x['k']; s_,sd,di=side(x); V=x['V']; nb=x['nb']; A=x['p'].area; vb=V[:nb]
        g=ground(vb); gr=float(np.percentile(g,60))
        if 0: i=int(np.abs(SR-s_).argmin()); gr=float(HR[i]) if di<9 else float(max(np.percentile(g,40),min(HR[i],g.max())))
        elif di<9: i=int(np.abs(SR-s_).argmin()); gr=float(.6*HR[i]+.4*gr)
        elif k=='stadt': gr=float(np.percentile(g,75))
        st={'halle':6,'stall':4,'schuppen':6,'villa':0,'agostino':8,'duomo':7,'spital':5,'dach':6}.get(k)
        if st is None:
            if k in('vorstadt','hof'): st=6 if A<45 else 5 if (A>420 or x['H']>10.5) else 0
            else: st=int(rng.choice([1,1,1,2,2,4,3])) if A>70 else int(rng.choice([1,2,4]))
        col=hexc({0:PLA,1:TOWN,2:BR,3:TR,4:['#b7a078','#a89472','#bba684'],5:['#e0cfae','#d8c7a2','#e6dcc6','#d2a888'],6:['#c9b79a','#b9a68a','#cdbda4'],7:['#7d6350'],8:['#d8ccb0'],9:['#c2b393']}[st][int(rng.integers(0,100))%len({0:PLA,1:TOWN,2:BR,3:TR,4:[1,2,3],5:[1,2,3,4],6:[1,2,3],7:[1],8:[1],9:[1]}[st])])
        H=x['H']
        if k=='hof' and A>150 and rng.random()<.45: st=4; col=hexc(['#b7a078','#a89472','#bba684'][int(rng.integers(0,3))])
        if k=='spital': col=hexc('#d9c6a4')
        if k=='dach': col=hexc('#eceff0')
        if k=='stadt':
            for a,b,q,s2,c2 in OVR:
                if a<=s_<b and q==sd and di<7 and A>40: st=s2; col=hexc(c2); H=max(H,12.5 if s2!=3 else 13.8)
        for lx,ly,s2,c2,h2 in LOC:
            if x['p'].distance(Point(726000+lx,4774000+ly))<.3: st=s2; col=hexc(c2); H=h2
        cnt[(k,st)]+=1
        q=np.round((V-[OX,OY])*10).astype(int); z=np.round(x['z']*20).astype(int)
        Bj.append([st,col,round(H,1),round(gr,2),nb,q.ravel().tolist(),z.tolist(),[m[1]|(m[0]<<1) for m in x['meta']],x['T'].ravel().tolist(),int(rng.integers(0,255)),1 if di<30 else 0])
    print(cnt)
    # Strasse: Mitte je 2 m, Breite, Höhe
    i2=np.arange(0,len(C)-1,2); oldB=pickle.load(open('/tmp/geo2/bld4.pkl','rb')); cc=C[i2]; 
    U=unary_union([x['p'] for x in r]+[q[0].buffer(0) for q in oldB]); t=np.gradient(C,axis=0); t/=np.hypot(*t.T)[:,None]; wl=[];wr=[]
    for i in i2:
        n=np.array([-t[i,1],t[i,0]]); w=[]
        for sg in (1,-1):
            h=LineString([C[i],C[i]+sg*n*12]).intersection(U); w.append(12. if h.is_empty else Point(C[i]).distance(h))
        wl.append(w[0]);wr.append(w[1])
    road=dict(x=np.round((cc[:,0]-OX)*100).astype(int).tolist(),y=np.round((cc[:,1]-OY)*100).astype(int).tolist(),h=np.round(HR[i2]*100).astype(int).tolist(),wl=np.round(np.array(wl)*10).astype(int).tolist(),wr=np.round(np.array(wr)*10).astype(int).tolist())
    # Vegetation
    Z=np.load('veg.npz'); V,Tn=Z['V'],Z['T']; from scipy.spatial import cKDTree
    kt=cKDTree(V[:,:2]); nn=kt.query_ball_point(V[:,:2],9); ok=np.zeros(len(V),bool)
    for i,l in enumerate(nn): d=np.abs(((V[l,2]-V[i,2]+np.pi/2)%np.pi)-np.pi/2); ok[i]=(d<.2).sum()>=11 and (d<.2).mean()>.7
    print('Reben',len(V),'->',ok.sum()); V=V[ok]
    dU=shapely.distance(shapely.points(Tn[:,:2]),U); Tn=Tn[dU>np.minimum(Tn[:,2]*.35,1)]
    ch=Tn[:,4]-(Tn[:,3]+Tn[:,5])/2; lum=Tn[:,3:].mean(1); kt2=cKDTree(Tn[:,:2]); dn=kt2.query(Tn[:,:2],2)[0][:,1]
    s_t=SR[rt.nearest(shapely.points(Tn[:,:2]))]; dr=shapely.distance(shapely.points(Tn[:,:2]),line); kind=np.where((Tn[:,2]<2.3)&(dn>2.6)&(ch<17),1,np.where(Tn[:,2]<1.5,2,0))   # 0 Laub, 1 Olive, 2 Busch, 3 Zypresse, 4 Allee
    kv=cKDTree(V[:,:2]); nv=np.array([len(q) for q in kv.query_ball_point(Tn[:,:2],5)]); near=dr<7.5; keep=~((nv>=5)&(Tn[:,2]<2.4)); Tn,kind,dr,dn,ch,lum,s_t=Tn[keep],kind[keep],dr[keep],dn[keep],ch[keep],lum[keep],s_t[keep]; print('Bäume in Reben weg',(~keep).sum())
    T_=[(a[0],a[1],a[2],int(k),*np.clip(a[3:],0,255)) for a,k in zip(Tn,kind)]
    print('Bäume',collections.Counter(int(t_[3]) for t_ in T_))
    buf=struct.pack('<II',len(T_),len(V))
    T_=np.array(T_,float); buf+=np.round((T_[:,0]-OX)*8).astype('<i2').tobytes()+np.round((T_[:,1]-OY)*8).astype('<i2').tobytes(); buf+=np.stack([np.round(T_[:,2]*20),T_[:,3],*T_[:,4:].T],1).clip(0,255).astype(np.uint8).tobytes()
    if len(buf)%2: buf+=b'\0'
    buf+=np.round((V[:,0]-OX)*8).astype('<i2').tobytes()+np.round((V[:,1]-OY)*8).astype('<i2').tobytes()+np.stack([np.round((V[:,2]%np.pi)/np.pi*255),np.clip(V[:,3]*4+60,0,255)],1).astype(np.uint8).tobytes(); open(OUT+'veg.bin','wb').write(buf)
    TS=tileset(); print('Kacheln',len(TS))
    bo=json.load(open('/home/claude/velotrainer/beta/geo/montepulciano/data.json'))['bld']; off=[i for i,b in enumerate(bo) for c in pickle.load(open('off.pkl','rb')) if Polygon(np.array(b[5]).reshape(-1,2)[:b[4]]/10+[OX,OY]).buffer(0).contains(Point(c))]; print('ersetzt',off)
    oldB=[q for q in oldB if not any(q[0].buffer(.1).contains(Point(c)) for c in pickle.load(open('off.pkl','rb')))]
    json.dump(dict(off=off,start=int(SR[0]),length=round(L,1),tiles=[list(t_) for t_ in TS],road=road,bld=Bj),open(OUT+'data.json','w'),separators=(',',':'))
def grade(a,g=.88,sat=1.10,mul=1.04):
    a=a.astype(np.float32); bl=np.clip((a[...,0]-a[...,2]-25)/40,0,1)[...,None]; a=a*(1-.6*bl)+a.mean(2,keepdims=True)*.6*bl; f=(a/255)**g*mul; l=f.mean(2,keepdims=True); f=l+(f-l)*sat; f[...,0]*=.95; f[...,2]*=1.02; return np.clip(f*255,0,255).astype(np.uint8)
def nblur(f,w,sig):
    G=lambda q: cv2.GaussianBlur(q,(0,0),sig); d=G(w); return G(f*w[...,None])/np.maximum(d,1e-3)[...,None],d
def deshadow(a,bm,px,full=True):
    """Schlagschatten und aufgemalte Kronen aus dem Luftbild nehmen: dort steht in 3D ein echter Baum mit eigenem Schatten"""
    f=a.astype(np.float32); lum=f.mean(2); B_,G_,R_=f[...,0],f[...,1],f[...,2]; ls=cv2.GaussianBlur(lum,(0,0),.4/px)
    bl=np.clip((B_-R_+16)/14,0,1)*np.clip((B_-G_+20)/12,0,1); ks=np.clip((92-ls)/34,0,1)*cv2.GaussianBlur(bl,(0,0),.5/px); ks=np.maximum(ks,np.clip((58-ls)/22,0,1)); ks=np.clip(ks*1.5,0,1)
    gr=np.clip((G_-B_-5)/9,0,1)*np.clip((G_-R_+7)/6,0,1)*np.clip((100-ls)/16,0,1) if full else np.zeros_like(lum); gr=np.clip(cv2.GaussianBlur(gr,(0,0),.5/px)*1.3,0,1)
    out=f.copy()
    for m in (bm==0,bm>0):
        m=m.astype(np.float32); k=np.maximum(ks,gr*(bm==0)); good=((k<.12)&(m>0)).astype(np.float32); acc=None;wt=None
        for sig in (2.2,6,16):
            b,d=nblur(f,good,sig/px); c=np.clip(d/.10,0,1)
            if acc is None: acc=b*c[...,None]; wt=c
            else: acc+=b*((1-wt)*c)[...,None]; wt=wt+(1-wt)*c
        fb=np.array([62,88,82],np.float32) if m is not None else 0; base=acc+fb*(1-wt)[...,None]
        lb,_=nblur(f,(k>.3).astype(np.float32)*m+1e-4,1.2/px); det=np.clip(lum/np.maximum(lb.mean(2),12),.72,1.35)[...,None]
        k=(np.clip(k*1.6,0,1)*m)[...,None]; out=out*(1-k)+base*(det*.45+.55)*k
    return np.clip(out,0,255).astype(np.uint8)
def bmask(x0,y0,x1,y1,px,tr,polys):
    m=np.zeros((int(round((y1-y0)/px)),int(round((x1-x0)/px))),np.uint8)
    for i in tr.query(box(x0,y0,x1,y1)): cv2.fillPoly(m,[np.round([((X-x0)/px,(y1-Y)/px) for X,Y in polys[i].buffer(.2).exterior.coords]).astype(np.int32)],1)
    return m
polys=[x['p'] for x in r]+[q[0].buffer(0) for q in pickle.load(open('/tmp/geo2/bld4.pkl','rb'))]; ptr=STRtree(polys)
if 'near' in what:
    tot=0; only=[tuple(map(int,q.split(':'))) for q in sys.argv if ':' in q]
    for i,j in tileset():
        if only and (i,j) not in only: continue
        M=20; x0,y0=OX+i*128,OY+j*128; a=crop(x0-M,y0-M,x0+128+M,y0+128+M,.25); a=deshadow(a,bmask(x0-M,y0-M,x0+128+M,y0+128+M,.25,ptr,polys),.25); a=grade(a)[M*4:-M*4,M*4:-M*4]
        cv2.imwrite(OUT+f'n_{i}_{j}.jpg',a,[1,64]); tot+=os.path.getsize(OUT+f'n_{i}_{j}.jpg')
    print('nah',round(tot/1e6,1),'MB')
print({f:round(os.path.getsize(OUT+f)/1e3) for f in os.listdir(OUT) if not f.startswith('n_')})
