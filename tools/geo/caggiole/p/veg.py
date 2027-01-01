from mos import *
import pickle,sys
from scipy import ndimage as nd
from shapely.geometry import Polygon,LineString,Point,box
from shapely.ops import unary_union
from shapely import contains_xy
R=np.load('road.npz'); C=R['C']; s=R['s']; line=LineString(C[::3]); cor=LineString(C[s<4790][::3]).buffer(125).difference(LineString(np.load('/tmp/geo2/road.npz')['C'][::3]).buffer(125))
B=pickle.load(open('bld4.pkl','rb')); BU=unary_union([p for p,k,h in B]); BUs=BU.buffer(-.8); rd=line.buffer(3.2); rdt=unary_union([LineString(C[s<6330]).buffer(3.4),LineString(C[s>=6320]).buffer(3.2)])
import os; FINE=os.environ.get('FINE'); px=.3 if FINE else .5; FQ=.3/px; T=120; mg=20
vines=[];trees=[]
def vine_cells(a,X0,Y1,x0,y0):
    f=a.astype(np.float32); Lm=f.mean(2); v=f[...,1]-.5*(f[...,0]+f[...,2])-.25*(Lm-nd.gaussian_filter(Lm,12*FQ)); v=v-nd.gaussian_filter(v,9*FQ)
    n=int(80*FQ); w=np.hanning(n)[:,None]*np.hanning(n)[None]; N=256; fr=np.fft.fftshift(np.fft.fftfreq(N,px)); fx,fy=np.meshgrid(fr,fr); fa=np.hypot(fx,fy); band=(fa>1/3.9)&(fa<1/1.75); wide=(fa>.06)&(fa<1.3); half=band&((fx>0)|((fx==0)&(fy>0)))
    out=[]; cs=12
    for cx in np.arange(x0+cs/2,x0+T,cs):
        for cy in np.arange(y0+cs/2,y0+T,cs):
            if not cor.contains(Point(cx,cy)): continue
            c=int((cx-X0)/px-n/2); r=int((Y1-cy)/px-n/2)
            if c<0 or r<0: continue
            q=v[r:r+n,c:c+n]
            if q.shape!=(n,n): continue
            F=np.fft.fftshift(np.fft.fft2(q*w,(N,N))); A=np.abs(F)**2; H=np.where(half,A,0); i=np.unravel_index(H.argmax(),H.shape)
            near=(np.hypot(fx-fx[i],fy-fy[i])<.055); near2=(np.hypot(fx+fx[i],fy+fy[i])<.055); st=(A[near].sum()+A[near2].sum())/A[wide].sum()
            if st<.15 or q.std()<1.9: continue
            # genauer Gipfel
            y,x=i; 
            def sub(m1,m0,p1): d=m1-2*m0+p1; return 0 if d==0 else .5*(m1-p1)/d
            dx=sub(A[y,x-1],A[y,x],A[y,x+1]); dy=sub(A[y-1,x],A[y,x],A[y+1,x]); st_=fr[1]-fr[0]; ux=fr[x]+dx*st_; uy=-(fr[y]+dy*st_)      # y nach oben
            # Phase in Zellmitte
            yy,xx=np.mgrid[:n,:n]; wx=(xx+.5-n/2)*px; wy=-(yy+.5-n/2)*px; ph=np.angle((q*w*np.exp(-2j*np.pi*(ux*wx+uy*wy))).sum())
            ox=X0+(c+n/2)*px; oy=Y1-(r+n/2)*px
            out.append((ox,oy,ux,uy,ph,st,cx,cy))
    return out,v
def run(ix,iy):
    x0,y0=ix*T,iy*T; X0,Y0,X1,Y1=x0-mg,y0-mg,x0+T+mg,y0+T+mg; a=crop(X0,Y0,X1,Y1,px,maxpx=(.35 if FINE else 3))
    if (a==200).all(2).mean()>.8: return
    vc,v=vine_cells(a,X0,Y1,x0,y0); vs=nd.gaussian_filter(v,1.2*FQ); f=a.astype(np.float32); Bc,G,Rr=f[...,0],f[...,1],f[...,2]; lum=f.mean(2)
    vm=np.zeros(a.shape[:2],np.uint8)
    for ox,oy,ux,uy,ph,st,cx,cy in vc:
        k=np.hypot(ux,uy); nx,ny=ux/k,uy/k; tx,ty=-ny,nx; per=1/k; o0=(-ph/(2*np.pi))/k     # Reihe bei n·(p-o)=o0+m*per
        c=(int((cx-X0)/px),int((Y1-cy)/px)); cv2.rectangle(vm,(c[0]-int(20*FQ),c[1]-int(20*FQ)),(c[0]+int(20*FQ),c[1]+int(20*FQ)),1,-1)
        for m in range(-6,7):
            off=o0+m*per
            for t in np.arange(-7.5,7.6,3):
                p=(ox+nx*off+tx*t,oy+ny*off+ty*t)
                if not(cx-6<=p[0]<cx+6 and cy-6<=p[1]<cy+6): continue
                g=[vs[int(np.clip((Y1-p[1]-ty*u)/px,0,vs.shape[0]-1)),int(np.clip((p[0]+tx*u-X0)/px,0,vs.shape[1]-1))] for u in (-1.2,-.6,0,.6,1.2)]
                col=[f[int(np.clip((Y1-p[1]-ty*u)/px,0,f.shape[0]-1)),int(np.clip((p[0]+tx*u-X0)/px,0,f.shape[1]-1))] for u in (-.8,0,.8)]
                if np.mean(g)<(1.2 if FINE else .35): continue
                if rdt.distance(Point(p))<.6 or BU.contains(Point(p)): continue
                cc=np.mean(col,0); vines.append((p[0],p[1],math.atan2(ty,tx),float(cc[1]-cc[2]),float(cc.mean()),per))
    # Baumkronen
    veg=((G-Bc)>7)&((G-Rr)>-6)&(lum<118)&(lum>22)
    mk=veg.astype(np.float32); mk*=np.clip((122-lum)/35,.3,1); mk=np.where(vm>0,0,mk)
    q=[]; sc=np.array([1.3,1.9,2.6,3.5,4.6]); 
    for r_ in sc: sg=r_/1.5/px; q.append(nd.gaussian_filter(mk,sg)-nd.gaussian_filter(mk,sg*1.6))
    q=np.stack(q); mx=nd.maximum_filter(q,size=(3,5,5)); pk=np.argwhere((q==mx)&(q>.085)); pk=sorted(pk.tolist(),key=lambda k:-q[tuple(k)]*sc[k[0]]**.5)
    got=[]
    # geschlossene Kronen: Mitte der grossen dunkelgrünen Flächen
    tx_=np.sqrt(np.maximum(nd.uniform_filter(lum**2,5)-nd.uniform_filter(lum,5)**2,0)); cn=((((G-Bc)>4)&((G-Rr)>-8)&(lum<105)&(lum>16)|((G-Bc)>26)&((G-Rr)>-3)&(lum<142)&(tx_>5))&(vm==0)).astype(np.float32); cf=nd.gaussian_filter(cn,2.2*FQ); full=cf>.56; dt=nd.distance_transform_edt(full)*px
    dt2=nd.gaussian_filter(dt,1.5*FQ)+.02*nd.gaussian_filter(lum,2.5*FQ)/10; pq=np.argwhere((dt2==nd.maximum_filter(dt2,7))&(dt>1.7)); pq=sorted(pq.tolist(),key=lambda k:-dt[tuple(k)])
    big=[]
    for r,c in pq: big.append((X0+(c+.5)*px,Y1-(r+.5)*px,float(np.clip(dt[r,c]*.95+.5,2.2,4.6)),r,c))
    rng=np.random.default_rng(ix*1000+iy); fr_=np.argwhere(dt>3.2); 
    if len(fr_): big+=[(X0+(c+.5)*px,Y1-(r+.5)*px,float(rng.uniform(2.8,4.4)),r,c) for r,c in fr_[rng.permutation(len(fr_))[:2500]]]
    big=[(X,Y,rad,r,c) for X,Y,rad,r,c in big]
    pk=[(None,r,c,X,Y,rad) for X,Y,rad,r,c in big]+[(k,r,c,None,None,None) for k,r,c in pk]
    for k,r,c,X,Y,rad in pk:
        if k is not None: X=X0+(c+.5)*px;Y=Y1-(r+.5)*px; rad=sc[k]
        if any((X-g[0])**2+(Y-g[1])**2<(.66*(rad+g[2]))**2 for g in got): continue
        got.append((X,Y,rad))
        if not(x0<=X<x0+T and y0<=Y<y0+T) or not cor.contains(Point(X,Y)): continue
        if rdt.distance(Point(X,Y))<.5 or BUs.contains(Point(X,Y)): continue
        R_=int(rad/px); w=f[max(0,r-R_):r+R_+1,max(0,c-R_):c+R_+1].reshape(-1,3); l=w.mean(1); w=w[l>=np.percentile(l,55)]; cc=np.median(w,0); trees.append((X,Y,rad,cc[2],cc[1],cc[0]))
if __name__=='__main__':
    x0,y0,x1,y1=cor.bounds; n=0
    for ix in range(int(x0//T),int(x1//T)+1):
        for iy in range(int(y0//T),int(y1//T)+1):
            if cor.intersects(box(ix*T,iy*T,ix*T+T,iy*T+T)): run(ix,iy); n+=1
    V=np.array(vines);Tn=np.array(trees); np.savez('veg.npz',V=V,T=Tn); print(n,'Kacheln',len(V),'Rebstücke (3 m)',len(Tn),'Bäume',np.percentile(Tn[:,2],[10,50,90]))
