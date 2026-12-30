from bld import *
def sh(b,dx,dy): return cv2.warpAffine(b.astype(np.uint8),np.float32([[1,0,dx],[0,1,dy]]),(b.shape[1],b.shape[0]),flags=cv2.INTER_NEAREST)
def cells(a,px):
    """a = graues Kartenbild mit 0.14 m/px; liefert Label-Bild der schraffierten Zellen"""
    d=(255-a.astype(np.float32))/255
    # Linie entlang 45°: Mittel über 13 px in Richtung (1,-1)
    L=13; K=np.zeros((L,L),np.float32); 
    for k in range(L): K[L-1-k,k]=1/L
    along=cv2.filter2D(d,-1,K)
    # quer: parallele Nachbarlinien im Abstand 10 px waagrecht (beidseitig)
    al=cv2.dilate(along,np.ones((3,3)))
    n1=np.minimum(sh2(al,10,0),sh2(al,-10,0))
    hatch=(along>.45)&(n1>.42)
    thick=cv2.erode(d,np.ones((3,3)))>.45   # dicke Umrisslinien
    out=(d>.38)&~hatch | thick
    return d,hatch,out
def sh2(b,dx,dy): return cv2.warpAffine(b,np.float32([[1,0,dx],[0,1,dy]]),(b.shape[1],b.shape[0]),flags=cv2.INTER_LINEAR)
if __name__=='__main__':
    a=cv2.cvtColor(img(CI[1][0]),cv2.COLOR_BGR2GRAY); print((a<140).sum(),a.dtype,a.min())
    d,h,o=cells(a,.14)
    v=np.full(a.shape+(3,),255,np.uint8); v[h]=(255,200,120); v[o]=(0,0,0); cv2.imwrite('z.png',v[300:800,300:1300])
