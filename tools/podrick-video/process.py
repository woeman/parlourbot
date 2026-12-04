import os
import sys,subprocess,numpy as np, json
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from key import key
from PIL import Image
import os; S=os.environ.get("PODRICK_SRC","./Podrick vids/")
NM={1:'1',2:'2.',3:'3',4:'4',5:'5',6:'6',7:'7',8:'8'}
NAMES={1:'idle',2:'bow',3:'wave',4:'eyeroll',5:'tea',6:'doze',7:'sigh',8:'clap'}
AL=json.load(open('align.json'))
OUT=os.environ.get('PODRICK_OUT','out')
import os; os.makedirs(OUT,exist_ok=True)
SC=0.5; P=0; X0,Y0=-2*P,96; OW,OH=360+2*P,592
def frames(i):
    p=subprocess.Popen(['ffmpeg','-v','error','-i',S+NM[i]+'.mp4','-f','rawvideo','-pix_fmt','rgb24','-'],stdout=subprocess.PIPE)
    n=1280*720*3
    while True:
        b=p.stdout.read(n)
        if len(b)<n: break
        yield np.frombuffer(b,np.uint8).reshape(1280,720,3)
_rng=np.random.default_rng(7)
_n=np.interp(np.arange(592),np.linspace(0,591,40),_rng.random(40))
_n2=np.interp(np.arange(592),np.linspace(0,591,140),_rng.random(140))
RAG=(14+22*_n+10*_n2).astype(np.float32)   # fade depth per row, px
def process(i):
    a=AL[str(i)]; s,tx,ty,bg=a['s'],a['tx'],a['ty'],a['bg']
    cx,cy=360,640
    # out (u,v) -> q=(u/SC+X0, v/SC+Y0) -> p=(q-c-t)/s+c
    A=1/(SC*s); C=(X0-cx-tx)/s+cx; E=1/(SC*s); F=(Y0-cy-ty)/s+cy
    out=[]
    for f in frames(i):
        pm,al=key(f,bg)
        rgba=np.concatenate([pm,al[...,None]],-1)
        im=Image.fromarray((rgba*255+0.5).clip(0,255).astype(np.uint8),'RGBA')
        w=im.transform((OW,OH),Image.AFFINE,(A,0,C,0,E,F),Image.BICUBIC)
        o=np.asarray(w).astype(np.float32)/255
        o[...,:3]=np.minimum(o[...,:3],o[...,3:4])  # keep premultiplied valid
        # the source frame's own left/right edges, in output px: where Veo cut him off, feather a mirrored
        # continuation outwards so a clipped wing tapers away instead of ending on a straight line
        uL=((0-cx)*s+cx+tx-X0)*SC; uR=((720-cx)*s+cx+tx-X0)*SC
        eL=int(np.ceil(uL))+2; eR=int(np.floor(uR))-2
        o[:, :max(eL,0)]=0; o[:, eR+1:]=0
        # where Veo cut him off at the frame edge, taper him away over a ragged, feather-like margin instead
        # of a ruler-straight line: the fade depth wanders row by row (smooth noise), so tips end unevenly
        d=np.arange(OW,dtype=np.float32)
        fl=np.clip((d[None,:]-eL)/ (RAG[:,None]),0,1)**1.3
        fr=np.clip((eR-d[None,:])/(RAG[::-1,None]),0,1)**1.3
        o*=(fl*fr)[...,None]
        out.append(o)
    return np.stack(out)
def write(name,seq,fps=24):
    st=np.concatenate([seq[...,:3], np.repeat(seq[...,3:4],3,-1)],1)  # colour on top, alpha below
    b=(st*255+0.5).clip(0,255).astype(np.uint8)
    p=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{OW}x{OH*2}','-r',str(fps),'-i','-',
        '-c:v','libx264','-preset','slow','-crf','27','-pix_fmt','yuv420p','-profile:v','main','-movflags','+faststart','-an',f'{OUT}/{name}.mp4'],stdin=subprocess.PIPE)
    p.stdin.write(b.tobytes()); p.stdin.close(); p.wait()
    # preview strip
    comp=seq[...,:3]+np.array([0.16,0.07,0.08])*(1-seq[...,3:4])
    idx=np.linspace(0,len(seq)-1,10).astype(int)
    Image.fromarray((np.concatenate(list(comp[idx]),1)*255).astype(np.uint8)).resize((1440,int(1440/(10*OW)*OH))).save(f'{OUT}/{name}-strip.jpg')
def diff(a,b): return float(np.abs(a-b).mean())
idle=process(1)
# seamless idle loop: drop first K frames and fade the last K into them
K=16
loop=idle[K:].copy()
n=len(loop)
for j in range(K):
    w=(j+1)/(K+1)
    loop[n-K+j]=(1-w)*idle[n+j] + w*idle[j]   # idle[n+j]==loop[n-K+j]; idle[j] precedes loop[0]=idle[K]
print('idle loop seam',diff(loop[-1],loop[0]),'typical step',diff(loop[10],loop[11]))
write('idle',loop)
idle0=loop[0]
info={'idle':{'frames':len(loop)}}
for i in [int(x) for x in sys.argv[1:]] or range(2,9):
    seq=process(i)
    d0=np.array([diff(x,seq[0]) for x in seq]); dn=np.array([diff(x,seq[-1]) for x in seq])
    main=np.where(d0>0.06)[0]
    st=max(0,int(np.argmax(d0>0.015))-3)
    en=min(len(seq),int(main[-1])+30) if len(main) else len(seq)
    seq=seq[st:en].copy()
    # ease the first and last frames onto the idle loop's first frame so cuts are invisible
    for j in range(6):
        w=1-(j+1)/7
        seq[j]=w*idle0+(1-w)*seq[j]
    EN=12
    for j in range(EN):
        w=1-(j+1)/(EN+1)
        seq[-1-j]=w*idle0+(1-w)*seq[-1-j]
    E=6
    info[NAMES[i]]={'trim':[st,en],'frames':len(seq),'startdiff':diff(seq[E],idle0),'enddiff':diff(seq[-E-1],idle0)}
    print(NAMES[i],info[NAMES[i]],flush=True)
    write(NAMES[i],seq)
json.dump(info,open(f'{OUT}/info.json','w'),indent=1)
