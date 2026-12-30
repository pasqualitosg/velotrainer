import base64,json,struct,io,numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
import cv2
at='data:image/png;base64,'+base64.b64encode(open('../leaf_atlas.png','rb').read()).decode()
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']); g=b.new_page()
    g.on('console',lambda m:print('LOG',m.text[:400]) if m.type in('error','log') else None); g.set_content('<p>'); g.add_script_tag(path='lab.out.js'); d=g.evaluate(open('bake.js').read(),at); b.close()
OUT='/home/claude/velotrainer/beta/geo/natur/'; import os; os.makedirs(OUT,exist_ok=True)
def im(u): return Image.open(io.BytesIO(base64.b64decode(u.split(',')[1]))).convert('RGBA')
def bleed(a):
    a=np.asarray(a).astype(np.float32); al=a[...,3:]/255
    for s in (1.5,4,12):
        n=cv2.GaussianBlur(a[...,:3]*(a[...,3:]>0),(0,0),s); w=cv2.GaussianBlur((a[...,3]>0).astype(np.float32),(0,0),s)[...,None]; k=(a[...,:3].sum(2,keepdims=True)<1)&(w>.01); a[...,:3]=np.where(k,n/np.maximum(w,.01),a[...,:3])
    return Image.fromarray(np.clip(a,0,255).astype(np.uint8))
A=bleed(im(d['alb'])); A.save(OUT+'baum_fern.webp',quality=82,method=6,exact=True); N=im(d['nor']); n=bleed(N).convert('RGB'); n.save(OUT+'baum_fern_n.webp',quality=80,method=6)
Image.open('../leaf_atlas.png').save(OUT+'laub.webp',quality=84,method=6,exact=True)
hd=[];buf=b''
for t in d['trees']:
    e=dict(n=t['n'],R=round(t['R'],3),h=round(t['h'],3),hw=round(t['hw'],3),ht=round(t['ht'],3),L=[])
    for L in t['L']:
        P=np.array(L['pos']).reshape(-1,3)/[t['R'],t['h'],t['R']]; nv=len(P); ix=np.array(L['idx'],np.uint16); assert nv<65536
        while len(buf)%4: buf+=b'\0'
        o=len(buf); buf+=np.clip(np.round(P*8000),-32767,32767).astype('<i2').tobytes(); buf+=b'\0'*((-len(buf))%4); buf+=np.round(np.array(L['uv'])*(65535 if 0 else 1)*4096).clip(-32767,32767).astype('<i2').tobytes(); buf+=np.concatenate([np.round(np.array(L['nor']).reshape(-1,3)*127).astype(np.int8).view(np.uint8),np.round(np.array(L['ao'])*110).clip(0,127).astype(np.uint8)[:,None]],1).tobytes(); buf+=np.array(L['fl'],np.uint8).tobytes(); buf+=b'\0'*((-len(buf))%4); buf+=ix.astype('<u2').tobytes()
        e['L'].append([o,nv,len(ix)])
    hd.append(e); print(e['n'],e['R'],e['h'],[ (l[1],l[2]//3) for l in e['L']])
h=json.dumps(hd,separators=(',',':')).encode(); h+=b' '*((-len(h))%4); open(OUT+'baum.bin','wb').write(struct.pack('<I',len(h))+h+buf)
print({f:os.path.getsize(OUT+f)//1000 for f in os.listdir(OUT)})
v=Image.new('RGB',A.size,(130,160,200)); v.paste(A,(0,0),A); v.save('/tmp/as/fern.jpg',quality=85)
