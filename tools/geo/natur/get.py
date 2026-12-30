import subprocess,re,sys,time,os,io
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
def sh(*a): return subprocess.run(a,capture_output=True,text=True).stdout
def fetch(repo,path,out):
    from urllib.parse import quote
    for br in ('HEAD',):
        r=subprocess.run(['curl','-sSL','-m','90','-o',out,'-w','%{http_code}',f'https://raw.githubusercontent.com/{repo}/{br}/{quote(path)}'],capture_output=True,text=True)
        if r.stdout.strip()=='200' and os.path.getsize(out)>20000: return True
    return False
def cand(q):
    L=[]
    for l in sh('gh','search','code',q,'--limit','40').splitlines():
        m=re.match(r'([\w.-]+/[\w.-]+):(.+?\.(?:jpg|jpeg|png|webp))(?:\.import|\.meta)?: ',l)
        if m and (m[1],m[2]) not in L: L.append((m[1],m[2]))
    return L
def get(name,kinds=('diff','nor_gl')):
    got={}
    for k in kinds:
        base=f'tex/{name}_{k}.jpg'
        if os.path.exists(base): got[k]=1; continue
        # gleiche Quelle wie das Farbbild zuerst versuchen
        C=[]
        if k!='diff' and name in SRC: r,p=SRC[name]; C+= [(r,p.replace('diff',k)),(r,p.replace('diff',k).replace('.jpg','.png'))]
        if not any(fetch_try(c,base) for c in C):
            time.sleep(6.5); C=cand(f'{name}_{k}'); C=[c for c in C if name+'_'+k in c[1]]; C.sort(key=lambda c:(0 if '_1k' in c[1] or '_2k' in c[1] else 1))
            for c in C[:6]:
                if fetch_try(c,base):
                    if k=='diff': SRC[name]=c
                    break
        got[k]=os.path.exists(base)
    print(name,got,SRC.get(name),flush=True)
SRC={}
def fetch_try(c,base):
    if not fetch(c[0],c[1],'tmp.bin'): return False
    try: im=Image.open('tmp.bin'); im.load()
    except Exception: return False
    if min(im.size)<500: return False
    im=im.convert('RGB'); 
    if max(im.size)>1024: im=im.resize((1024,int(1024*im.height/im.width)),Image.LANCZOS)
    im.save(base,quality=93); return True
if __name__=='__main__':
    for n in sys.argv[1:]: get(n)
