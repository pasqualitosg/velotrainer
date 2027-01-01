import sys;sys.path.insert(0,'/tmp/geo2')
from base import *
import cv2
OI=json.load(open('/tmp/geo2/ortho.json')); CI=json.load(open('/tmp/geo2/ctr.json'))
_c={}
def img(f):
    if f not in _c: _c[f]=cv2.imread('/tmp/geo2/'+f if not f.startswith('/') else f)[:800,:1500]
    return _c[f]
def crop(x0,y0,x1,y1,px,kind='o',fill=(200,200,200),maxpx=99,feather=0):
    """Ausschnitt (BGR) in Metern, y nach oben; grobe Bilder zuerst, feine darüber"""
    W=int(round((x1-x0)/px));H=int(round((y1-y0)/px)); out=np.full((H,W,3),fill,np.float32)
    L=[]
    if kind=='o':
        L=[('ov2.jpg',724600,4774960,2.8,0),('ov1.jpg',726000,4777200,2.8,0)]+[(f,x,y,p,40) for f,x,y,p in sorted(OI,key=lambda i:-i[3])]
    else: L=[(f,x,y,p,0) for f,x,y,p in sorted(CI,key=lambda i:-i[3])]
    for f,x,y,p,cut in L:
        if p>maxpx: continue
        w,h=1500*p,800*p
        if x>x1 or x+w<x0 or y>y1 or y+h<y0: continue
        a=img(f); s=p/px
        # Quellpixel -> Zielpixel
        M=np.array([[s,0,(x-x0)/px+(s-1)/2],[0,s,(y1-(y+h))/px+(s-1)/2]],np.float32)
        fl=cv2.INTER_AREA if s<.8 else cv2.INTER_CUBIC
        b=a
        if s<.67:
            k=1/s; b=cv2.GaussianBlur(a,(0,0),max(.3,.42*k))
        m=np.zeros(a.shape[:2],np.float32); e=2 if p<1 else 1 if p<2 else 6; m[:,cut:]=1
        if x+w>0: m[:e]*=0;m[-e:]*=0;m[:,-e:]*=0;m[:,cut:cut+e]*=0
        m=cv2.GaussianBlur(m,(0,0),max(.45,e/2.5)); m=np.clip(m*2-1,0,1) if feather==0 else m
        w1=cv2.warpAffine(b,M,(W,H),flags=cv2.INTER_CUBIC if s>1 else cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE).astype(np.float32); m1=cv2.warpAffine(m,M,(W,H),flags=cv2.INTER_LINEAR)
        # Tore zum Rand des Projekts (keine Nachbarkachel): harter Rand
        out=out*(1-m1[...,None])+w1*m1[...,None]
    return np.clip(out,0,255).astype(np.uint8)
def crop_ctr(x0,y0,x1,y1,px):
    W=int(round((x1-x0)/px));H=int(round((y1-y0)/px)); out=np.full((H,W),255,np.uint8)
    for f,x,y,p in sorted(CI,key=lambda i:-i[3]):
        w,h=1500*p,800*p
        if x>x1 or x+w<x0 or y>y1 or y+h<y0: continue
        a=cv2.cvtColor(img(f),cv2.COLOR_BGR2GRAY); s=p/px
        M=np.array([[s,0,(x-x0)/px+(s-1)/2],[0,s,(y1-(y+h))/px+(s-1)/2]],np.float32)
        b=cv2.warpAffine(a,M,(W,H),flags=cv2.INTER_LINEAR,borderValue=255); m=cv2.warpAffine(np.full(a.shape,255,np.uint8),M,(W,H),flags=cv2.INTER_NEAREST)
        out[m>0]=b[m>0]
    return out
