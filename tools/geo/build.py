from roofs import *
from mos import crop
import cv2,os,struct,collections
from scipy.spatial import cKDTree
OUT='/home/claude/velotrainer/beta/geo/montepulciano/'; os.makedirs(OUT,exist_ok=True)
OX,OY=728100,4777000; r=pickle.load(open('roofs2.pkl','rb')); rng=np.random.default_rng(11)
what=set(sys.argv[1:]) or {'data','near','mid','far'}
L=float(SR[-1])
def tileset(): # 128-m-Kacheln entlang der Strasse
    S=set(); 
    for p in C[::8]:
        for dx in (-88,0,88):
            for dy in (-88,0,88): S.add((int((p[0]+dx-OX)//128),int((p[1]+dy-OY)//128)))
    return sorted(S)
def png16(a,f): # 16-bit Höhe in R,G
    a=np.clip(np.round(a),0,65535).astype(np.uint16); im=np.zeros(a.shape+(3,),np.uint8); im[...,2]=a>>8; im[...,1]=a&255; cv2.imwrite(OUT+f,im,[cv2.IMWRITE_PNG_COMPRESSION,9])
from spots import SPOT; from scipy.interpolate import RBFInterpolator
q=np.vstack([SPOT[(SPOT[:,0]>726090)&(SPOT[:,0]<726800)&(SPOT[:,1]>4774540)&(SPOT[:,1]<4775560)],np.c_[C[6250::18],HR[6250::18]]]); q=q[~((q[:,2]>530)&(q[:,1]>4775345)&(q[:,1]<4775412)&(q[:,0]>726655))]
ee=dem.x0+5+10*np.arange(Zc.shape[1]); nn_=dem.y1-5-10*np.arange(Zc.shape[0]); EE,NN=np.meshgrid(ee,nn_); m_=(EE>726100)&(EE<726790)&(NN>4774550)&(NN<4775540); pt=np.c_[EE[m_],NN[m_]]; h_=RBFInterpolator(q[:,:2],q[:,2],kernel='linear',smoothing=2,neighbors=40)(pt); dd=cKDTree(q[:,:2]).query(pt)[0]; hull=shapely.convex_hull(shapely.multipoints(q[:,:2])).buffer(-8); ins=shapely.contains_xy(hull,pt[:,0],pt[:,1]); k_=np.clip((62-dd)/22,0,1)*ins; Zc[m_]=Zc[m_]*(1-k_)+h_*k_
pz=Polygon([(726310,4774846),(726348,4774834),(726364,4774842),(726372,4774870),(726352,4774882),(726352,4774893),(726330,4774900),(726318,4774896)]).buffer(6); A_=np.array([[726335.2,4774856.1,1],[726365.9,4774870.4,1],[726330,4774895.7,1]])-[726335,4774870,0]; co=np.linalg.solve(A_,[602.6,601.2,601.7]); g_=shapely.contains_xy(pz,EE,NN); Zc[g_]=(co[0]*(EE-726335)+co[1]*(NN-4774870)+co[2])[g_]
def side(x): # Strassenmeter und Seite (+1 links) der strassennahen Wand
    c=np.array(nearest_points(x['p'],line)[1].coords[0]); i=int(np.hypot(*(C-c).T).argmin()); i=min(max(i,1),len(C)-2); t=C[i+1]-C[i-1]; q=np.array(x['p'].centroid.coords[0])-C[i]; return SR[i],(1 if t[0]*q[1]-t[1]*q[0]>0 else -1),line.distance(x['p'])
from shapely.ops import nearest_points
# Stil: 0 Putz ländlich, 1 Putz Stadt, 2 Backstein, 3 Travertin-Palast, 4 Bruchstein, 5 neuer Block, 6 Schuppen/Halle, 7 Dom roh, 8 Kirche Renaissance, 9 Tor
PLA=['#ead9b8','#e6d2a8','#efe4cb','#e2caa2','#f0e8d8','#e3bfa4','#ead2b6','#dcc7a4','#f0e2bf','#dfb294']; TOWN=['#cfbe9b','#d8c8a7','#c8b592','#bfad90','#dccfb3','#c9ac8c','#d2bd98','#baa88b','#cfad90','#dac7a0']; BR=['#a08a76','#94806c','#aa917b','#9c8772']; TR=['#cfc3a8','#d6ccb4','#c6b899','#cbbd9d']
hexc=lambda h:[int(h[i:i+2],16) for i in (1,3,5)]
OVR=[ # von, bis, Seite, Stil, Farbe (aus Strassenansichten abgeschaut)
(6378,6398,1,2,'#9a8470'),(6398,6432,1,2,'#9f8874'),(6378,6412,-1,2,'#a8937c'),(6385,6424,-1,1,'#dcc696'),(6424,6440,-1,1,'#c9bcc4'),
(6440,6462,1,2,'#ab8f74'),(6462,6480,1,3,'#cbb994'),(6480,6492,1,1,'#d9b092'),(6492,6512,1,3,'#cfc3a8'),(6438,6470,-1,3,'#ddd3bd'),(6470,6500,-1,1,'#cdbb98'),(6500,6520,-1,3,'#d2c6aa'),
(6548,6575,1,4,'#c2b08c'),(6545,6566,-1,2,'#a39080'),(6566,6580,-1,1,'#cbb595'),(6735,6775,1,3,'#a9a695'),(6735,6770,-1,3,'#c9bda2'),(6770,6800,-1,1,'#d8ccb4'),(6775,6800,1,1,'#d5bf9d')]
from scipy.spatial import cKDTree
LOC=[(568,1178,3,'#c4b08c',14.6),(567,1163,1,'#ddb27e',7.2),(575,1198,1,'#d8c6a0',12.6),(545,1168,4,'#bfae8d',13.6),(303,876,3,'#cfc4aa',17.5),(312,878,3,'#cfc4aa',17.5),(305,862,3,'#cfc4aa',17.5),(309,863,3,'#cfc4aa',17.5),(314,876,3,'#cfc4aa',17.5),(315,890,1,'#e2d2ae',10.6),(316,898,1,'#dccaa6',10.2),(300,855,2,'#a58d76',12.5),(374,850,3,'#cbbb9b',14.2),(365,883,3,'#d6cbb2',15.2),(354,882,3,'#d6cbb2',15.2),(342,907,3,'#c8ba9c',13.2)]
if 'data' in what:
    Bj=[]; cnt=collections.Counter()
    for x in r:
        k=x['k']; s_,sd,di=side(x); V=x['V']; nb=x['nb']; A=x['p'].area; vb=V[:nb]
        g=ground(vb); gr=float(np.percentile(g,60))
        if di<14 and s_>6200: i=int(np.abs(SR-s_).argmin()); gr=float(HR[i]) if di<9 else float(max(np.percentile(g,40),min(HR[i],g.max())))
        elif di<9: i=int(np.abs(SR-s_).argmin()); gr=float(.6*HR[i]+.4*gr)
        elif k=='stadt': gr=float(np.percentile(g,75))
        st={'halle':6,'stall':4,'schuppen':6,'hof':0,'villa':0,'agostino':8,'duomo':7,'gesu':2,'gesu2':2,'bernardo':2,'porta':9}.get(k)
        if st is None:
            if k=='vorstadt': st=6 if A<45 else 5 if (A>420 or x['H']>10.5) else 0
            else: st=int(rng.choice([1,1,1,2,2,4,3])) if A>70 else int(rng.choice([1,2,4]))
        col=hexc({0:PLA,1:TOWN,2:BR,3:TR,4:['#b7a078','#a89472','#bba684'],5:['#e0cfae','#d8c7a2','#e6dcc6','#d2a888'],6:['#c9b79a','#b9a68a','#cdbda4'],7:['#7d6350'],8:['#d8ccb0'],9:['#c2b393']}[st][int(rng.integers(0,100))%len({0:PLA,1:TOWN,2:BR,3:TR,4:[1,2,3],5:[1,2,3,4],6:[1,2,3],7:[1],8:[1],9:[1]}[st])])
        H=x['H']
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
    i2=np.arange(0,len(C)-1,2); cc=C[i2]; 
    U=unary_union([x['p'] for x in r]); t=np.gradient(C,axis=0); t/=np.hypot(*t.T)[:,None]; wl=[];wr=[]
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
    kind[(s_t>5050)&(s_t<6370)&(dr<9)]=4; Tn[kind==4,2]=np.maximum(Tn[kind==4,2],3.0)
    T_=[(a[0],a[1],a[2],int(k),*np.clip(a[3:],0,255)) for a,k in zip(Tn,kind)]
    s2=lambda x,y:(729220+(x-33)*.25,4779160-(y-90)*.25)
    for a,b in (((1575,445),(1795,345)),((350,495),(530,415))):
        a,b=np.array(s2(*a)),np.array(s2(*b)); n=int(np.hypot(*(b-a))/2.6)
        for i in range(n+1): p=a+(b-a)*i/n; T_.append((p[0],p[1],1.05,3,58,78,48))
    print('Bäume',collections.Counter(int(t_[3]) for t_ in T_))
    buf=struct.pack('<II',len(T_),len(V))
    T_=np.array(T_,float); buf+=np.round((T_[:,0]-OX)*8).astype('<i2').tobytes()+np.round((T_[:,1]-OY)*8).astype('<i2').tobytes(); buf+=np.stack([np.round(T_[:,2]*20),T_[:,3],*T_[:,4:].T],1).clip(0,255).astype(np.uint8).tobytes()
    if len(buf)%2: buf+=b'\0'
    buf+=np.round((V[:,0]-OX)*8).astype('<i2').tobytes()+np.round((V[:,1]-OY)*8).astype('<i2').tobytes()+np.stack([np.round((V[:,2]%np.pi)/np.pi*255),np.clip(V[:,3]*4+60,0,255)],1).astype(np.uint8).tobytes(); open(OUT+'veg.bin','wb').write(buf)
    # Ecken ohne Vermessung aus dem groben Höhenbild füllen, weicher Übergang
    w1=cv2.imread('wide1.jpg').astype(np.float32)[...,1]; g1=200+cv2.GaussianBlur(w1,(0,0),1.6)/255*1020; ny,nx=Zc.shape; ee=dem.x0+5+10*np.arange(nx); nn_=dem.y1-5-10*np.arange(ny); EE,NN=np.meshgrid(ee,nn_); far=nd.map_coordinates(g1,[(4789600-NN)/30-.5,(EE-705000)/30-.5],order=1,mode='nearest')
    nan=np.isnan(dem.Z); dd=nd.distance_transform_edt(~nan); k_=np.clip(dd/25,0,1); df=np.where(nan,0,Zc-far); dg=nd.gaussian_filter(np.where(nan,0,df),12)/np.maximum(nd.gaussian_filter((~nan).astype(float),12),.02); Zc2=np.where(nan,far+np.clip(dg,-40,40),Zc); print('gefüllt',nan.mean().round(2),'Abweichung Rand',np.nanmedian(np.abs(df[~nan])).round(1)); png16((Zc2-200)*100,'dem.png')
    TS=tileset(); print('Kacheln',len(TS))
    json.dump(dict(v=1,origin=[OX,OY],length=round(L,1),dem=dict(x0=dem.x0-OX,y1=dem.y1-OY,px=10,w=Zc.shape[1],h=Zc.shape[0],base=200,step=.01),mid=dict(x0=725500-OX,y0=4774036-OY,size=5734.4,n=2),far=dict(x0=705000-OX,y1=4789600-OY,px=250,w=180,h=192),tiles=[list(t_) for t_ in TS],town=6377,bridge=[5948,6047],walls=[dict(p=[[round(726000+a-OX,1),round(4774000+c-OY,1)] for a,c in ((684,1409.8),(658.5,1361.5),(669.5,1345))],top=535.6,st=12)],road=road,bld=Bj),open(OUT+'data.json','w'),separators=(',',':'))
def grade(a,g=.88,sat=1.10,mul=1.04):
    f=(a.astype(np.float32)/255)**g*mul; l=f.mean(2,keepdims=True); f=l+(f-l)*sat; f[...,0]*=.95; f[...,2]*=1.02; return np.clip(f*255,0,255).astype(np.uint8)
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
polys=[x['p'] for x in r]; ptr=STRtree(polys)
if 'near' in what:
    tot=0; only=[tuple(map(int,q.split(':'))) for q in sys.argv if ':' in q]
    for i,j in tileset():
        if only and (i,j) not in only: continue
        M=20; x0,y0=OX+i*128,OY+j*128; a=crop(x0-M,y0-M,x0+128+M,y0+128+M,.25); a=deshadow(a,bmask(x0-M,y0-M,x0+128+M,y0+128+M,.25,ptr,polys),.25); a=grade(a)[M*4:-M*4,M*4:-M*4]
        cv2.imwrite(OUT+f'n_{i}_{j}.jpg',a,[1,64]); tot+=os.path.getsize(OUT+f'n_{i}_{j}.jpg')
    print('nah',round(tot/1e6,1),'MB')
if 'mid' in what:
    a=crop(725500,4774036,725500+5734.4,4774036+5734.4,1.4); miss=(np.abs(a.astype(int)-200).max(2)<=1); miss=cv2.morphologyEx(miss.astype(np.uint8),cv2.MORPH_OPEN,np.ones((9,9),np.uint8))
    miss=cv2.dilate(miss,np.ones((21,21),np.uint8)); src=a[:,::-1]; b=a.copy(); ys,xs=np.nonzero(miss); 
    for dy in (0,-1300,-1900): # fehlende Randgebiete (weit weg): Muster aus der Nachbarschaft
        yy=np.clip(ys+dy,0,4095); good=miss[yy,4095-xs]==0; b[ys[good],xs[good]]=src[yy[good],xs[good]]; miss[ys[good],xs[good]]=0; ys,xs=np.nonzero(miss)
        if not len(ys): break
    print('fehlt noch',len(ys))
    for dx,dy in ((-1500,-1500),(-2000,-900),(-900,-2000),(-2500,-1700),(-1800,-2600),(-3000,-1200)):
        ys,xs=np.nonzero(miss); yy,xx=np.clip(ys+dy,0,4095),np.clip(xs+dx,0,4095); good=miss[yy,xx]==0; b[ys[good],xs[good]]=b[yy[good],xx[good]]; miss[ys[good],xs[good]]=0
    ys,xs=np.nonzero(miss); pat=b[900:2100,300:1700]; b[ys,xs]=pat[ys%1200,xs%1400]; b=deshadow(b,bmask(725500,4774036,725500+5734.4,4774036+5734.4,1.4,ptr,polys),1.4,False); w=grade(b); tot=0
    for i in range(2):
        for j in range(2): f=OUT+f'm_{i}_{j}.jpg'; cv2.imwrite(f,w[j*2048:(j+1)*2048,i*2048:(i+1)*2048],[1,60]); tot+=os.path.getsize(f)
    print('mittel',round(tot/1e6,1),'MB')
if 'far' in what:
    w1=cv2.imread('wide1.jpg'); w2=cv2.imread('wide2.jpg'); print(w1.shape,w2.shape); A=[]
    for w,lo,hi in ((w1,200,1220),(w2,200,1730)): g=cv2.GaussianBlur(w.astype(np.float32),(0,0),2)[...,1]; A.append(lo+cv2.resize(g,(180,96),interpolation=cv2.INTER_AREA)/255*(hi-lo))
    Z=np.vstack(A); Z=nd.gaussian_filter(Z,.7); print(Z.min(),Z.max()); png16(Z*10,'far.png')
print({f:round(os.path.getsize(OUT+f)/1e3) for f in os.listdir(OUT) if not f.startswith('n_')})
