# people on the far shore of the lake are not in Malawi: drop land that hangs together with neither the mainland nor its islands
import numpy as np,gzip
from scipy.ndimage import label
P='/home/user/cph-wind/public/five/hours/grid.bin.gz'; b=gzip.open(P).read(); w,h=816,1896; n=w*h
q=np.frombuffer(b,'<u2',n).reshape(h,w).copy(); s=[np.frombuffer(b,'u1',n,n*(2+k)).reshape(h,w).copy() for k in range(3)]
L,k=label(s[0]>0,np.ones((3,3))); out=0
for i in range(1,k+1):
    m=L==i; y,x=np.nonzero(m); lon,lat=32.6+(x.mean()+.5)/240,-9.3-(y.mean()+.5)/240; p=q[m].sum()
    drop=lat>-13.55 and lon>33.95 and m.sum()<30000 and not(34.55<lon<34.8 and -12.2<lat<-11.95)
    if p>2000 or drop: print(i,m.sum(),round(lon,2),round(lat,2),p,'DROP' if drop else '')
    if drop: q[m]=0; out+=p; [a.__setitem__(m,0) for a in s]
print('dropped',out,'left',q.sum()); open(P,'wb').write(gzip.compress(q.tobytes()+b''.join(a.tobytes() for a in s),9))
