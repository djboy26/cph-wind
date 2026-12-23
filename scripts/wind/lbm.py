#!/usr/bin/env python3
"""Air flowing through real streets: writes lbm.c, a small lattice-Boltzmann large-eddy solver (D3Q19,
regularised collision, Smagorinsky), to check the street formula in src/math against physics.

    python scripts/wind/lbm.py && gcc -O3 -march=native -ffast-math -fopenmp lbm.c -o lbm -lm
    python scripts/wind/geom.py 55.6990 12.5538 jagt 38.9 <geo dir>      # houses from the laser scan, streets lined up with the grid
    ./lbm jagt.geo 192 192 48 0.045 -0.078 4000 5000 jagt.30.bin 0.02
    python scripts/wind/compare.py jagt                                  # street pieces against the formula
    python scripts/wind/canyon.py                                        # one endless street at a time

Cells are 2.5 m. The box repeats sideways; the top sixth is pushed to the wanted wind. Air slides along
walls, roofs and ground and loses speed to their roughness. Two traps found on the way, both of which
made narrow streets far too calm: walls that hold the air still (at this cell size they choke a street),
and streets that run obliquely to the grid, whose walls turn into stairs. So line the grid up with the
streets, and check canyon.py first: at H/W 1 the wind along the street should be 0.25 to 0.35 of the
wind over the roofs.
"""
C=[(0,0,0)]+[c for c in ((x,y,z) for x in(-1,0,1) for y in(-1,0,1) for z in(-1,0,1)) if 1<=abs(c[0])+abs(c[1])+abs(c[2])<=2]
W=[{0:1/3,1:1/18,2:1/36}[sum(map(abs,c))] for c in C]; opp=[C.index(tuple(-a for a in c)) for c in C]; mir=[C.index((c[0],c[1],-c[2])) for c in C]
s=lambda k,v: f"{'+' if k>0 else '-'}{v}" if k else ""
o=[]; p=o.append
p('''#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <omp.h>
#define Q 19
static int NX,NY,NZ,SX; static float *f0,*f1,*sol; static double *U,*V,*Wm,*SP,*UU;
#define ID(x,y,z) ((size_t)(((size_t)(z)*NY+(y))*SX+(x)+8))
int main(int a,char**v){ // geom nx ny nz utop_x utop_y spin avg out z0cells
 NX=atoi(v[2]);NY=atoi(v[3]);NZ=atoi(v[4]);float utx=atof(v[5]),uty=atof(v[6]);int spin=atoi(v[7]),avg=atoi(v[8]);float z0=atof(v[10]);SX=(NX+16+15)/16*16;size_t N=(size_t)SX*NY*NZ;
 f0=aligned_alloc(64,N*Q*4);f1=aligned_alloc(64,N*Q*4);sol=aligned_alloc(64,N*4);U=calloc(N,8);V=calloc(N,8);Wm=calloc(N,8);SP=calloc(N,8);UU=calloc(N,8);memset(sol,0,N*4);
 FILE*fp=fopen(v[1],"rb");unsigned char*g=malloc((size_t)NX*NY);if(fread(g,1,(size_t)NX*NY,fp)!=(size_t)NX*NY)return 1;fclose(fp);
 for(int z=0;z<NZ;z++)for(int y=0;y<NY;y++){for(int x=0;x<NX;x++)sol[ID(x,y,z)]=z<g[y*NX+x];sol[ID(-1,y,z)]=sol[ID(NX-1,y,z)];sol[ID(NX,y,z)]=sol[ID(0,y,z)];}''')
p(' static const float w[Q]={'+','.join(f'{x:.9f}f' for x in W)+'};static const int cx[Q]={'+','.join(str(c[0]) for c in C)+'},cy[Q]={'+','.join(str(c[1]) for c in C)+'},cz[Q]={'+','.join(str(c[2]) for c in C)+'};')
p(''' size_t*rs=malloc(((size_t)NZ*NY+1)*8),cap=1<<22,np_=0;unsigned char*pq=malloc(cap);unsigned short*px=malloc(cap*2);size_t*ps=malloc(cap*8);
 static const int op[Q]={'''+','.join(map(str,opp))+'''};
 #define SO(X,Y,Z) ((Z)<0?0:((Z)>=NZ?0:sol[ID(((X)+NX)%NX,((Y)+NY)%NY,Z)]>0))
 for(int z=0;z<NZ;z++)for(int y=0;y<NY;y++){rs[(size_t)z*NY+y]=np_;for(int x=0;x<NX;x++){if(SO(x,y,z))continue;for(int q=1;q<Q;q++){int X=x-cx[q],Y=y-cy[q],Z=z-cz[q],mz=0;if(Z<0||Z>=NZ){Z=z;mz=1;}if(!SO(X,Y,Z))continue;
  size_t src=op[q]*N+ID(x,y,z);int nz_=(cx[q]!=0)+(cy[q]!=0)+(cz[q]!=0);
  if(nz_==2&&!mz){int d[2],m=0;for(int e=0;e<3;e++)if((e==0?cx[q]:e==1?cy[q]:cz[q]))d[m++]=e;int c[3]={cx[q],cy[q],cz[q]},s2[2];for(int e=0;e<2;e++){int P[3]={x,y,z};P[d[e]]-=c[d[e]];s2[e]=SO(P[0],P[1],P[2]);}
   if(s2[0]!=s2[1]){int nrm=s2[0]?d[0]:d[1],tan=s2[0]?d[1]:d[0];int P[3]={x,y,z};P[tan]-=c[tan];c[nrm]=-c[nrm];int k=0;for(;k<Q;k++)if(cx[k]==c[0]&&cy[k]==c[1]&&cz[k]==c[2])break;src=k*N+ID((P[0]+NX)%NX,(P[1]+NY)%NY,P[2]);}}
  if(np_==cap){cap*=2;pq=realloc(pq,cap);px=realloc(px,cap*2);ps=realloc(ps,cap*8);}pq[np_]=q;px[np_]=x;ps[np_++]=src;}}}
 rs[(size_t)NZ*NY]=np_;printf("wall links %zu\\n",np_);''')
p(''' unsigned r=12345;for(int z=0;z<NZ;z++){float hz=(z+.5f)*2.5f;float pz=hz<15?.10f+.10f*hz/15:.20f+.80f*logf((hz-9)/6)/logf((NZ*2.5f-9)/6);for(int y=0;y<NY;y++)for(int x=0;x<NX;x++){size_t i=ID(x,y,z);int s=z<g[y*NX+x];r=r*1103515245u+12345u;float e=((r>>16)&1023)/1023.f-.5f;r=r*1103515245u+12345u;float e2=((r>>16)&1023)/1023.f-.5f;float ux=s?0:utx*pz*(1+.3f*e)+.01f*e2,uy=s?0:uty*pz*(1+.3f*e2)+.01f*e;for(int q=0;q<Q;q++){float cu=3*(cx[q]*ux+cy[q]*uy);f0[q*N+i]=w[q]*(1+cu+.5f*cu*cu-1.5f*(ux*ux+uy*uy));}}}
 float nu=2e-4f,t0=.5f+3*nu,Cs2=.14f*.14f;float k=.4f/logf(.5f/z0),Cd=k*k;int zt=NZ*5/6;static float ax[512],ay[512];
 double tm=omp_get_wtime();int ns=0;
 for(int t=0;t<spin+avg;t++){
  int smp=t>=spin&&t%5==0;if(smp)ns++;double lx[512]={0},ly[512]={0};
  #pragma omp parallel for schedule(static) collapse(2)
  for(int q=0;q<Q;q++)for(int z=0;z<NZ;z++)for(int y=0;y<NY;y++){float*p=f0+q*N;p[ID(-1,y,z)]=p[ID(NX-1,y,z)];p[ID(NX,y,z)]=p[ID(0,y,z)];}
  #pragma omp parallel for schedule(static) reduction(+:lx[:512],ly[:512])
  for(int z=0;z<NZ;z++){float FX=ax[z],FY=ay[z];for(int y=0;y<NY;y++){int yp=(y+1)%NY,ym=(y+NY-1)%NY;size_t o=ID(0,y,z);static __thread float bf[19][2048] __attribute__((aligned(64)));const float*restrict xm=sol+ID(-1,y,z),*restrict xp=sol+ID(1,y,z),*restrict yM=sol+ID(0,ym,z),*restrict yP=sol+ID(0,yp,z),*restrict zM=sol+(z?ID(0,y,z-1):o);float G=z?1:0;''')
for q,c in enumerate(C):
    y={0:'y',1:'ym',-1:'yp'}[c[1]]
    if c[2]==0: src=f'f0+{q}*N+ID({-c[0]},{y},z)'
    else: src=f"({'z==0' if c[2]>0 else 'z==NZ-1'})?f0+{mir[q]}*N+ID({-c[0]},{y},z):f0+{q}*N+ID({-c[0]},{y},{'z-1' if c[2]>0 else 'z+1'})"
    p(f'   const float*p{q}={src};float*restrict n{q}=f1+{q}*N+o;')
p('   size_t r0=rs[(size_t)z*NY+y],r1=rs[(size_t)z*NY+y+1];if(r1>r0){'+''.join(f'memcpy(bf[{q}],p{q},NX*4);p{q}=bf[{q}];' for q in range(19))+'for(size_t k=r0;k<r1;k++)bf[pq[k]][px[k]]=f0[ps[k]];}')
p('   const float*restrict S=sol+o;float tx=0,ty=0;double*restrict Ur=U+o,*restrict Vr=V+o,*restrict Wr=Wm+o,*restrict Sr=SP+o,*restrict Tr=UU+o;static __thread float bf_[1];static __thread float bu[2048],bv[2048],bw[2048];')
p('   #pragma omp simd reduction(+:tx,ty)\n   for(int x=0;x<NX;x++){float fl=1-S[x];')
p('    float f_0=p0[x];'+''.join(f'float f_{q}=p{q}[x];' for q in range(1,19)))
p('    float rho='+'+'.join(f'f_{q}' for q in range(19))+',ir=1/rho;')
for d,n in enumerate(('jx','jy','jz')): p(f'    float {n}='+''.join(s(c[d],f'f_{q}') for q,c in enumerate(C))+';')
p('    float ux=jx*ir,uy=jy*ir,uz=jz*ir,nX=xm[x]+xp[x],nY=yM[x]+yP[x],nZ=G*zM[x]+(1-G);float um=Cd*nZ*sqrtf(ux*ux+uy*uy),vx=Cd*nX*sqrtf(uy*uy+uz*uz),vy=Cd*nY*sqrtf(ux*ux+uz*uz);float fx=FX-(um+vy)*ux,fy=FY-(um+vx)*uy,fz=-(vx+vy)*uz;ux+=.5f*fx;uy+=.5f*fy;uz+=.5f*fz;float u2=1.5f*(ux*ux+uy*uy+uz*uz);')
for q,c in enumerate(C):
    cu=''.join(s(c[d],n) for d,n in enumerate(('ux','uy','uz'))) or '0'
    p(f'    float c{q}=3*({cu}),e{q}={W[q]:.9f}f*rho*(1+c{q}+.5f*c{q}*c{q}-u2),d{q}=f_{q}-e{q};')
for A,B,n in ((0,0,'xx'),(1,1,'yy'),(2,2,'zz'),(0,1,'xy'),(0,2,'xz'),(1,2,'yz')): p(f'    float P{n}='+''.join(s(c[A]*c[B],f'd{q}') for q,c in enumerate(C))+';')
p('    float PP=sqrtf(Pxx*Pxx+Pyy*Pyy+Pzz*Pzz+2*(Pxy*Pxy+Pxz*Pxz+Pyz*Pyz)),tau=.5f*(t0+sqrtf(t0*t0+18*1.41421356f*Cs2*PP*ir)),om=1-1/tau,tr=(Pxx+Pyy+Pzz)*.33333333f,gf=1-.5f/tau;')
for q,c in enumerate(C):
    t=''.join(s(c[A]*c[B]*1,f'{"2*" if A!=B else ""}P{n}') for A,B,n in ((0,0,'xx'),(1,1,'yy'),(2,2,'zz'),(0,1,'xy'),(0,2,'xz'),(1,2,'yz')))
    fc=''.join(s(c[d],n) for d,n in ((0,'fx'),(1,'fy'),(2,'fz'))) or '0'
    p(f'    n{q}[x]=fl*(e{q}+om*{4.5*W[q]:.9f}f*({t}-tr)+gf*{W[q]:.9f}f*rho*(3*({fc}-ux*fx-uy*fy-uz*fz)+3*c{q}*({fc})))+S[x]*{W[q]:.9f}f;')
p('    tx+=ux*fl;ty+=uy*fl;bu[x]=ux*fl;bv[x]=uy*fl;bw[x]=uz*fl;}')
p('''   lx[z]+=tx;ly[z]+=ty;
   if(smp)for(int x=0;x<NX;x++){double h=bu[x]*(double)bu[x]+bv[x]*(double)bv[x];Ur[x]+=bu[x];Vr[x]+=bv[x];Wr[x]+=bw[x];Sr[x]+=sqrt(h);Tr[x]+=h+bw[x]*(double)bw[x];}
  }}
  for(int z=zt;z<NZ;z++){ax[z]=.02f*(utx-lx[z]/(NX*NY));ay[z]=.02f*(uty-ly[z]/(NX*NY));}
  float*q=f0;f0=f1;f1=q;
  if(t%2000==0){double m=hypot(lx[8],ly[8])/(NX*NY);printf("t %d  U(8)/U %.3f  U(24)/U %.3f  U(top) %.4f  %.1f MLUPS\\n",t,m/hypot(utx,uty),hypot(lx[24],ly[24])/(NX*NY)/hypot(utx,uty),hypot(lx[NZ-1],ly[NZ-1])/(NX*NY),(t+1)*(double)NX*NY*NZ/1e6/(omp_get_wtime()-tm));fflush(stdout);if(!(m<1)){printf("BLEW UP\\n");return 2;}}
 }
 fp=fopen(v[9],"wb");double*A[5]={U,V,Wm,SP,UU};float*o=malloc(NX*4);for(int c=0;c<5;c++)for(int z=0;z<NZ;z++)for(int y=0;y<NY;y++){for(int x=0;x<NX;x++)o[x]=A[c][ID(x,y,z)]/ns;fwrite(o,4,NX,fp);}fclose(fp);
 double sx=0;for(int z=zt;z<NZ;z++)sx+=hypot(ax[z],ay[z]);printf("DONE stress %.3e  ustar/Utop %.4f\\n",sx,sqrt(sx)/hypot(utx,uty));return 0;}''')
open('lbm.c','w').write('\n'.join(o))
