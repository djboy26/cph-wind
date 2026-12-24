# The houses round a place from the laser scan, turned so the streets follow the grid. Usage in lbm.py.
import sys,numpy as np,math,cv2
lat,lon,name,phi=float(sys.argv[1]),float(sys.argv[2]),sys.argv[3],math.radians(float(sys.argv[4])); n=192; dx=2.5; G=sys.argv[5]+'/'; D=np.load(G+'ndsm.npy').astype(np.float32)/5; H=(np.load(G+'house.npy')>0); K=111320*math.cos(math.radians(55.679)); x=(lon-12.575)*K; z=(55.679-lat)*111320
d=np.where(H,D,0); d=np.where(d>2,d,0); s=int(n*dx); c,q=math.cos(phi),math.sin(phi)
M=np.array([[c,-q,x+3200-s/2*(c-q)],[q,c,z+3840-s/2*(q+c)]],np.float32)   # out(x',z') -> in
d=cv2.warpAffine(d,M,(s,s),flags=cv2.INTER_NEAREST|cv2.WARP_INVERSE_MAP)
i=((np.arange(s)+.5)/dx).astype(int).clip(0,n-1); S,A,C=(np.zeros((n,n)) for _ in range(3)); ix=(i[:,None],i[None,:]); np.add.at(S,ix,d); np.add.at(A,ix,d>0); np.add.at(C,ix,1)
h=np.where(A/C>.5,S/np.maximum(A,1),0); g=np.round(h/dx).clip(0,40).astype(np.uint8); g.tofile(name+'.geo'); np.save(name+'_rot.npy',np.array([x,z,phi,dx,n])); b=g>0; print(name,'built',round(b.mean(),3),'mean h',round((g[b]*dx).mean(),1),'max',g.max()*dx)
