# elevation on the Malawi grid from the open terrarium tiles
import numpy as np,requests,io,math
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
W,S,E,N=32.6,-17.2,36.0,-9.3; R=1/240; w,h=816,1896; z=9; n=2**z
tx=lambda lon:(lon+180)/360*n
ty=lambda lat:(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n
X=range(int(tx(W)),int(tx(E))+1); Y=range(int(ty(N)),int(ty(S))+1)
s=requests.Session(); s.verify='/root/.ccr/ca-bundle.crt'
def g(a):
    r=s.get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{a[0]}/{a[1]}.png',timeout=30); r.raise_for_status()
    q=np.asarray(Image.open(io.BytesIO(r.content)).convert('RGB')).astype('f4'); return a,q[...,0]*256+q[...,1]+q[...,2]/256-32768
M=np.zeros((len(Y)*256,len(X)*256),'f4')
with ThreadPoolExecutor(12) as ex:
    for (x,y),q in ex.map(g,[(x,y) for x in X for y in Y]): M[(y-Y[0])*256:(y-Y[0]+1)*256,(x-X[0])*256:(x-X[0]+1)*256]=q
lon=W+(np.arange(w)+.5)*R; lat=N-(np.arange(h)+.5)*R
px=((lon+180)/360*n-X[0])*256; py=np.array([(ty(a)-Y[0])*256 for a in lat])
np.save('mw_dem.npy',M[np.clip(py.astype(int),0,M.shape[0]-1)][:,np.clip(px.astype(int),0,M.shape[1]-1)]); print(M.shape,M.min(),M.max())
