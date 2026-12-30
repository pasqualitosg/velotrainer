import numpy as np, math
from PIL import Image, ImageFilter, ImageEnhance, ImageDraw
rng=np.random.default_rng(4); D='ez/package/src/lib/assets/leaves/'
def trim(im): b=im.getchannel('A').point(lambda v:255 if v>60 else 0).getbbox(); return im.crop(b)
oak,ash,pine=[trim(Image.open(D+n+'_color.png').convert('RGBA')) for n in('oak','ash','pine')]
def tone(im,b=1,s=1,rgb=(1,1,1)):
    a=np.asarray(im).astype(np.float32); c=a[...,:3]; l=c.mean(2,keepdims=True); c=(l+(c-l)*s)*b*np.array(rgb); a[...,:3]=np.clip(c,0,255); return Image.fromarray(a.astype(np.uint8))
def put(C,im,x,y,size,ang,b=1,s=1,rgb=(1,1,1)):
    k=size/im.height; q=im.resize((max(2,int(im.width*k)),max(2,int(size))),Image.LANCZOS); q=tone(q,b,s,rgb).rotate(ang,expand=True,resample=Image.BICUBIC); C.alpha_composite(q,(int(np.clip(x-q.width/2,0,C.width-q.width)),int(np.clip(y-q.height/2,0,C.height-q.height)))) if q.width<C.width and q.height<C.height else None
N=1024
def spray(im,n,size,rad=.36,s=1,rgb=(1,1,1),stem=True):
    C=Image.new('RGBA',(N,N)); d=ImageDraw.Draw(C)
    if stem:
        for i in range(9): a=rng.uniform(0,6.28); d.line([(N/2,N/2),(N/2+math.cos(a)*N*rad,N/2+math.sin(a)*N*rad)],fill=(84,70,50,255),width=7)
    for i in range(n):
        t=i/n; a=rng.uniform(0,6.28); r=math.sqrt(rng.uniform(0,1))*N*rad*(1.05-.25*t); x,y=N/2+math.cos(a)*r,N/2+math.sin(a)*r; put(C,im,x,y,size*rng.uniform(.8,1.25),-math.degrees(a)-90+rng.normal(0,28),(.42+.68*t)*rng.uniform(.9,1.12),s,rgb)
    return C
# Olivenzweig: schmale Blätter aus einem fotografierten Fiederblatt
lf=ash.crop((0,0,int(ash.width*.35),int(ash.height*.35))); 
def olive_twig():
    W,H=300,700; C=Image.new('RGBA',(W,H)); d=ImageDraw.Draw(C); d.line([(W/2,H),(W/2+rng.normal(0,14),0)],fill=(120,110,84,255),width=6)
    for i in range(15):
        y=H-40-i*(H-80)/15
        for sg in(-1,1):
            L=rng.uniform(105,140); w=L*.20; top=rng.random()<.62; base=np.array([112,122,84]) if top else np.array([168,172,146]); n=40; g=Image.new('RGBA',(int(L),int(w)+2)); p=g.load()
            for x in range(g.width):
                u=x/g.width; hw=w/2*math.sin(math.pi*u**.8)**.8
                for yy in range(g.height):
                    v=yy-w/2
                    if abs(v)<=hw: k=1-.22*abs(v)/max(hw,.1)+(.18 if abs(v)<1.2 else 0)+rng.normal(0,.03); p[x,yy]=tuple(int(np.clip(c*k,0,255)) for c in base)+(255,)
            ang=(38+rng.normal(0,14)); g=g.rotate(ang if sg>0 else 180-ang,expand=True,resample=Image.BICUBIC); dx=math.cos(math.radians(ang))*L/2*sg; dy=-math.sin(math.radians(ang))*L/2
            C.alpha_composite(g,(int(np.clip(W/2+dx-g.width/2,0,W-g.width)),int(np.clip(y+dy-g.height/2,0,H-g.height))))
    return C
tw=[olive_twig() for _ in range(5)]
def ospray(n,size,rad):
    C=Image.new('RGBA',(N,N))
    for i in range(n): t=i/n; a=rng.uniform(0,6.28); r=math.sqrt(rng.uniform(0,1))*N*rad*(1.05-.2*t); put(C,tw[i%5],N/2+math.cos(a)*r,N/2+math.sin(a)*r,size*rng.uniform(.8,1.2),-math.degrees(a)-90+rng.normal(0,35),(.45+.65*t)*rng.uniform(.9,1.1))
    return C
# Reblaub: handförmige Blätter, gezeichnet mit Adern, als waagrecht kachelbarer Streifen
def vleaf(R):
    # Rebblatt: breit, fünf flache Lappen, gezähnter Rand, Stielbucht
    S=int(R*2.3); K=4; C=Image.new('RGBA',(S*K,S*K)); d=ImageDraw.Draw(C); b=np.array([92,116,50])*rng.uniform(.8,1.22)*np.array([rng.uniform(.95,1.18),1,rng.uniform(.8,1.1)]); pts=[]; tips=[(0,1.0),(1.02,.92),(-1.02,.92),(2.05,.74),(-2.05,.74)]; n=240; j=rng.uniform(.93,1.07,5)
    for i in range(n):
        t=(i/n*2-1)*math.pi; r=.50
        for (a_,h),jj in zip(tips,j): r=max(r,h*jj*(1-.42*min(1,abs(t-a_)/.62)**1.35))
        r=max(r,.60) if abs(t)<2.5 else r*(1-.55*max(0,(abs(t)-2.75)/.39)); r*=1+.035*abs(((i*31/n)%1)*2-1)
        pts.append((S*K/2+math.sin(t)*R*K*r,S*K*.52-math.cos(t)*R*K*r))
    d.polygon(pts,fill=tuple(int(v) for v in np.clip(b,0,255))+(255,)); o=(S*K/2,S*K*.52+R*K*.32)
    for a_,h in tips: d.line([o,(S*K/2+math.sin(a_)*R*K*h*.86,S*K*.52-math.cos(a_)*R*K*h*.86)],fill=tuple(int(v) for v in np.clip(b*1.16,0,255))+(255,),width=max(2,int(R*K/34)))
    C=C.resize((S,S),Image.LANCZOS); a=np.asarray(C).astype(np.float32); yy,xx=np.mgrid[:S,:S]; g=rng.uniform(0,6.28); u=((xx-S/2)*math.cos(g)+(yy-S/2)*math.sin(g))/R; a[...,:3]*=(1+.26*u-.12*np.abs(((xx-S/2)*math.sin(g)-(yy-S/2)*math.cos(g))/R))[...,None]; return Image.fromarray(np.clip(a,0,255).astype(np.uint8))
def grass():
    K=2; C=Image.new('RGBA',(N*K,N*K)); d=ImageDraw.Draw(C)
    for i in range(330):
        t=i/330; k=np.clip(rng.normal(0,.36),-1,1); x0=N*K*(.5+k*.30); h=N*K*rng.uniform(.25,.92)*(1-.45*abs(k)); bend=(k*.34+rng.normal(0,.16))*h; w=rng.uniform(5,11)*K; g=.42+.55*t*rng.uniform(.8,1.2); L=[];Rr=[]
        for q in range(15):
            u=q/14; x=x0+bend*u**1.9; y=N*K-h*(u-.18*abs(bend)/h*u**3); ww=w*(1-u)**.75*.5+.5; L.append((x-ww,y)); Rr.append((x+ww,y))
        for q in range(14): c=int(np.clip(255*g*(.45+.62*(q/14)),0,255)); d.polygon([L[q],L[q+1],Rr[q+1],Rr[q]],fill=(c,c,int(c*.96),255))
    return C.resize((N,N),Image.LANCZOS)
def vine():
    C=Image.new('RGBA',(N*3,N)); d=ImageDraw.Draw(C)
    for m in range(3):
        for i in range(4): x=m*N+90+i*256; d.line([(x,N),(x+16,N*.8),(x-6,N*.6)],fill=(92,74,56,255),width=20); d.line([(x,N*.8),(x+20,N*.62)],fill=(70,56,42,255),width=12)
        for y in(.62,.40,.2): d.line([(m*N,N*y),(m*N+N,N*y)],fill=(120,120,118,255),width=4)
    P=[(rng.uniform(0,N),N*(.08+.60*rng.beta(1.25,1.15)),rng.uniform(34,56),i) for i in range(520)]; L=[vleaf(46) for _ in range(24)]
    for x,y,s,i in P:
        for m in range(3):
            q=L[i%24]; put(C,q,m*N+x,y,s*2.3,rng.uniform(0,1)*0+(i*137)%360,(.36+.75*i/520),1)
    return C.crop((N,0,2*N,N))
def cyp():
    C=Image.new('RGBA',(N,N))
    for i in range(150):
        t=i/150; x=N/2+rng.normal(0,.13)*N; y=N*(.90-.80*rng.uniform(0,1)); put(C,pine,x,y,rng.uniform(190,300),rng.normal(0,18)-(x-N/2)/N*60,(.38+.62*t),.75,(.92,1,.86))
    return C
def vtop(): 
    C=Image.new('RGBA',(N*3,N)); L=[vleaf(46) for _ in range(24)]
    for i in range(420):
        x,y,s=rng.uniform(0,N),N*np.clip(rng.normal(.5,.15),.08,.92),rng.uniform(34,56)
        for m in range(3): put(C,L[i%24],m*N+x,y,s*2.3,(i*97)%360,.5+.65*i/420)
    return C.crop((N,0,2*N,N))
import json
cells=[spray(oak,46,330,.33,.86,(1.0,.95,.95)),spray(ash,54,360,.33,.80,(1,.97,1)),ospray(64,300,.35),cyp(),vine(),vtop(),grass(),spray(ash,40,300,.36,.55,(1.35,1.12,.8))]
A=Image.new('RGBA',(2048,1024))
means=[]
for i,c in enumerate(cells):
    q=c.resize((512,512),Image.LANCZOS); a=np.asarray(q).astype(np.float32); m=a[...,3]>120; lin=(a[...,:3]/255)**2.2; mu=lin[m].mean(0); means.append([round(float(v),4) for v in mu])
    # Farbe unter Transparentem auffüllen (keine dunklen Säume)
    import cv2; al=a[...,3:]/255; rgb=a[...,:3]*al; w=al.copy(); 
    for s in (2,6,20,60): b=cv2.GaussianBlur(rgb,(0,0),s); ww=cv2.GaussianBlur(w[...,0],(0,0),s)[...,None]; f_=b/np.maximum(ww,1e-3); k=np.clip((.5-al)*2,0,1)*(ww>.02); a[...,:3]=a[...,:3]*(1-k)+f_*k if s==2 else np.where((al<.02)&(ww>.02)&(a[...,:3].sum(2,keepdims=True)<8),f_,a[...,:3])
    A.paste(Image.fromarray(np.clip(a,0,255).astype(np.uint8)),((i%4)*512,(i//4)*512))
A.save('leaf_atlas.png'); json.dump(means,open('leaf_means.json','w')); print(means)
v=Image.new('RGB',A.size,(120,150,190)); v.paste(A,(0,0),A); v.save('la.jpg',quality=88)
