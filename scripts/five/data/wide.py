import numpy as np,math,requests,io,json
from PIL import Image
from scipy.ndimage import gaussian_filter,uniform_filter,label
from concurrent.futures import ThreadPoolExecutor
O='/home/user/cph-wind/public/five/hours'; z=7;n=128
tx=lambda lon:(lon+180)/360*n; ty=lambda lat:(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n
X=range(int(tx(20)),int(tx(46))+1);Y=range(int(ty(-3)),int(ty(-24))+1);s=requests.Session();s.verify='/root/.ccr/ca-bundle.crt'
def get(a):
    r=s.get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{a[0]}/{a[1]}.png',timeout=30);r.raise_for_status();t=np.asarray(Image.open(io.BytesIO(r.content)).convert('RGB')).astype('f4');return a,t[...,0]*256+t[...,1]+t[...,2]/256-32768
M=np.zeros((len(Y)*256,len(X)*256),'f4')
with ThreadPoolExecutor(12) as ex:
    for (x,y),t in ex.map(get,[(x,y) for x in X for y in Y]): M[(y-Y[0])*256:(y-Y[0]+1)*256,(x-X[0])*256:(x-X[0]+1)*256]=t
rg=uniform_filter(M*M,5)-uniform_filter(M,5)**2; flat=(rg<.6)&(M>0); L,k=label(flat); c=np.bincount(L.ravel()); keep=c>600; keep[0]=False; wm=keep[L]; wm=gaussian_filter(wm.astype('f4'),2)>.35; wm|=M<=0
M=np.clip(M,0,4000); m=gaussian_filter(M,.7); px=156543*math.cos(math.radians(13.3))/n; gy,gx=np.gradient(m,px)
def light(az,alt,ex):
    a,e=math.radians(az),math.radians(alt);nx,ny,nz=-gx*ex,-gy*ex,1;l=np.sqrt(nx*nx+ny*ny+1);return np.clip((nx*math.sin(a)*math.cos(e)-ny*math.cos(a)*math.cos(e)+math.sin(e))/l,0,1)
s=.62*light(315,42,14)+.22*light(270,50,14)+.16*light(0,55,14);s/=np.median(s)
col=np.array([211,215,203],'f4')*np.clip(s,.45,1.22)[...,None]; out=np.array([232,234,232],'f4'); c=out*.62+col*.38
wc=np.array([92,128,146],'f4'); c=np.where(wm[...,None],wc*.62+out*.38,c)
Image.fromarray(np.clip(c,0,255).astype('u1')).save(O+'/around.webp',quality=74)
lat=lambda y:math.degrees(math.atan(math.sinh(math.pi*(1-2*y/n)))); b=[X[0]/n*360-180,lat(Y[-1]+1),(X[-1]+1)/n*360-180,lat(Y[0])]
j=json.load(open(O+'/map.json')); j['around']=b; json.dump(j,open(O+'/map.json','w'),separators=(',',':'))
# soft edges on the detailed picture
p=Image.open(O+'/relief.webp').convert('RGB'); w,h=p.size; f=lambda n,e:np.clip(np.minimum(np.arange(n),n-1-np.arange(n))/e,0,1); a=np.minimum.outer(f(h,220),f(w,220)); a=a*a*(3-2*a)
p.putalpha(Image.fromarray((a*255).astype('u1'))); p.save(O+'/relief.webp',quality=82)
import os; print(M.shape,b,os.path.getsize(O+'/around.webp'),os.path.getsize(O+'/relief.webp')); Image.open(O+'/around.webp').resize((900,int(900*M.shape[0]/M.shape[1]))).save('p.png')
