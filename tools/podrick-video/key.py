import numpy as np
def key(f, bgdom):
    """Key one green-screen frame. f: HxWx3 uint8; bgdom: the clip's green dominance (G - max(R,B)) at the corners.
    Returns premultiplied rgb (0..1) and alpha."""
    f=f.astype(np.float32)
    r,g,b=f[...,0],f[...,1],f[...,2]
    dom=g-np.maximum(r,b)
    lo,hi=0.22*bgdom,0.62*bgdom
    a=1-np.clip((dom-lo)/(hi-lo),0,1)
    # despill: green never exceeds max(r,b), except a little inside the solid figure (his neck sheen)
    g2=np.where(dom>0, np.maximum(r,b)+np.where(a>0.98, 0.35*dom, 0), g)
    rgb=np.stack([r,np.minimum(g,g2),b],-1)/255
    return rgb*a[...,None], a
