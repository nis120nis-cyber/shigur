import json, numpy as np
W=json.load(open('world.json')); fps=24
def V(f,i): return np.array(f[i][:3])
rows=[]
for k,f in enumerate(W):
    if f is None: rows.append(None); continue
    hip=(V(f,23)+V(f,24))/2; sh=(V(f,11)+V(f,12))/2
    up=sh-hip; up/=np.linalg.norm(up)
    side=V(f,23)-V(f,24); side-=up*side.dot(up); side/=np.linalg.norm(side)
    fwd=np.cross(side,up)
    foot=(V(f,31)-V(f,29))+(V(f,32)-V(f,30))
    if foot.dot(fwd)<0: fwd=-fwd
    ang=lambda v: np.arctan2(v.dot(fwd), -v.dot(up))
    tL=ang(V(f,25)-V(f,23)); sL=ang(V(f,27)-V(f,25))
    tR=ang(V(f,26)-V(f,24)); sR=ang(V(f,28)-V(f,26))
    uL=ang(V(f,13)-V(f,11)); fL=ang(V(f,15)-V(f,13))
    uR=ang(V(f,14)-V(f,12)); fR=ang(V(f,16)-V(f,14))
    vis=min(f[i][3] for i in (23,24,25,26,27,28))
    rows.append(dict(k=k,tL=tL,kL=tL-sL,tR=tR,kR=tR-sR,uL=uL,eL=fL-uL,uR=uR,eR=fR-uR,vis=vis))
R=[r for r in rows if r and r['vis']>0.5]
t=np.array([r['k']/fps for r in R]); print('usable frames',len(R))
def fit(y,f,H=3):
    cols=[np.ones_like(t)]
    for h in range(1,H+1): cols+=[np.cos(2*np.pi*h*f*t),np.sin(2*np.pi*h*f*t)]
    A=np.stack(cols,1); c,res,*_=np.linalg.lstsq(A,y,rcond=None)
    return c, float(np.mean((A@c-y)**2))
y=np.array([r['tL']-r['tR'] for r in R])
best=min(((fit(y,f)[1],f) for f in np.arange(0.8,2.2,0.005)))
f=best[1]; print('stride freq %.3f Hz -> cadence %.0f steps/min, fit mse %.4f'%(f,f*120,best[0]))
out={'freq':f}
for key in ['tL','kL','tR','kR','uL','eL','uR','eR']:
    c,mse=fit(np.array([r[key] for r in R]),f); out[key]=c.tolist(); print(key,'mse %.4f'%mse, 'mean %.2f amp %.2f'%(c[0], np.hypot(c[1],c[2])))
# sample 32 points per cycle, phase 0 = left thigh most forward
ph=np.linspace(0,1,32,endpoint=False)
def ev(c,p):
    s=c[0]
    for h in range(1,4): s+=c[2*h-1]*np.cos(2*np.pi*h*p)+c[2*h]*np.sin(2*np.pi*h*p)
    return s
dense=np.linspace(0,1,1000,endpoint=False); p0=dense[np.argmax(ev(np.array(out['tL']),dense))]
tab={k:[round(float(ev(np.array(out[k]),p0+p)),3) for p in ph] for k in ['tL','kL','tR','kR','uL','eL','uR','eR']}
json.dump({'source':'pose capture of a user-supplied running video (Gemini), 240 frames','strideHz':round(f,3),'samples':32,**tab},open('gait.json','w'),indent=1)
for k,v in tab.items(): print(k, ' '.join('%5.2f'%x for x in v[::4]))
