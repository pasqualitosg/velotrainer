import sys;sys.path.insert(0,'/tmp/geo2')
from base import *
from PIL import Image
from scipy import ndimage as nd
H=np.arange(240,660,.1)
def tri(h,per,ph):
    x=((h-240+ph)/per)%1; return np.where(x<.5,2*x,2-2*x)
# genau wie GeoServer: lineare Interpolation zwischen den gerundeten Stützfarben
q=np.arange(240,657,16); C=np.stack([np.round(255*tri(q,64,0)),np.round(255*(q-240)/480),np.round(255*tri(q,64,16))],1)
L=np.stack([np.interp(H,q,C[:,k]) for k in range(3)],1)
def dec(f):
    a=np.asarray(Image.open(f).convert('RGB')).astype(float)
    a=np.stack([nd.uniform_filter(a[...,k],3) for k in range(3)],-1)
    h0=240+a[...,1]/255*480; out=np.zeros(h0.shape); best=np.full(h0.shape,1e9)
    for d in np.arange(-14,14.01,.1):
        h=np.clip(h0+d,240,656); i=np.clip(((h-240)*10).round().astype(int),0,len(H)-1); e=((L[i]-a)**2*[1,2.5,1]).sum(-1); m=e<best; out[m]=h[m]; best[m]=e[m]
    return out,best
G={}
x0,y1,x1,y0=724600,4779600,730300,4772400; nx=570; ny=720
Z=np.full((ny,nx),np.nan)
for f,b in (('dem1.jpg',(725800,4777200,730300,4779600)),('dem2.jpg',(724600,4774800,729100,4777200)),('dem3.jpg',(724600,4772400,729100,4774800))):
    h,e=dec(f); print(f,h.min(),h.max(),'Fehler',np.sqrt(np.percentile(e,[50,95,99.5])))
    for r in range(240):
        for c in range(450):
            X=b[0]+c*10+5;Y=b[3]-r*10-5; py=int((r+.5)*800/240);px=int((c+.5)*1500/450)
            Z[int((y1-Y)//10),int((X-x0)//10)]=h[py,px]
print(np.isnan(Z).mean())
np.save('dem10.npy',Z)
from scipy.ndimage import map_coordinates
Zf=np.where(np.isnan(Z),np.nanmean(Z),Z)
def z(p): return map_coordinates(Zf,[(y1-5-p[:,1])/10,(p[:,0]-x0-5)/10],order=1)
if __name__=='__main__':
    for d in (0,400,800,1200,1600,2000,2400,2780,3200,3600,4000,4400,4600,4800,5000,5200,5600,6000,6240,6370,6500,6700,7000,7265): print(d,round(z(at([d]))[0],1),end=' | ')
