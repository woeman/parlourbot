import os
import sys,subprocess,numpy as np, json
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from key import key
from PIL import Image
import os; S=os.environ.get("PODRICK_SRC","./Podrick vids/")
NM={1:'1',2:'2.',3:'3',4:'4',5:'5',6:'6',7:'7',8:'8'}
def frame(i,n):
    raw=subprocess.run(['ffmpeg','-v','error','-i',S+NM[i]+'.mp4','-vf',f"select='eq(n,{n})'",'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout
    return np.frombuffer(raw,np.uint8).reshape(1280,720,3)
def bgdom(f):
    dom=f[...,1].astype(int)-np.maximum(f[...,0],f[...,2]); 
    corners=np.concatenate([dom[:60,:60].ravel(),dom[:60,-60:].ravel(),dom[-60:,:60].ravel(),dom[-60:,-60:].ravel()])
    return float(np.median(corners))
Q=4
def amask(i):
    f=frame(i,0); bg=bgdom(f); _,a=key(f,bg)
    return np.asarray(Image.fromarray((a*255).astype(np.uint8)).resize((720//Q,1280//Q),Image.BILINEAR)).astype(np.float32)/255, bg
ref,_=amask(1)
res={}
for i in range(1,9):
    m,bg=amask(i)
    best=(-1,None)
    H,W=ref.shape
    for s in np.arange(0.84,1.20,0.01):
        # transform: src point p maps to ref point q = s*(p-c)+c+t ; sample m at p=(q-c-t)/s+c
        for tx in range(-12,13):
            for ty in range(-14,15):
                pass
        break
    # use a cheaper approach: coarse search with PIL affine
    def warp(m,s,tx,ty):
        cx,cy=W/2,H/2
        # PIL affine maps output (x,y) -> input (a x + b y + c, d x + e y + f)
        a=1/s; c=cx-(cx+tx)/s; e=1/s; f=cy-(cy+ty)/s
        return np.asarray(Image.fromarray(m).transform((W,H),Image.AFFINE,(a,0,c,0,e,f),Image.BILINEAR))
    for s in np.arange(0.84,1.20,0.02):
        for tx in range(-16,17,2):
            for ty in range(-20,21,2):
                w=warp(m,s,tx,ty)
                iou=(np.minimum(w,ref).sum()/np.maximum(w,ref).sum())
                if iou>best[0]: best=(iou,(s,tx,ty))
    s0,tx0,ty0=best[1]
    for s in np.arange(s0-0.02,s0+0.021,0.005):
        for tx in np.arange(tx0-2,tx0+2.1,0.5):
            for ty in np.arange(ty0-2,ty0+2.1,0.5):
                w=warp(m,s,tx,ty)
                iou=(np.minimum(w,ref).sum()/np.maximum(w,ref).sum())
                if iou>best[0]: best=(iou,(s,tx,ty))
    s,tx,ty=best[1]
    res[i]=dict(s=float(s),tx=float(tx*Q),ty=float(ty*Q),bg=bg,iou=float(best[0]))
    print(i,res[i],flush=True)
json.dump(res,open('align.json','w'),indent=1)
