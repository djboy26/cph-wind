# Street pieces in the simulated air against the wind over the roofs, by height-to-width ratio. Usage in lbm.py.
import json,math,sys,numpy as np
K=111320*math.cos(math.radians(55.679)); A=np.array([((s['lon']-12.575)*K,(55.679-s['lat'])*111320,s['bearingDeg'],s['segmentLengthM'],s['canyonH'],s['canyonW']) for s in json.load(open('data/raw/cph-segments.json'))])
def load(name,d=30):
    x,z,phi,dx,n=np.load(f'{name}_rot.npy'); n=int(n); a=np.fromfile(f'{name}.{d}.bin',np.float32).reshape(5,48,n,n); g=np.fromfile(f'{name}.geo',np.uint8).reshape(n,n); a[1]*=-1; return a,g,x,z,phi,dx,n
def pieces(name,d=30):
    a,g,cx,cz,phi,dx,n=load(name,d); s=n*dx/2; c,q=math.cos(phi),math.sin(phi); X=(A[:,0]-cx)*c+(A[:,1]-cz)*q+s; Z=-(A[:,0]-cx)*q+(A[:,1]-cz)*c+s; B=np.radians(A[:,2])-phi; st=g==0
    k=np.minimum(g.astype(int)+1,47); r=np.take_along_axis(a[3],k[None],0)[0]; t=(g*dx>=12)&(g*dx<=30); roof=r[t].mean(); U80=math.hypot(a[0,32].mean(),a[1,32].mean()); tw=np.array([math.sin(math.radians(d)),math.cos(math.radians(d))]); o=[]
    for i in np.where((X>25)&(X<2*s-25)&(Z>25)&(Z<2*s-25))[0]:
        b,L,H,W=B[i],A[i,3],A[i,4],A[i,5]; e=(math.sin(b),-math.cos(b)); p=(-e[1],e[0]); half=min(max(W/2-2,1.5),6) if W>0 else 4; al=np.arange(-min(L,30)/2,min(L,30)/2+.1,1.25)[:,None]; ac=np.arange(-half,half+.1,1.25)[None]
        I=((X[i]+al*e[0]+ac*p[0])/dx).astype(int).clip(0,n-1); J=((Z[i]+al*e[1]+ac*p[1])/dx).astype(int).clip(0,n-1); ok=st[J,I]
        if ok.mean()<.7: continue
        u,v,sp=(a[m,0][J,I][ok].mean()/roof for m in (0,1,3)); off=abs((math.degrees(b)+45)%90-45); o.append((off,H/W if W>0 else 0,W,tw[0]*math.sin(b)+tw[1]*math.cos(b),u*math.sin(b)+v*math.cos(b),u*math.cos(b)-v*math.sin(b),tw[0]*math.cos(b)-tw[1]*math.sin(b),sp,L))
    return np.array(o),roof/(U80/1.274),st,a,roof
if __name__=='__main__':
    T=[]
    for nm in sys.argv[1:]:
        o,ra,st,a,roof=pieces(nm); print(nm,'pieces',len(o),'above roofs / airport %.2f'%ra,'all open ground, speed / roof %.2f'%(a[3,0][st].mean()/roof)); T.append(np.column_stack([o,np.full(len(o),len(T))]))
    o=np.vstack(T); o=o[o[:,0]<8]
    for lo,hi in ((0,.1),(.1,.35),(.35,.6),(.6,.9),(.9,1.3),(1.3,4)):
        for nm,m in (('wind 30 deg',abs(o[:,3])>.75),('wind 60 deg',(abs(o[:,3])>.3)&(abs(o[:,3])<.65))):
            b=m&(o[:,1]>=lo)&(o[:,1]<hi); q=o[b]
            if len(q)>2: print('H/W %.1f-%.1f %s n %3d  along/(roof cos) %.2f (sd of pieces %.2f)  across/(roof sin) %.2f  speed/roof %.2f'%(lo,hi,nm,len(q),(q[:,4]*q[:,3]).sum()/(q[:,3]**2).sum(),(q[:,4]/q[:,3]).std(),(q[:,5]*q[:,6]).sum()/(q[:,6]**2).sum(),q[:,7].mean()))
