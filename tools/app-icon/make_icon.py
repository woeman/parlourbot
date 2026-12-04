import sys
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance, ImageChops, ImageOps
import numpy as np, random
R='/home/claude/parlourbot/'
OUT=sys.argv[1]
N=1024
def bg_scene():
    sc=Image.open(R+'public/art/scenes/night.jpg').convert('RGB')
    # crop around mansion + tower, square
    w,h=sc.size
    box=(int(w*0.50),int(h*0.0),int(w*0.47)+int(h*0.74),int(h*0.74))
    sc=sc.crop(box).resize((N,N),Image.LANCZOS)
    a=np.asarray(sc).astype(float)/255
    # moody grade: darken, push to cold violet-teal sky, keep warm windows
    lum=a.mean(2,keepdims=True)
    a=a*0.42+lum*0.10
    tint=np.array([0.38,0.40,0.62])
    a=a*0.75+tint*a*0.6
    # vignette
    yy,xx=np.mgrid[0:N,0:N]/N
    v=np.clip(1.25-1.4*np.hypot(xx-0.5,yy-0.42),0.15,1)[...,None]
    a=a*v
    return Image.fromarray((np.clip(a,0,1)*255).astype('uint8'))
def bolt(seed=11):
    random.seed(seed)
    pts=[(0.30*N,-0.03*N)]
    x,y=pts[0]; s=1
    while y<0.34*N:
        y+=random.uniform(0.05,0.075)*N; x+=s*random.uniform(0.035,0.065)*N - 0.012*N; s=-s
        pts.append((x,y))
    return pts
def glow_layer(pts):
    L=Image.new('L',(N,N),0); d=ImageDraw.Draw(L)
    for i in range(len(pts)-1):
        wd=int(N*(0.026-0.016*i/len(pts)))
        d.line([pts[i],pts[i+1]],fill=255,width=wd)
        d.ellipse((pts[i+1][0]-wd/2,pts[i+1][1]-wd/2,pts[i+1][0]+wd/2,pts[i+1][1]+wd/2),fill=255)
    # branch
    b=pts[2]; d.line([b,(b[0]-0.05*N,b[1]+0.035*N),(b[0]-0.04*N,b[1]+0.07*N),(b[0]-0.09*N,b[1]+0.10*N)],fill=230,width=int(N*0.009),joint='curve')
    b=pts[3]; d.line([b,(b[0]+0.04*N,b[1]+0.03*N),(b[0]+0.03*N,b[1]+0.06*N)],fill=200,width=int(N*0.006),joint='curve')
    core=L
    glow=L.filter(ImageFilter.GaussianBlur(N*0.03))
    glow2=L.filter(ImageFilter.GaussianBlur(N*0.12))
    return core,glow,glow2
def podrick():
    p=Image.open(R+'art-source/podrick-smug-original.png').convert('RGBA')
    bb=p.getbbox(); p=p.crop(bb)
    w,h=p.size
    p=p.crop((0,0,w,int(h*0.80)))  # head to mid waistcoat
    return p
def compose(scale=0.80, cx=0.58, top=0.22, sky=True):
    base=bg_scene() if sky else Image.new('RGB',(N,N),'#1a1412')
    core,glow,glow2=glow_layer(bolt())
    base=Image.composite(Image.new('RGB',(N,N),(200,190,255)),base,glow2.point(lambda v:min(255,v*0.9)))
    base=Image.composite(Image.new('RGB',(N,N),(225,220,255)),base,glow.point(lambda v:min(255,v*1.6)))
    base=Image.composite(Image.new('RGB',(N,N),(255,255,255)),base,core)
    base=base.convert('RGBA')
    p=podrick(); w,h=p.size
    tw=int(N*scale); th=int(h*tw/w)
    p=p.resize((tw,th),Image.LANCZOS)
    # rim light: lilac glow behind silhouette
    al=p.split()[3]
    rim=Image.new('RGBA',(N,N),(0,0,0,0))
    ox=int(N*cx-tw/2); oy=int(N*top)
    m=Image.new('L',(N,N),0); m.paste(al,(ox,oy))
    halo=m.filter(ImageFilter.GaussianBlur(N*0.025)).point(lambda v:int(v*0.9))
    base=Image.composite(Image.new('RGBA',(N,N),(230,215,255,255)),base,halo)
    # dark drop shadow
    p2=ImageEnhance.Contrast(p).enhance(1.12)
    base.alpha_composite(p2,(ox,oy))
    # bottom fade so the cut-off waistcoat sinks into darkness
    yy=np.mgrid[0:N,0:N][0]/N
    fade=np.clip((yy-0.86)/0.14,0,1)*0.6
    F=Image.fromarray((fade*255).astype('uint8'))
    base=Image.composite(Image.new('RGBA',(N,N),(18,12,12,255)),base,F)
    return base.convert('RGB')
im=compose()
im.save(OUT)
