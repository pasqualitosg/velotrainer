from rider import *
class M:
    def __init__(s): s.p=[];s.n=[];s.m=[];s.t=[];s.k=0
    def add(s,P,T,mid,N=None):
        P=np.asarray(P,float);T=np.asarray(T,int); N=vnorm(P,T) if N is None else np.asarray(N,float); s.p.append(P);s.n.append(N);s.m.append(np.full(len(P),mid) if np.isscalar(mid) else np.asarray(mid)); s.t.append(T+s.k); s.k+=len(P)
    def get(s): return np.concatenate(s.p),np.concatenate(s.n),np.concatenate(s.m).astype(np.uint8),np.concatenate(s.t)
    def tube(s,path,rad,mid,n=10,ry=None,cap=True,up=None):
        path=np.asarray(path,float); k=len(path); rad=np.broadcast_to(np.asarray(rad,float),(k,)); ry=rad if ry is None else np.broadcast_to(np.asarray(ry,float),(k,)); T=np.gradient(path,axis=0); T/=np.linalg.norm(T,axis=1,keepdims=True); u=np.array(up if up is not None else ([1,0,0] if abs(T[0][0])<.9 else [0,0,1]),float); P=[];N=[]
        for i in range(k):
            x=u-T[i]*(u@T[i]); x/=np.linalg.norm(x); u=x; y=np.cross(T[i],x)
            for j in range(n+1): a=2*np.pi*j/n; P.append(path[i]+x*np.cos(a)*rad[i]+y*np.sin(a)*ry[i]); q=x*np.cos(a)/max(rad[i],1e-5)+y*np.sin(a)/max(ry[i],1e-5); N.append(q/np.linalg.norm(q))
        t=[]
        for i in range(k-1):
            for j in range(n): a=i*(n+1)+j; b=a+n+1; t+= [[a,a+1,b],[a+1,b+1,b]]
        t=np.array(t); P=np.array(P);N=np.array(N)
        f=np.cross(P[t[:,1]]-P[t[:,0]],P[t[:,2]]-P[t[:,0]]); 
        if (f*N[t[:,0]]).sum()<0: t=t[:,[0,2,1]]
        s.add(P,t,mid,N)
        if cap:
            for e,sg in((0,-1),(k-1,1)): q=P[e*(n+1):e*(n+1)+n]; c=path[e]; tt=np.array([[n,j,(j+1)%n] for j in range(n)]); 
            for e,sg in((0,-1),(k-1,1)):
                q=np.vstack([P[e*(n+1):e*(n+1)+n],path[e]]); tt=np.array([[n,j,(j+1)%n] for j in range(n)]); nn=np.tile(T[e]*sg,(n+1,1)); f=np.cross(q[tt[0][1]]-q[tt[0][0]],q[tt[0][2]]-q[tt[0][0]]); s.add(q,tt if f@nn[0]>0 else tt[:,[0,2,1]],mid,nn)
    def lathe(s,prof,mid,n=48,axis=0,c=(0,0,0)): # Profil (Radius, Achslage), geschlossen glatt nach Segment
        prof=np.asarray(prof,float); mids=np.broadcast_to(np.asarray(mid),(len(prof)-1,)); o=[(1,2),(2,0),(0,1)][axis]
        for i in range(len(prof)-1):
            P=[];N=[]; (r0,a0),(r1,a1)=prof[i],prof[i+1]; dn=np.array([a1-a0,-(r1-r0)]); dn/=np.linalg.norm(dn)+1e-12
            for r,a in((r0,a0),(r1,a1)):
                for j in range(n+1): h=2*np.pi*j/n; v=np.zeros(3); v[axis]=a; v[o[0]]=r*np.cos(h); v[o[1]]=r*np.sin(h); q=np.zeros(3); q[axis]=dn[1]; q[o[0]]=dn[0]*np.cos(h); q[o[1]]=dn[0]*np.sin(h); P.append(v+c); N.append(q)
            t=np.array([[j,j+1,j+n+1] for j in range(n)]+[[j+1,j+n+2,j+n+1] for j in range(n)]); P=np.array(P);N=np.array(N); f=np.cross(P[t[:,1]]-P[t[:,0]],P[t[:,2]]-P[t[:,0]]); g=(f*N[t[:,0]]).sum(1); t=np.where((g<0)[:,None],t[:,[0,2,1]],t); s.add(P,t,int(mids[i]),N)
    def box(s,c,d,mid,R=np.eye(3)):
        for a in range(3):
            for sg in(1,-1): 
                b,e=(a+1)%3,(a+2)%3; q=[]
                for u,v in((-1,-1),(1,-1),(1,1),(-1,1)): x=np.zeros(3); x[a]=sg*d[a]/2; x[b]=u*d[b]/2; x[e]=v*d[e]/2; q.append(np.array(c)+R@x)
                n=np.zeros(3); n[a]=sg; s.add(q,[[0,1,2],[0,2,3]] if sg>0 else [[0,2,1],[0,3,2]],mid,np.tile(R@n,(4,1)))
def spline(P,n=24):
    from scipy.interpolate import CubicSpline
    P=np.asarray(P,float); d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; return CubicSpline(d,P)(np.linspace(0,d[-1],n))
SKIN,SHOE,HELM,VENT,GLAS,PAINT,BLACK,METAL,RUBBER,TAPE,SADDLE,BOTTLE=0,5,6,7,8,9,10,11,12,13,14,15
A=np.array; bb=A([0,.27,0]); ra=A([0,.342,-.41]); fa=A([0,.342,.583]); sd=A([0,.9588,-.284]); cl=bb+sd*.50; hd=A([0,.9563,-.2924]); cr=A([0,.680,.434]); ht=cr+hd*.165
b=M()
b.tube([bb+[0,.01,.01],(bb+cr)/2+[0,-.004,.004],cr+hd*.03],[.024,.021,.024],PAINT,14,ry=[.028,.027,.028]); b.tube([cl-sd*.012,(cl+ht)/2,ht-hd*.03],[.014,.016,.02],PAINT,14,ry=[.016,.017,.022]); b.tube([bb,cl+sd*.02],[.018,.016],PAINT,14,ry=[.022,.018]); b.tube([cr-hd*.012,ht],[.025,.022],PAINT,16)
for s in(1,-1):
    b.tube(spline([cl+[.012*s,-.015,-.012],A([.05*s,.56,-.27]),ra+[.066*s,.012,0]],10),.0068,PAINT,9); b.tube(spline([bb+[.030*s,-.004,-.03],A([.047*s,.285,-.2]),ra+[.066*s,-.002,.0]],10),[.013,.0125,.012,.0115,.011,.0105,.010,.0095,.009,.0085],PAINT,9)
    b.tube(spline([cr+[.024*s,-.004,0],cr+[.043*s,-.035,.008],A([.048*s,.50,.522]),fa+[.053*s,0,0]],12),[.018,.017,.016,.015,.014,.0135,.013,.012,.0115,.011,.0105,.010],PAINT,9,ry=[.022,.022,.021,.020,.019,.018,.017,.016,.015,.014,.013,.012])
b.tube([cl+sd*.01,bb+sd*.705],.0136,BLACK,14); b.tube([bb+A([-.035,0,0]),bb+A([.035,0,0])],.022,BLACK,16)
bc=A([0,.888,.498]); st=ht+hd*.03; b.tube([ht,st+hd*.025],.019,BLACK,16); b.tube([st+[0,.012,-.004],bc],[.018,.017],BLACK,14)
for s in(1,-1):
    P=spline([bc,bc+[.09*s,0,0],bc+[.175*s,0,.004],bc+[.202*s,-.001,.036],bc+[.206*s,-.006,.075],bc+[.208*s,-.032,.102],bc+[.210*s,-.074,.102],bc+[.212*s,-.112,.078],bc+[.213*s,-.128,.03],bc+[.214*s,-.130,-.035]],44); b.tube(P[:9],.0155,BLACK,12); b.tube(P[8:],.0168,TAPE,12)
    h=spline([bc+[.206*s,-.012,.062],bc+[.206*s,.010,.095],bc+[.205*s,.026,.128],bc+[.204*s,.052,.146]],10); b.tube(h,[.019,.0195,.019,.018,.0175,.0175,.018,.018,.015,.009],BLACK,12,ry=[.022,.024,.024,.022,.02,.019,.018,.016,.013,.008]); b.tube(spline([bc+[.205*s,.02,.135],bc+[.207*s,-.03,.150],bc+[.208*s,-.085,.128],bc+[.210*s,-.105,.112]],9),.0045,BLACK,7,ry=.009)
    b.tube(spline([bc+[.204*s,.03,.14],bc+[.13*s,.0,.13],bc+[.05*s,-.05,.03],cr+[.012*s,.02,.03]],14),.0025,BLACK,5,cap=False)
# Sattel
P=[];ns=22;nr=16
for i in range(ns):
    u=i/(ns-1); z=-.335+u*.275; w=.071*(1-ss(.18,.62,u))+.0185; w*=np.sqrt(np.clip(u/.05,.15,1))*np.sqrt(np.clip((1-u)/.04,.2,1)); y=.983+.012*(1-u)**3-.004*ss(.8,1,u); th=.026-.008*u
    for j in range(nr): a=2*np.pi*j/nr; c,q=np.cos(a),np.sin(a); P.append([w*np.sign(c)*abs(c)**.75,y-th*(.5-.5*q)-(.010*abs(c)**3*(1-ss(.2,.7,u))),z])
t=[[i*nr+j,(i+1)*nr+j,i*nr+(j+1)%nr] for i in range(ns-1) for j in range(nr)]+[[i*nr+(j+1)%nr,(i+1)*nr+j,(i+1)*nr+(j+1)%nr] for i in range(ns-1) for j in range(nr)]; P=A(P);t=A(t); n=vnorm(P,t); t=t if (n*(P-P.mean(0))).sum()>0 else t[:,[0,2,1]]; b.add(P,t,SADDLE)
for s in(1,-1): b.tube(spline([[.018*s,.962,-.30],[.022*s,.945,-.23],[.022*s,.945,-.18],[.012*s,.966,-.09]],10),.0035,METAL,6)
b.box([0,.944,-.205],[.05,.02,.04],METAL)
d=(cr-bb)/np.linalg.norm(cr-bb); up=np.cross([1,0,0],d); up=up if up[1]>0 else -up; c=bb+d*.22+up*.062; b.tube([c-d*.07,c+d*.085,c+d*.098,c+d*.105,c+d*.125],[.0365,.0365,.030,.019,.017],BOTTLE,18); b.tube([c-d*.074,c-d*.02],.039,BLACK,18,cap=False)
# Kette, Kassette, Schaltwerk (rechts = −x)
X0=-.045
b.lathe([(.018,-.052),(.030,-.050),(.052,-.034),(.052,-.030),(.02,-.030)],METAL,30,0,ra)
b.tube([bb+[X0,.098,0],ra+[X0,.045,0]],.0022,METAL,4,ry=.005,cap=False); dl=ra+A([X0-.006,-.075,.03]); b.tube([bb+[X0,-.098,-.0],dl+[0,-.052,.012]],.0022,METAL,4,ry=.005,cap=False); b.tube([ra+[X0,-.042,.016],dl+[0,.0,.02]],.0022,METAL,4,ry=.005,cap=False)
b.lathe([(.003,-.003),(.02,-.003),(.02,.003),(.003,.003)],BLACK,14,0,dl); b.lathe([(.003,-.003),(.02,-.003),(.02,.003),(.003,.003)],BLACK,14,0,dl+[0,-.042,.012]); b.box(dl+[-.006,-.02,.006],[.006,.075,.018],BLACK); b.box(ra+[X0-.012,-.04,.008],[.02,.045,.03],BLACK)
for a,x in((ra,.062),(fa,.052)): b.lathe([(.012,-.004),(.07,-.001),(.07,.001),(.012,.004)],METAL,30,0,a+[x-.012,0,0])
# Rad
w=M(); 
w.lathe([(.2935,-.008),(.297,-.0125),(.330,-.0135),(.3355,-.0125)],[BLACK]*3,56); w.lathe([(.3355,.0125),(.330,.0135),(.297,.0125),(.2935,.008)],[BLACK]*3,56); w.lathe([(.2935,.008),(.2935,-.008)],BLACK,56)
q=np.linspace(-1.15,1.15,9)*np.pi/2; w.lathe([(.3295+.0135*np.cos(a)*1.0,.0138*np.sin(a)) for a in -q],RUBBER,56); w.lathe([(.006,-.05),(.017,-.046),(.012,-.03),(.012,.03),(.017,.046),(.006,.05)],BLACK,16)
for i in range(20): a=2*np.pi*i/20; k=a+(.35 if i%4<2 else -.35); s=1 if i%2 else -1; w.tube([[.03*s,.016*np.cos(k),.016*np.sin(k)],[0,.295*np.cos(a),.295*np.sin(a)]],.00115,METAL,3,cap=False)
# Kurbel um BB, Pedal
c_=M()
for s in(1,-1): c_.tube([[.052*s,0,0],[.066*s,-.085*s,0],[.074*s,-.172*s,0]],[.013,.010,.010],BLACK,10,ry=[.020,.015,.013])
c_.lathe([(.082,-.047),(.100,-.0455),(.100,-.0435),(.082,-.042),(.082,-.047)],METAL,40)
for i in range(4): a=np.pi/4+i*np.pi/2; c_.tube([[-.05,0,0],[-.046,.085*np.cos(a),.085*np.sin(a)]],[.012,.007],BLACK,7,ry=[.005,.004])
c_.lathe([(.001,-.06),(.02,-.058),(.02,.058),(.001,.06)],BLACK,16)
pd=M(); pd.box([0,0,.004],[.058,.013,.062],BLACK); pd.tube([[-.036,0,0],[.036,0,0]],.0075,METAL,8)
d,j,hv,r=make()
# Helm und Brille im Kopfsystem (aufrecht), dann mit dem Kopf drehen
X=r.X; hi=d['part']==2; H0=X[:BODY][hi]; ey=r.h['eye.L']; top=H0[:,1].max(); sk_=H0[H0[:,1]>ey[1]+.02]; hx=np.abs(sk_[:,0]).max(); z0,z1=sk_[:,2].min(),sk_[:,2].max(); print('Schädel',hx,z0,z1,top,ey)
cz=(z0+z1)/2; cy=ey[1]+.012; ax_,ay_,az_=hx+.020,top-cy+.026,(z1-z0)/2+.021; nu,nv=112,40; P=[];g=[]
for i in range(nv+1):
    for k in range(nu):
        a=2*np.pi*k/nu; f=np.cos(a); fr=ss(.2,1,f); bk=ss(.1,1,-f); lim=np.radians(74+0*fr+22*bk+6*(1-abs(f))-3*fr); v=lim*(i/nv)**.9; x,y,z=ax_*np.sin(v)*np.sin(a),ay_*np.cos(v),az_*np.sin(v)*f; 
        if z<0: z*=1.10+.05*np.cos(v)
        sx=x/ax_; gr=0
        for c0 in(0,.36,-.36,.70,-.70): gr=max(gr,1-abs(sx-c0*(1-.25*max(0,-z/az_)))/(.085))
        gr=np.clip(gr*2.2,0,1)*ss(.96,.80,i/nv)*ss(.05,.16,np.sin(v)*abs(f)+.10*(abs(sx)>.2)); gap=ss(.10,.05,abs(z/az_+.02)); gr*=1-gap; k_=1-.055*gr; P.append([x*k_,cy+y*k_,cz+z*k_]); g.append(gr)
for k in range(nu): p=P[nv*nu+k]; P.append([p[0]*.86,p[1]+.004,cz+(p[2]-cz)*.88]); g.append(1)
P=A(P);g=A(g); t=[]
for i in range(nv+1):
    for k in range(nu): a,b2=i*nu+k,i*nu+(k+1)%nu; t+=[[a,a+nu,b2],[b2,a+nu,b2+nu]]
t=A(t); n=vnorm(P,t); 
if (n[nu*8:nu*20]*(P[nu*8:nu*20]-[0,cy,cz])).sum()<0: t=t[:,[0,2,1]]
gg=g[t].mean(1)>.45; hm=M(); 
for sel,mid in((~gg,HELM),(gg,VENT)): u,inv=np.unique(t[sel],return_inverse=True); hm.add(P[u],inv.reshape(-1,3),mid,vnorm(P,t)[u])
# Brille
P=[];nx,ny=30,7
fz=H0[(np.abs(H0[:,1]-ey[1])<.012)&(np.abs(H0[:,0])<.02)][:,2].max()
for iy in range(ny):
    v=iy/(ny-1)
    for ix in range(nx): a=np.radians(-78+156*ix/(nx-1)); lo=-.024-.006*np.cos(3*a)*(abs(a)<1.2)+.012*(np.abs(a)/1.36)**2; hi_=.021-.004*(np.abs(a)/1.36)**2; P.append([(hx+.008)*np.sin(a),ey[1]+lo+(hi_-lo)*v,fz+.013-(.105)*(1-np.cos(a))-.004*abs(v-.5)*2])
P=A(P); t=A([[y*nx+x,y*nx+x+1,(y+1)*nx+x] for y in range(ny-1) for x in range(nx-1)]+[[y*nx+x+1,(y+1)*nx+x+1,(y+1)*nx+x] for y in range(ny-1) for x in range(nx-1)]); n=vnorm(P,t); t=t if n[len(P)//2][2]>0 else t[:,[0,2,1]]; hm.add(P,t,GLAS)
for s in(1,-1): hm.tube([[s*(hx+.004),ey[1]+.004,fz-.07],[s*(hx+.006),ey[1]+.006,fz-.15]],.003,BLACK,6)
for s in(1,-1): hm.tube(spline([[s*(hx-.0),cy-.01,cz+.03],[s*(hx-.006),ey[1]-.06,cz+.035],[s*.03,ey[1]-.125,cz+.05]],8),.0015,BLACK,4,ry=.006,cap=False); hm.tube(spline([[s*(hx-.0),cy-.02,cz-.05],[s*(hx+.001),ey[1]-.05,cz+.02],[s*(hx-.006),ey[1]-.065,cz+.035]],8),.0015,BLACK,4,ry=.006,cap=False)
P,N,m,t=hm.get(); Gh,Ph=r.G['head'],r.P['head']; P=(P-r.h['head'])@Gh.T+Ph; N=N@Gh.T; gear=(P,N,m,t)
FL=A([-1,1,-1])
def pack(P,N,m,t): # Ort int16 (1/18000 m), Normale int8 + Material
    P=P*FL;N=N*FL; pad=lambda b:b+b'\0'*((-len(b))%4); return pad(np.round(P*18000).astype('<i2').tobytes()),pad(np.concatenate([np.round(N*127).astype(np.int8).view(np.uint8),m[:,None].astype(np.uint8)],1).tobytes()),pad(t.astype('<u2').tobytes()),len(P),t.size
buf=b'';H={'unit':18000,'parts':{}}
for n,q in(('bike',b.get()),('wheel',w.get()),('crank',c_.get()),('pedal',pd.get()),('gear',gear)):
    p_,n_,t_,nv_,nt_=pack(*q); H['parts'][n]=[len(buf),len(buf)+len(p_),len(buf)+len(p_)+len(n_),nv_,nt_]; buf+=p_+n_+t_; print(n,nv_,nt_//3)
p0,n0,t0,nv_,nt_=pack(d['P0'],d['N0'],d['part'],d['tri']); p1,n1,_,_,_=pack(d['P1'],d['N1'],np.clip(d['arm']*60+60,0,255),d['tri'])
wq=np.round(d['w']*255).clip(0,255).astype(np.uint8); o=len(buf); H['body']=[o,o+len(p0),o+len(p0)+len(n0),o+len(p0)+len(n0)+len(p1),o+len(p0)+len(n0)+len(p1)+len(n1),o+len(p0)+len(n0)+len(p1)+len(n1)+len(wq)*4,nv_,nt_]; buf+=p0+n0+p1+n1+wq.tobytes()+t0; print('body',nv_,nt_//3)
fl=lambda q:[(-q[0]),q[1],-q[2]]
H['joints']={k:[fl(v) for v in j[k]] for k in('hip','knee','ankle','hipW')}; H['foot']=[j['footMin'],-j['toe']]; H['bb']=[0,.27,0]; H['rear']=[0,.342,.41]; H['front']=[0,.342,-.583]
h=json.dumps(H,separators=(',',':')).encode(); h+=b' '*((-len(h))%4); open('/home/claude/velotrainer/beta/geo/natur/fahrer.bin','wb').write(struct.pack('<I',len(h))+h+buf); print(len(buf)//1000,'kB')
