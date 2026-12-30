import numpy as np, json, re, math
sk=json.load(open('mh_default.mhskel')); W=json.load(open('mh_default_weights.mhw'))['weights']
V=[];F=[];g=None
for l in open('mh_base.obj'):
    if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
    elif l.startswith('g '): g=l.split()[1]
    elif l.startswith('f ') and g=='body': F.append([int(t.split('/')[0])-1 for t in l.split()[1:]])
V=np.array(V)
def target(n,k):
    for l in open(f'mh_{n}.target'):
        if l[0]=='#' or not l.strip(): continue
        a=l.split(); V[int(a[0])]+=k*np.array([float(x) for x in a[1:4]])
def person(sex='male',muscle=.35,tall=.25):
    global V; V0=V.copy(); target(f'caucasian-{sex}-young',1)
    if sex=='male': target('universal-male-young-maxmuscle-averageweight',muscle); target('male-young-averagemuscle-averageweight-maxheight',tall)
    r=V; V=V0; return r
def joints(X): return {k:X[i].mean(0) for k,i in sk['joints'].items()}
def rot(ax,a):
    ax=np.array(ax,float); ax/=np.linalg.norm(ax); K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]); return np.eye(3)+math.sin(a)*K+(1-math.cos(a))*K@K
def between(a,b):
    a=a/np.linalg.norm(a); b=b/np.linalg.norm(b); c=np.cross(a,b); s=np.linalg.norm(c); return np.eye(3) if s<1e-8 else rot(c,math.atan2(s,a@b))
order=[]; 
def visit(b):
    order.append(b); [visit(k) for k,v in sk['bones'].items() if v['parent']==b]
visit('root')
class Rig:
    def __init__(s,X):
        s.X=X; J=joints(X); s.h={b:J[sk['bones'][b]['head']] for b in order}; s.t={b:J[sk['bones'][b]['tail']] for b in order}; s.J=J; s.R={b:np.eye(3) for b in order}; s.root=np.zeros(3)
    def fk(s):
        s.G={}; s.P={}
        for b in order:
            p=sk['bones'][b]['parent']
            if p is None: s.G[b]=s.R[b]; s.P[b]=s.h[b]+s.root
            else: s.G[b]=s.G[p]@s.R[b]; s.P[b]=s.P[p]+s.G[p]@(s.h[b]-s.h[p])
    def head(s,b): return s.P[b]
    def tail(s,b): return s.P[b]+s.G[b]@(s.t[b]-s.h[b])
    def world(s,b,M): # zusätzliche Drehung in Weltachsen
        p=sk['bones'][b]['parent']; G=s.G[p] if p else np.eye(3); s.R[b]=G.T@M@G@s.R[b]; s.fk()
    def plane(s,b):
        pl=sk['planes'][sk['bones'][b]['rotation_plane']]; a,c,d=[s.J[k] for k in pl]; n=np.cross(c-a,d-c); return n/np.linalg.norm(n)
    def skin(s,only=None,rest=None):
        out=np.zeros_like(s.X); tot=np.zeros(len(s.X))
        for b,L in W.items():
            if b not in s.P or (only and b not in only): continue
            i=np.array([q[0] for q in L]); w=np.array([q[1] for q in L]); out[i]+=w[:,None]*((s.X[i]-s.h[b])@s.G[b].T+s.P[b]); tot[i]+=w
        return out,tot
