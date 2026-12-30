import sys; sys.path.insert(0,'/tmp/as')
from man import *
import struct,os
from PIL import Image
SC=.0928
BODY=13380
quads=np.array(F); tri=np.concatenate([quads[:,[0,1,2]],quads[:,[0,2,3]]])
def vnorm(P,T):
    n=np.zeros_like(P); f=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]])
    for k in range(3): np.add.at(n,T[:,k],f)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
nb=[[] for _ in range(BODY)]
for q in F:
    for k in range(4): nb[q[k]].append(q[(k+1)%4]); nb[q[(k+1)%4]].append(q[k])
nb=[np.array(sorted(set(a))) if a else np.array([i]) for i,a in enumerate(nb)]
def smooth(P,w,it,lam=.6):
    P=P.copy(); I=np.nonzero(w>0)[0]
    for _ in range(it):
        A=np.array([P[nb[i]].mean(0) for i in I]); P[I]+=(A-P[I])*(w[I,None]*lam)
    return P
ss=lambda a,b,x: (lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def make(sex='male',muscle=.35,tall=.25,style='rider'):
    X=person(sex,muscle,tall)*SC; J=joints(X); r=Rig(X); r.fk(); Rn=vnorm(X[:BODY],tri)
    legs={'thigh':['upperleg01','upperleg02'],'shin':['lowerleg01','lowerleg02'],'foot':['foot']}
    L={}; 
    for s in 'LR':
        for k,b in legs.items():
            n=[x+'.'+s for x in b]; n+= [x for x in order if x.startswith('toe') and x.endswith('.'+s)] if k=='foot' else []; L[k+s]=n
    legb=set(sum(L.values(),[]))
    # Haltung
    D=math.radians
    r.R['root']=rot([1,0,0],D(33)); r.fk(); hip=(r.head('upperleg01.L')+r.head('upperleg01.R'))/2; HIP=np.array([0,1.075,-.165]); r.root=HIP-hip; r.fk()
    for b,a in (('spine05',3),('spine04',5),('spine03',7),('spine02',6),('spine01',3)): r.world(b,rot([1,0,0],D(a)))
    for b,a in (('neck01',-9),('neck02',-11),('neck03',-11),('head',-14)): r.world(b,rot([1,0,0],D(a)))
    for s,sg in (('L',1),('R',-1)):
        r.world('clavicle.'+s,rot([0,1,0],D(-9*sg)))
        S=r.head('upperarm01.'+s); H=np.array([.205*sg,.962,.535]); a=np.linalg.norm(r.head('lowerarm01.'+s)-S); b=np.linalg.norm(r.head('wrist.'+s)-r.head('lowerarm01.'+s)); d=H-S; l=np.linalg.norm(d); l2=min(l,(a+b)*.982); d/=l; ca=(a*a+l2*l2-b*b)/(2*a*l2); po=np.array([.55*sg,-.75,-.25]); po-=d*(po@d); po/=np.linalg.norm(po); E=S+d*a*ca+po*a*math.sqrt(max(0,1-ca*ca))
        if s=='L': print(sex,'Arm',round(l,3),'max',round(a+b,3),'Schulter',S.round(3),'Ellbogen',E.round(3))
        r.world('upperarm01.'+s,between(r.head('lowerarm01.'+s)-S,E-S)); r.world('lowerarm01.'+s,between(r.head('wrist.'+s)-r.head('lowerarm01.'+s),H-r.head('lowerarm01.'+s)))
        ax=r.head('wrist.'+s)-r.head('lowerarm01.'+s); ax/=np.linalg.norm(ax)
        def upv(): v=r.head('finger2-1.'+s)-r.head('finger5-1.'+s); return v/np.linalg.norm(v)
        want=np.array([-.42*sg,.88,.1]); v=upv(); p=lambda v:(v-ax*(v@ax))/np.linalg.norm(v-ax*(v@ax)); an=math.atan2(np.cross(p(v),p(want))@ax,p(v)@p(want))
        r.world('lowerarm02.'+s,rot(ax,an*.55)); r.world('wrist.'+s,rot(ax,an*.45))
        hd=(r.head('finger3-1.'+s)-r.head('wrist.'+s)); r.world('wrist.'+s,between(hd,np.array([-.02*sg,-.02,1.])))
        for f in range(1,6):
            for k in range(1,4):
                b=f'finger{f}-{k}.{s}'; n=r.G[b]@r.plane(b); A=D({1:(18,22,18),2:(38,46,30),3:(52,60,36),4:(58,62,38),5:(58,60,38)}[f][k-1]); palm=(r.head('finger3-1.'+s)+r.head('wrist.'+s))/2; tip=f'finger{f}-3.{s}'; R0=r.R[b].copy(); best=None
                for q in(1,-1): r.R[b]=R0.copy(); r.fk(); r.world(b,rot(n,A*q)); e=np.linalg.norm(r.tail(tip)-palm); best=min(best,(e,q)) if best else (e,q)
                r.R[b]=R0; r.fk(); r.world(b,rot(n,A*best[1]))
    st,tw=r.skin(only=set(order)-legb); st=st[:BODY]; tw=tw[:BODY]; _,ta=r.skin(); ta=np.maximum(ta[:BODY],1e-6)
    G=[]
    for s in 'LR':
        for k in('thigh','shin','foot'):
            w=np.zeros(len(X)); 
            for b in L[k+s]:
                for i,q in W.get(b,[]): w[i]+=q
            G.append(w[:BODY]/ta)
    G=np.array(G); w0=tw/ta; side=(X[:BODY,0]<0).astype(np.uint8)
    rest=X[:BODY].copy()
    # Rumpfpunkte ohne Beinanteil: feste Lage; Punkte nur am Bein: feste Lage egal
    P0=np.where(tw[:,None]>1e-4,st/np.maximum(tw,1e-4)[:,None],0)
    # Oberteil etwas weiter als die Haut, Schuh aus dem Fuss: Zehen glätten
    ya=J['l-ankle'][1] if 'l-ankle' in J else r.h['foot.L'][1]; foot=ss(ya-.005,ya-.05,rest[:,1]); 
    R2=smooth(rest,foot*ss(.02,.09,rest[:,2]-r.h['foot.L'][2]+.02)*1.0,26,.55); R2=smooth(R2,foot*.9,5,.5); n2=vnorm(R2,tri); R2+=n2*(foot*.0085)[:,None]; ymin=R2[:,1].min(); R2[:,1]=np.where(foot>.6,np.maximum(R2[:,1],ymin+.006),R2[:,1])
    # Bereiche: 0 Rumpf/Bein, 1 Arm, 2 Kopf, 3 Hand
    part=np.zeros(BODY,np.uint8)
    def wt(p): 
        w=np.zeros(len(X)); 
        for b,q in W.items():
            if re.match(p,b): 
                for i,z in q: w[i]+=z
        return w[:BODY]
    wa=wt(r'(upperarm|lowerarm|shoulder)'); wh=wt(r'(wrist|finger|metac)'); wk=wt(r'(head|neck0[23]|jaw|eye|oris|orb|lev|risor|temp|spec|ocu|tong)')
    part[wa>.5]=1; part[wh>.5]=3; part[(wk>.5)]=2
    a0,a1=r.h['upperarm01.L'],r.h['lowerarm01.L']; dd=(a1-a0)/np.linalg.norm(a1-a0); al=np.abs(rest)*[1,0,0]+rest*[0,1,1]; tarm=(al-a0)@dd/np.linalg.norm(a1-a0)   # Lage am Arm, 1 = Ellbogen
    ja=(ss(.70,.60,tarm)*(wa>.02)+(1-(wa>.02)))*(wk<.4); jt=ja*ss(.13,.17,rest[:,1])*(1-ss(.735,.755,rest[:,1])); N0=vnorm(P0,tri); off=jt*.0045+.002*ss(-.12,-.09,rest[:,1])*(1-ss(.13,.17,rest[:,1])); P0+=N0*off[:,None]; R2+=Rn*(off*(foot<.01))[:,None]
    # Kleidung: Bauch- und Rückenpartie glätten (Trikot liegt nicht wie Haut an)
    cl=jt*(1-ss(.0,.35,wa)); P0=smooth(P0,cl,7,.5); N0=vnorm(P0,tri); N1=vnorm(R2,tri)
    dat=dict(P0=P0,N0=N0,P1=R2,N1=N1,w=np.stack([G[0]+G[3],G[1]+G[4],G[2]+G[5],w0],1),side=side,part=part,arm=np.clip(tarm,-1,3),tri=tri)
    jn=dict(hip=[r.h['upperleg01.L'].tolist(),r.h['upperleg01.R'].tolist()],knee=[r.h['lowerleg01.L'].tolist(),r.h['lowerleg01.R'].tolist()],ankle=[r.h['foot.L'].tolist(),r.h['foot.R'].tolist()],hipW=[r.head('upperleg01.L').tolist(),r.head('upperleg01.R').tolist()],footMin=float(ymin),toe=float(R2[foot>.9][:,2].max()))
    hd=dict(eye=((r.tail('eye.L') if 'eye.L' in r.P else r.head('head'))).tolist()); 
    hv=P0[(part==2)&(P0[:,1]>r.head('head')[1]+.02)]
    return dat,jn,hv,r
if __name__=='__main__':
    d,j,hv,r=make(); print(j); print('Kopf',hv.min(0).round(3),hv.max(0).round(3)); np.savez('body.npz',**d); json.dump(j,open('body.json','w'))
    # Sofortbild als Punktwolke
    import cv2
    im=np.full((900,1500,3),235,np.uint8); P=d['P0']; w=d['w'][:,3]>.5
    for k,(a,ox) in enumerate(((2,350),(0,1100))):
        q=np.stack([P[w][:,a]*600*(1 if k==0 else 1)+ox,880-P[w][:,1]*520],1).astype(int); c=(d['N0'][w]@np.array([.4,.7,.5])*.5+.5)*200; 
        for (x,y),v in zip(q,c): cv2.circle(im,(x,y),2,(int(v),int(v*.8),int(v*.6)),-1)
    cv2.imwrite('body.jpg',im)
