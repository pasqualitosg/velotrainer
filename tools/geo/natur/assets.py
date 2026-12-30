import cv2,numpy as np,json,glob,shutil,os
from PIL import Image
OUT='/home/claude/velotrainer/beta/geo/natur/'; GEO='/home/claude/velotrainer/beta/geo/montepulciano/'
rd=lambda n,k:cv2.imread(f'tex/{n}_{k}.jpg')
def fit(a,s=1024): return cv2.resize(a,(s,s),interpolation=cv2.INTER_AREA) if a.shape[0]!=s or a.shape[1]!=s else a
lin=lambda a:(a.astype(np.float32)/255)**2.2
def flat(v,sig,k): # grosse Flecken abschwächen, damit sich die Kachel nicht verrät
    b=np.stack([cv2.GaussianBlur(np.tile(v[...,c],(3,3)),(0,0),sig)[1024:2048,1024:2048] for c in range(3)],-1); m=v.mean((0,1)); return v*(1-k+k*m/np.maximum(b,1e-3))
def seam(a,w=160): # Kachel nahtlos machen
    for ax in(0,1):
        r=np.roll(a,512,ax); t=np.abs(np.arange(1024)-512); m=np.clip((t-(512-w))/w,0,1); m=m*m*(3-2*m); m=m.reshape((-1,1,1) if ax==0 else (1,-1,1)); a=a*(1-m)+r*m
    return a
L=[('rustic_stone_wall',0,60,.6,1),('medieval_blocks_02',0,60,.5,1),('medieval_red_brick',0,60,.5,1),('painted_plaster_wall',0,120,.3,1.7),('clay_roof_tiles_02',0,90,.5,.9),('ASPHALT',0,50,.0,1.0),('plastered_stone_wall',0,60,.6,1.25),('grass_path_2',0,60,.6,1),('sparse_grass',0,60,.6,1.1),('weathered_brown_planks',1,60,.3,1),('BARK',0,60,.4,1),('withered_grass',0,60,.6,1.1)]
A=[];N=[]
for n,ro,sig,k,con in L:
    if n=='BARK': a=cv2.imread('ez/package/src/lib/assets/bark/oak_color_1k.jpg'); nn=cv2.imread('ez/package/src/lib/assets/bark/oak_normal_1k.jpg')
    elif n=='ASPHALT': # rissfreier Streifen, aus zufälligen Stücken neu zusammengesetzt
        a0,n0=rd('asphalt_02','diff')[:,160:600],rd('asphalt_02','nor_gl')[:,160:600]; r=np.random.default_rng(3); a=np.zeros((1024,1024,3),np.float32); nn=a.copy(); P=300; w=np.minimum(np.minimum(np.arange(P),np.arange(P)[::-1])/70.,1); w=(w*w*(3-2*w)); M=(w[:,None]*w[None])[...,None]
        g0=cv2.GaussianBlur(a0.astype(np.float32),(0,0),30); a0=a0*(g0.mean((0,1))/g0)
        for kk in range(130):
            y,x=(r.integers(0,1024,2) if kk>=36 else np.array([(kk//6)*171,(kk%6)*171])); v,u=r.integers(0,1024-P),r.integers(0,440-P); m=M if kk>=36 else np.ones_like(M); iy=(y+np.arange(P))%1024; ix=(x+np.arange(P))%1024; q=np.ix_(iy,ix); a[q]=a[q]*(1-m)+a0[v:v+P,u:u+P]*m; nn[q]=nn[q]*(1-m)+n0[v:v+P,u:u+P].astype(np.float32)*m
        a=np.clip(a,0,255).astype(np.uint8); nn=np.clip(nn,0,255).astype(np.uint8)
    else: a,nn=rd(n,'diff'),rd(n,'nor_gl')
    if n=='painted_plaster_wall': nn=cv2.addWeighted(fit(nn).astype(np.float32),.6,fit(rd('plastered_stone_wall','nor_gl')).astype(np.float32),.4,0).astype(np.uint8)
    a,nn=fit(a),fit(nn)
    if ro: a=cv2.rotate(a,cv2.ROTATE_90_CLOCKWISE); nn=cv2.rotate(nn,cv2.ROTATE_90_CLOCKWISE); x=nn[...,2].copy(); nn[...,2]=nn[...,1]; nn[...,1]=255-x
    v=flat(lin(a),sig,k); 
    pass
    v=v/v.mean((0,1)); v=np.clip(1+(v-1)*con,0,None); s=np.sqrt(np.clip(v/3.,0,1)); A.append((s*255).round().astype(np.uint8)); N.append(nn); print(n,'mittlere Farbe',lin(a).mean((0,1))[::-1].round(3),'Streuung',v.std().round(2))
Image.fromarray(np.vstack(A)[...,::-1]).save(OUT+'stoff.webp',quality=80,method=6); M=np.vstack(N)[...,::-1].copy(); M[...,2]=128; Image.fromarray(M).save(OUT+'stoff_n.webp',quality=82,method=6)
# Himmel: Sonne auf Azimut 104° drehen, nichtlinear packen
h=cv2.imread('sky4k.hdr',-1)[...,::-1]; H,W=h.shape[:2]; i=np.unravel_index(cv2.GaussianBlur(h.sum(2),(0,0),8).argmax(),(H,W)); el=90-i[0]/H*180; print('Sonne bei',i[1]/W,el)
# Bildmitte = Norden (−z), rechts = Osten: u=.5+az/360
h=np.roll(h,int(round((.5+104/360-i[1]/W)*W)),1); lum=h.mean(2,keepdims=True); hc=h*np.minimum(1,14/np.maximum(lum,1e-4)); exp_=1.55; hc=hc*exp_
top=hc[:int(H*.535)].copy()
# Dunst am Horizont: unterhalb verschmieren
y0=int(H*.497); base=cv2.GaussianBlur(np.tile(top[y0-26:y0-6].mean(0,keepdims=True),(1,3,1)),(0,0),60)[:,W:2*W]
for y in range(y0-40,top.shape[0]): k=np.clip((y-(y0-40))/36,0,1); top[y]=top[y]*(1-k)+base[0]*k
s=(top/(1+top))**(1/2.2); Image.fromarray((np.clip(s,0,1)*255).round().astype(np.uint8)).save(OUT+'himmel.webp',quality=86,method=6); Image.fromarray((np.clip(s,0,1)*255).astype(np.uint8)).resize((2048,int(top.shape[0]/2))).save('himmel.jpg')
# Umgebungslicht: Kugelfunktionen, untere Hälfte = besonnter Boden
hs=cv2.resize(hc,(256,128),interpolation=cv2.INTER_AREA); lum=hs.mean(2,keepdims=True); hs=hs*np.minimum(1,2.6/np.maximum(lum,1e-4)); hs[64:]=np.array([.30,.245,.165])*.95
th=(np.arange(128)+.5)/128*np.pi; ph=((np.arange(256)+.5)/256-.5)*2*np.pi; T,P=np.meshgrid(th,ph,indexing='ij'); d=np.stack([np.sin(T)*np.sin(P),np.cos(T),-np.sin(T)*np.cos(P)],-1); w=np.sin(T)*(np.pi/128)*(2*np.pi/256); x,y,z=d[...,0],d[...,1],d[...,2]
Y=[.282095*np.ones_like(x),.488603*y,.488603*z,.488603*x,1.092548*x*y,1.092548*y*z,.315392*(3*z*z-1),1.092548*x*z,.546274*(x*x-y*y)]
sh=[[float((hs[...,c]*b*w).sum()) for c in range(3)] for b in Y]; print('SH',np.round(sh,3).tolist())
E=lambda n:np.array([sum(sh[k][c]*f for k,f in enumerate([.886227,2*.511664*n[1],2*.511664*n[2],2*.511664*n[0],2*.429043*n[0]*n[1],2*.429043*n[1]*n[2],.743125*n[2]**2-.247708,2*.429043*n[0]*n[2],.429043*(n[0]**2-n[1]**2)])) for c in range(3)])
print('Licht oben',E((0,1,0)).round(2),'Nord',E((0,0,-1)).round(2),'Ost',E((1,0,0)).round(2),'unten',E((0,-1,0)).round(2)); json.dump(sh,open('sh.json','w'))
# Fernsicht
S=sorted(glob.glob('/tmp/claude-tool-results/53ceabda-5fa8-5f90-ad29-f3764dd4e0f3/*1798656855*.jpg')); f=lambda k:cv2.imread(next(x for x in S if k in x))[:800,:1500]
mid,sue,nor,w1,w2=[f(k) for k in('9zcd5n','86990r','exsb8r','n8zo5c','gnzgm6')]
def wm(a): a=a.copy(); m=np.zeros(a.shape[:2],np.uint8); m[250:790,10:25]=1; g=cv2.cvtColor(a,cv2.COLOR_BGR2GRAY); a[:,8:27]=a[:,30:49]; return a
def grade(a,g=.88,sat=1.10,mul=1.04):
    q=(a.astype(np.float32)/255)**g*mul; l=q.mean(2,keepdims=True); q=l+(q-l)*sat; q[...,0]*=.95; q[...,2]*=1.02; return np.clip(q*255,0,255).astype(np.uint8)
a=np.vstack([wm(nor),wm(mid),wm(sue)]); cv2.imwrite(GEO+'weit10.jpg',grade(a),[1,68])
b=np.vstack([wm(w1),wm(w2)]); miss=cv2.dilate((np.abs(b.astype(int)-160).max(2)<4).astype(np.uint8),np.ones((3,3),np.uint8)); miss=cv2.morphologyEx(miss,cv2.MORPH_OPEN,np.ones((15,15),np.uint8)); miss=cv2.dilate(miss,np.ones((9,9),np.uint8)); ys,xs=np.nonzero(miss); 
for y in np.unique(ys):
    r=np.nonzero(miss[y])[0]; e=r[0]; L_=min(e,600); idx=np.abs(((r-e)+L_)%(2*L_)-L_); b[y,r]=b[y,np.clip(e-1-idx,0,1499)]
cv2.imwrite(GEO+'weit30.jpg',grade(b),[1,68]); print('grau',miss.mean()); print({k:os.path.getsize(p+k)//1000 for p in(OUT,GEO) for k in os.listdir(p) if not k.startswith('n_')})
