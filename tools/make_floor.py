"""盤面の床の絵(images/ui/floor.webp)を作る。高さの絵を描いて、横からの光で凹凸を出す。
実行： python3 tools/make_floor.py  （numpy, scipy, Pillow が要る）
まん中の 1315×600 がカードを置く盤の範囲。css の .board::before の inset と対になっている。"""
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter as blur
S=2; W,H=2174*S,1200*S; BW,BH=1315*S,600*S; cx,cy=W//2,H//2
rng=np.random.default_rng(11)
def noise(scales):
    out=np.zeros((H,W),np.float32)
    for s,a in scales:
        g=rng.standard_normal((H//s+3,W//s+3)).astype(np.float32)
        im=Image.fromarray(g).resize((W,H),Image.BICUBIC); out+=a*np.asarray(im)
    return out
# --- 床：正方形の敷石（目地はすこし揺らす） ---
yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
q=150*S; wob=noise([(60,2.2*S),(18,.9*S)])
fx,fy=((xx-cx+q/2+wob)/q),((yy-cy+wob[::-1])/q)
ix,iy=np.floor(fx).astype(int),np.floor(fy).astype(int)
edge=np.minimum(np.minimum(fx-ix,1-(fx-ix)),np.minimum(fy-iy,1-(fy-iy)))*q
tab=rng.normal(0,.13,(64,64)); tone=tab[iy%64,ix%64].astype(np.float32)
seam=np.exp(-(edge/(2.4*S))**2); worn=np.exp(-(edge/(9*S))**2)
rough=noise([(4,.12),(9,.16),(26,.22),(80,.30),(240,.35)])
# --- 盤：床に載った一枚板（角を落とし、へりを斜めに削る） ---
def octa(g,c):
    im=Image.new('L',(W,H),0); x0,y0,x1,y1=cx-BW//2-g,cy-BH//2-g,cx+BW//2+g,cy+BH//2+g
    ImageDraw.Draw(im).polygon([(x0+c,y0),(x1-c,y0),(x1,y0+c),(x1,y1-c),(x1-c,y1),(x0+c,y1),(x0,y1-c),(x0,y0+c)],fill=255)
    return np.asarray(im,np.float32)/255
slab=octa(44*S,64*S); top=octa(20*S,52*S)
veinf=noise([(300,1.0),(120,.55),(44,.30),(16,.12)])
vein=np.exp(-(np.abs(veinf)/.055)**2)*np.clip(.55+noise([(160,.5)]),0,1)     # 大理石のすじ
floorh=-seam*4.5-worn*1.2+rough*1.1
height=floorh*(1-slab)+blur(slab,3*S)*26+blur(top,2*S)*-9
# --- 金の象嵌 ---
ink=Image.new('L',(W,H),0); d=ImageDraw.Draw(ink)
def ring(r,w,x=cx,y=cy): d.ellipse([x-r,y-r,x+r,y+r],outline=255,width=int(w))
R=575*S; ring(R,9*S); ring(R-20*S,3*S); ring(R-86*S,3*S); ring(R-98*S,7*S)
for k in range(48):
    a=k*np.pi/24; c0,s0=np.cos(a),np.sin(a); rm=R-53*S
    if k%4==0:   # ひし形
        t,u2=24*S,9*S; d.polygon([(cx+(rm+t)*c0,cy+(rm+t)*s0),(cx+rm*c0-u2*s0,cy+rm*s0+u2*c0),(cx+(rm-t)*c0,cy+(rm-t)*s0),(cx+rm*c0+u2*s0,cy+rm*s0-u2*c0)],fill=255)
    else: d.line([(cx+(rm-9*S)*c0,cy+(rm-9*S)*s0),(cx+(rm+9*S)*c0,cy+(rm+9*S)*s0)],fill=255,width=3*S)
base_ink=np.asarray(ink,np.float32)/255*(1-slab)
ink=Image.new('L',(W,H),0); d=ImageDraw.Draw(ink)
def box(g,w,c):
    x0,y0,x1,y1=cx-BW//2-g,cy-BH//2-g,cx+BW//2+g,cy+BH//2+g
    p=[(x0+c,y0),(x1-c,y0),(x1,y0+c),(x1,y1-c),(x1-c,y1),(x0+c,y1),(x0,y1-c),(x0,y0+c),(x0+c,y0),(x1-c,y0)]
    d.line(p,fill=255,width=w,joint='curve')
box(32*S,9*S,58*S); box(8*S,2*S,46*S)
def quad(X,Y,r): d.polygon([(X,Y-r),(X+r*.62,Y),(X,Y+r),(X-r*.62,Y)],fill=255)
for sx in(-1,1):
    quad(cx+sx*(BW//2+32*S),cy,26*S)
    for sy in(-1,1): quad(cx+sx*(BW//2-30*S),cy+sy*(BH//2+32*S),0)
for sy in(-1,1): quad(cx,cy+sy*(BH//2+32*S),20*S)
ring(196*S,3*S); ring(184*S,1.5*S)
for sx in(-1,1): d.line([(cx+sx*196*S,cy),(cx+sx*(BW//2-6*S),cy)],fill=255,width=2*S)
ink=Image.fromarray(np.maximum(np.asarray(ink),(base_ink*255).astype(np.uint8)))
ink=np.asarray(ink,np.float32)/255
wear=np.clip(.92+noise([(6,.12),(40,.14)]),.3,1)          # 金がところどころ擦れている
inner=(np.abs(np.arange(W)-cx)<BW//2)[None,:]&(np.abs(np.arange(H)-cy)<BH//2)[:,None]
fade=np.where(blur(inner.astype(np.float32),10*S)>.5,.55,1.0)  # カードを置く所の飾りは控えめに
height-=blur(ink,1.0*S)*2.6
gy,gx=np.gradient(blur(height,.8*S)); k=1.5
nz=1/np.sqrt(1+(k*gx)**2+(k*gy)**2); nx,ny=-k*gx*nz,-k*gy*nz
L=np.array([-.42,-.62,.66]); L/=np.linalg.norm(L)
dif=np.clip(nx*L[0]+ny*L[1]+nz*L[2],0,1); spec=np.clip(nx*L[0]*.8+ny*L[1]*.8+nz*.86,0,1)**26
u,v=(xx-cx)/(W/2),(yy-cy)/(H/2)
stone=np.array([.335,.285,.235])[None,None]*np.clip(1+tone+rough*.16-worn*.12,.4,1.7)[...,None]
marb=np.array([.105,.120,.128])[None,None]*np.clip(1+veinf*.22,.5,1.6)[...,None]+vein[...,None]*np.array([.035,.033,.028])
sh=blur(slab,26*S); sh=np.roll(sh,(20*S,10*S),(0,1))                       # 板が床に落とす影
stone=stone*(1-.72*np.clip(sh*1.5,0,1))[...,None]
base=stone*(1-slab[...,None])+marb*slab[...,None]
lit=base*(.30+1.05*dif)[...,None]
gold=np.array([.86,.66,.34])[None,None]*(.35+.75*dif+.55*spec)[...,None]
m=(blur(ink,.5*S)*wear*fade)[...,None]
col=lit*(1-m)+gold*m
r2=np.sqrt((u*1.05)**2+(v*1.1)**2)
light=np.clip(1.62-r2*1.12,.12,1.6)[...,None]
col*=light
red=np.exp(-((v+.95)/.55)**2)[...,None]*np.array([.13,.02,.015]); blu=np.exp(-((v-.95)/.55)**2)[...,None]*np.array([.0,.045,.12])
col+= (red+blu)*(.45+.7*dif)[...,None]*np.clip(1.15-np.abs(u)*.8,0,1)[...,None]
im=Image.fromarray((np.clip(col,0,1)**(1/1.12)*255).astype(np.uint8)).resize((W//S,H//S),Image.LANCZOS)
im.save('images/ui/floor.webp',quality=80,method=6); im.save('/tmp/floor.png')
