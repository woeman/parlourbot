import sys
sys.argv=['x','/dev/null']
exec(open(__file__.replace('make_mono.py','make_icon.py')).read().split('im=compose()')[0])
from PIL import ImageMorph
def mono(scale=0.80,cx=0.58,top=0.22,thr=0.30):
    p=podrick(); w,h=p.size; tw=int(N*scale); th=int(h*tw/w)
    p=p.resize((tw,th),Image.LANCZOS)
    a=np.asarray(p).astype(float)/255
    lum=(a[...,0]*.3+a[...,1]*.59+a[...,2]*.11)
    al=a[...,3]
    # waistcoat red -> treat as mid; carve dark lines and the red waistcoat as hatch? keep simple: holes where dark
    loc=np.asarray(Image.fromarray((lum*255).astype('uint8')).filter(ImageFilter.GaussianBlur(6))).astype(float)/255
    hole=(lum<thr)|((lum<loc-0.10)&(al>0.9))
    m=(al>0.5)&~hole
    M=Image.fromarray((m*255).astype('uint8')).filter(ImageFilter.MedianFilter(5))
    # waistcoat: carve it out as a solid hole for a bold two-tone look
    red=(a[...,0]-a[...,2]>0.18)&(a[...,0]-a[...,1]>0.15)&(al>0.5)
    R_=Image.fromarray((red*255).astype('uint8')).filter(ImageFilter.MedianFilter(9)).filter(ImageFilter.MinFilter(5))
    M=ImageChops.subtract(M,R_)
    # re-add buttons/chain (gold) as solid
    gold=(a[...,0]>0.55)&(a[...,1]>0.40)&(a[...,2]<0.35)&(al>0.5)
    G=Image.fromarray((gold*255).astype('uint8')).filter(ImageFilter.MaxFilter(5))
    M=ImageChops.lighter(M,G)
    out=Image.new('L',(N,N),0); ox=int(N*cx-tw/2); oy=int(N*top); out.paste(M,(ox,oy))
    core,glow,glow2=glow_layer(bolt())
    out=ImageChops.lighter(out,core)
    yy=np.mgrid[0:N,0:N][0]/N
    fade=Image.fromarray((np.clip((0.97-yy)/0.12,0,1)*255).astype('uint8'))
    out=ImageChops.multiply(out,fade)
    return out
o=mono(); o.save('mono.png')
