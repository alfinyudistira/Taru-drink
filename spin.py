# bikin sprite putar 36 frame dari gambar 2D depan+belakang (tanpa perlu font)
import numpy as np
from PIL import Image
W,H,R,cx,top,bot,ry=900,1800,390,450,150,1710,46
ly0,ly1=top+190,bot-140
BG={'kala':('#F1E6D6','#C06C35','#E7B38A'),'rimba':('#14482A','#D9F26B','#C4DDAA'),'bara':('#6A1722','#E2BC70','#F0A88C')}
hx=lambda h:np.array([int(h[i:i+2],16) for i in (1,3,5)],float)
g=lambda t,m,w:np.exp(-((t-m)/w)**2)
shade=lambda t:.28+.82*np.clip(np.cos(t+.35),0,1)**.8
spec=lambda t:255*(.42*g(t,-.72,.07)+.12*g(t,-.45,.22)+.2*g(t,.98,.06))
rad=lambda y:np.interp(y,[top,top+90,top+170,bot-110,bot-30,bot+ry],[.84,.87,1,1,.86,.80])*R
def sample(a,x,y):
    x=np.clip(x,0,a.shape[1]-1.001); y=np.clip(y,0,a.shape[0]-1.001)
    i,j=x.astype(int),y.astype(int); fx,fy=(x-i)[...,None],(y-j)[...,None]
    return (a[j,i]*(1-fx)+a[j,i+1]*fx)*(1-fy)+(a[j+1,i]*(1-fx)+a[j+1,i+1]*fx)*fy
TW,TH=2448,ly1-ly0+60
for k,(bg,ac,rim) in BG.items():
    ims=[np.array(Image.open(f'src/assets/{k}-can{s}.webp').convert('RGBA').resize((W,H),Image.LANCZOS),float) for s in ('','-back')]
    th=(np.arange(TW)/TW*2*np.pi)[None,:].repeat(TH,0); v=(np.arange(TH)+ly0-30.)[:,None].repeat(TW,1)
    tex=np.tile(hx(bg),(TH,TW,1))
    for n,im in enumerate(ims):
        t=(th-n*np.pi+np.pi)%(2*np.pi)-np.pi
        c=np.cos(np.clip(t,-1.5,1.5)); y=v+ry*c
        col=sample(im[...,:3],cx+rad(y)*np.sin(t),y)
        rec=np.clip((col-spec(t)[...,None])/shade(t)[...,None],0,255)
        m=np.clip((1.0-np.abs(t))/.1,0,1)
        m*=np.clip((v-ly0-8)/8,0,1)*np.clip((ly1-8-v)/8,0,1)
        rec=np.where(col>=250,hx(bg),rec)   # highlight yang clipping
        tex=tex*(1-m[...,None])+rec*m[...,None]
    yy,xx=np.mgrid[0:H,0:W].astype(float)
    nx=(xx-cx)/rad(yy); c=np.sqrt(np.clip(1-nx**2,0,1)); t=np.arcsin(np.clip(nx,-1,1)); sy=yy-ry*c
    lab=(np.abs(nx)<1)&(sy>ly0)&(sy<ly1)
    edge=np.clip((np.abs(nx)-.86)/.14,0,1)[...,None]
    sheet=Image.new('RGBA',(320*6,640*6))
    for f in range(36):
        u=((t+f*np.pi/18)%(2*np.pi))/(2*np.pi)*(TW-1)
        col=sample(tex,u,sy-ly0+30)*shade(t)[...,None]+spec(t)[...,None]
        col=col*(1-edge*.55)+hx(rim)*edge*.55
        for y0,a in ((ly0,.3),(ly1,-.3)): col*=1+a*np.exp(-((sy-y0)/7)**2)[...,None]
        out=ims[0].copy(); out[...,:3][lab]=np.clip(col,0,255)[lab]
        sheet.paste(Image.fromarray(out.astype(np.uint8),'RGBA').resize((320,640),Image.LANCZOS),((f%6)*320,(f//6)*640))
    sheet.save(f'src/assets/{k}-can-spin.webp',quality=86,method=6)
