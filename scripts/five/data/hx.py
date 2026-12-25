import numpy as np,gzip,json,os,math,requests,io
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
OUT='/home/user/cph-wind/public/five/hours'; os.makedirs(OUT,exist_ok=True)
g=np.load('mw_grid.npz'); pop,land,blk=g['pop'],g['land'],g['blocked']; ok=land&~blk
f=lambda a,k:np.where(ok,np.clip(np.round(a*k),1,255),0).astype('u1')
# people on cells that cannot be walked move to the nearest walkable one
from scipy.ndimage import distance_transform_edt
i,j=distance_transform_edt(~ok,return_distances=False,return_indices=True); p=np.zeros_like(pop); np.add.at(p,(i,j),np.where(land,pop,0))
q=np.round(p).clip(0,65535).astype('<u2'); print('people',q.sum(),q.max(),p.sum())
open(OUT+'/grid.bin.gz','wb').write(gzip.compress(q.tobytes()+f(g['foot'],40).tobytes()+f(g['bike'],15).tobytes()+f(g['car'],3).tobytes(),9)); print(os.path.getsize(OUT+'/grid.bin.gz'))
json.dump([[h[0],h[1],h[2],h[3],h[4],h[5]] for h in json.load(open('hosp.json'))],open(OUT+'/hospitals.json','w'),ensure_ascii=False)
# relief picture, web mercator, zoom 9
W,S,E,N=31.6,-17.7,37.0,-8.8; z=9; n=2**z
tx=lambda lon:(lon+180)/360*n; ty=lambda lat:(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n
X=range(int(tx(W)),int(tx(E))+1); Y=range(int(ty(N)),int(ty(S))+1); s=requests.Session(); s.verify='/root/.ccr/ca-bundle.crt'
def get(a):
    r=s.get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{a[0]}/{a[1]}.png',timeout=30); r.raise_for_status(); t=np.asarray(Image.open(io.BytesIO(r.content)).convert('RGB')).astype('f4'); return a,t[...,0]*256+t[...,1]+t[...,2]/256-32768
M=np.zeros((len(Y)*256,len(X)*256),'f4')
with ThreadPoolExecutor(12) as ex:
    for (x,y),t in ex.map(get,[(x,y) for x in X for y in Y]): M[(y-Y[0])*256:(y-Y[0]+1)*256,(x-X[0])*256:(x-X[0]+1)*256]=t
np.save('mw_relief.npy',M); lon=lambda x:x/n*360-180; lat=lambda y:math.degrees(math.atan(math.sinh(math.pi*(1-2*y/n))))
b=[lon(X[0]),lat(Y[-1]+1),lon(X[-1]+1),lat(Y[0])]; json.dump(b,open('mw_relief.json','w')); print(M.shape,b,np.percentile(M,[0,1,50,99,100]))
