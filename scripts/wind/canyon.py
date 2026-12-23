# One endless street between two rows of houses, for several widths and wind angles. Usage in lbm.py.
import numpy as np,subprocess,math,sys
n=48
def run(W,ang,H=6):   # canyon axis along y (row index); W,H in cells of 2.5 m; block 12 cells wide
    B=12; per=B+W; m=n//per*per; g=np.zeros((n,m),np.uint8); x=np.arange(m)%per; g[:,x<B]=H; nm=f'c{W}_{ang}'; g.tofile(nm+'.geo'); t=math.radians(ang); ux,uy=.09*math.sin(t),.09*math.cos(t)
    subprocess.run(['./lbm',nm+'.geo',str(m),str(n),'48',f'{ux}',f'{uy}','8000','6000',nm+'.bin','0.02'],capture_output=True); a=np.fromfile(nm+'.bin',np.float32).reshape(5,48,n,m); st=x>=B; mid=(x>=B+max(1,W//2-2))&(x<per-max(1,W//2-2)) if W>4 else st
    U80=math.hypot(a[0,32].mean(),a[1,32].mean()); R=U80/1.274*.79; roof=a[3,H+1][:,x<B].mean(); f=lambda q: q[:,mid].mean()
    print('H/W %.2f angle to street %2d  roof/forecast %.2f | street, of roof: along %.2f across %.2f speed %.2f | of forecast speed %.2f'%(H/W,ang,roof/R,f(a[1,0])/roof,f(a[0,0])/roof,f(a[3,0])/roof,f(a[3,0])/R),flush=True)
for W in (6,12):
    for ang in (0,45,90): run(W,ang)
