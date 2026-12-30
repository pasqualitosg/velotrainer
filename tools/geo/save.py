import glob,shutil,json,os
S='/tmp/claude-tool-results/53ceabda-5fa8-5f90-ad29-f3764dd4e0f3/'
A=dict(zip('jw3pgk bc9348 br66ud tkl7ds yexfl8 ujve15 tremh9 fhnms3 pdjo53 h0jdpb wow6mn zjo3t4 5djmdl lqoohw 1uqo9y bguy9v x3ntxy ky4urw nr1oag bj1h3h br5uo9 j5yuva tj1qu9 e4cywc thz89a u286kx 7yw3dk m2xge6 jjuum8 s8ft0j tvi8wj y3vmu7'.split(),
 [(729555,4779212),(728683,4778974),(729119,4778974),(729555,4778974),(726939,4778736),(727375,4778736),(727811,4778736),(728247,4778736),(728683,4778736),(729119,4778736),(726939,4778498),(727375,4778498),(727811,4778498),(728247,4778498),(728683,4778498),(726939,4778260),(726939,4778022),(726939,4777784),(726939,4777546),(726503,4777308),(726939,4777308),(726503,4777070),(726939,4777070),(726503,4776832),(726939,4776832),(726503,4776594),(726939,4776594),(726503,4776356),(726503,4776118),(726503,4775880),(726503,4775642),(726503,4775404)]))
B=dict(zip('i6h189 5gwtxm hoc6kx ud0rju gnef2k d9wxkt cxe47u'.split(),[(726536,4775357),(726245,4775198),(726536,4775198),(726245,4775039),(726536,4775039),(726245,4774880),(726245,4774721)]))
os.makedirs('o',exist_ok=True); idx=[]
for d,px,n in ((A,.3,'A'),(B,.2,'B')):
    for k,(x,y) in d.items():
        f=glob.glob(S+'*-'+k+'-*.jpg'); assert len(f)==1,(k,f); g=f'o/{n}_{x}_{y}.jpg'; shutil.copy(f[0],g); idx.append((g,x,y,px))
json.dump(idx,open('ortho.json','w')); print(len(idx))
