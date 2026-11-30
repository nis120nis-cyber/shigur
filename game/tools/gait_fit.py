import json, numpy as np
exec(open('gait.py').read().split("R=[r for r")[0])
R=[r for r in rows if r and r['vis']>0.6 and r['k']<=100]
t=np.array([r['k']/fps for r in R]); print('frames used',len(R))
def design(f,tt,H=3):
    cols=[np.ones_like(tt)]
    for h in range(1,H+1): cols+=[np.cos(2*np.pi*h*f*tt),np.sin(2*np.pi*h*f*tt)]
    return np.stack(cols,1)
def fit(y,f):
    A=design(f,t); c=np.linalg.lstsq(A,y,rcond=None)[0]; return c, float(np.mean((A@c-y)**2))
y=np.array([r['tL']-r['tR'] for r in R])
f=min((fit(y,f)[1],f) for f in np.arange(0.8,1.6,0.002))[1]
print('stride %.3f Hz (%.1f frames), cadence %.0f steps/min'%(f,fps/f,f*120))
C={k:fit(np.array([r[k] for r in R]),f) for k in ['tL','kL','tR','kR','uL','eL','uR','eR']}
for k,(c,m) in C.items(): print(k,'mse %.4f mean %.2f amp %.2f'%(m,c[0],np.hypot(c[1],c[2])))
def ev(c,p):
    s=c[0]
    for h in range(1,4): s+=c[2*h-1]*np.cos(2*np.pi*h*p)+c[2*h]*np.sin(2*np.pi*h*p)
    return s
# phase in cycles = f*t; symmetrize: leg(p) = mean(L(p), R(p+0.5))
dense=np.linspace(0,1,2000,endpoint=False)
leg=lambda a,b,p:(ev(C[a][0],p)+ev(C[b][0],p+0.5))/2
p0=dense[np.argmax(leg('tL','tR',dense))]
N=32; ph=p0+np.linspace(0,1,N,endpoint=False)
tab=dict(thigh=leg('tL','tR',ph),knee=leg('kL','kR',ph),arm=leg('uL','uR',ph),elbow=leg('eL','eR',ph))
# arms swing opposite to the same-side leg: check correlation sign
print('corr arm vs thigh %.2f'%np.corrcoef(tab['arm'],tab['thigh'])[0,1])
tab={k:[round(float(x),3) for x in v] for k,v in tab.items()}
json.dump({'source':'pose capture of a user-supplied running video (frames 0-100, side view)','strideHz':round(float(f),3),
  'note':'angles in radians, left side; right side = same curve half a cycle later. thigh/arm: + = forward of the torso axis; knee/elbow: + = flexion',
  'samples':N,**tab},open('gait.json','w'),indent=1)
for k,v in tab.items(): print('%-5s'%k,' '.join('%5.2f'%x for x in v[::2]))
