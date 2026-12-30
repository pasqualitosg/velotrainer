import sys;sys.path.insert(0,'/tmp/geo2')
from mos import *
from scipy import ndimage as nd
def runlen(b,dx,dy):
    """Lauflänge der Tinte entlang (dx,dy) je Pixel, über Schieben"""
    f=np.zeros(b.shape,np.int16); g=np.zeros(b.shape,np.int16); n=b.shape
    N=40
    cur=b.copy(); 
    for k in range(1,N):
        M=np.float32([[1,0,-dx*k],[0,1,-dy*k]]); s=cv2.warpAffine(b.astype(np.uint8),M,(n[1],n[0]),flags=cv2.INTER_NEAREST)>0; cur&=s; f+=cur
        if not cur.any(): break
    cur=b.copy()
    for k in range(1,N):
        M=np.float32([[1,0,dx*k],[0,1,dy*k]]); s=cv2.warpAffine(b.astype(np.uint8),M,(n[1],n[0]),flags=cv2.INTER_NEAREST)>0; cur&=s; g+=cur
        if not cur.any(): break
    return f+g+1
def extract(x0,y0,x1,y1,px,show=None):
    g=crop_ctr(x0,y0,x1,y1,px); up=.1; 
    g=cv2.resize(g,None,fx=px/up,fy=px/up,interpolation=cv2.INTER_CUBIC); return g
if __name__=='__main__':
    a=cv2.cvtColor(img(CI[1][0]),cv2.COLOR_BGR2GRAY)
    ink=a<140; r=runlen(ink|(nd.binary_dilation(ink,iterations=0)),1,-1)
    print(np.bincount(r[ink])[:41])
    # Winkel der Schraffur bestimmen
    f=np.abs(np.fft.fftshift(np.fft.fft2((a[500:800,1080:1380]<140)*1.0-.3))); 
    f[150-6:150+7,150-6:150+7]=0; i=np.unravel_index(f.argmax(),f.shape); print('fft',i[0]-150,i[1]-150, 'Periode',300/np.hypot(i[0]-150,i[1]-150),'Winkel',np.degrees(np.arctan2(i[0]-150,i[1]-150)))
