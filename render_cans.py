# render kaleng 330 ml (silinder, lid, embun) -> WebP transparan
import numpy as np, math, random
from PIL import Image, ImageDraw, ImageFont
F='/tmp/f.ttf'
S='/tmp/s.ttf'
hx=lambda h:np.array([int(h[i:i+2],16) for i in (1,3,5)],float)
W,H,R,cx,top,bot,ry=900,1800,390,450,150,1710,46
V={'kala':('#F1E6D6','#3A1C0C','#C06C35','KALA','Kopi ceri & gula aren','#E7B38A'),
 'rimba':('#14482A','#F4FCEB','#D9F26B','RIMBA','Serai, pandan & jeruk nipis','#C4DDAA'),
 'bara':('#6A1722','#FFF1E6','#E2BC70','BARA','Jahe merah, asam & kayu manis','#F0A88C')}
def label(bg,fg,ac,name,blend):
    tw,th=int(2*math.pi*R),1180; t=Image.new('RGB',(tw,th),bg); d=ImageDraw.Draw(t)
    def c(x,y,s,f,size,col=fg): d.text((x,y),s,font=ImageFont.truetype(f,size),fill=col,anchor='mm')
    m=tw//2
    c(m,130,'T A R U',F,96); c(m,235,'BOTANICAL CRAFT',S,30)
    for y in (400,720): d.line((m-330,y,m+330,y),fill=ac,width=5)
    c(m,560,name,F,230 if len(name)<5 else 190); c(m,800,blend,S,40); c(m,1070,'330 ml  ·  0% ALKOHOL',S,34)
    for x in (0,tw):
        c(x,330,'Komposisi',F,70); 
        for i,l in enumerate(blend.replace(' & ',', ').split(', ')+['air soda']): c(x,470+i*80,l.lower(),S,42)
        c(x,900,'Konsep, bukan produk dijual',S,30)
    return np.array(t,float)
def render(k,back):
    bg,fg,ac,name,blend,rim=V[k]; tex=label(bg,fg,ac,name,blend); th,tw,_=tex.shape
    yy,xx=np.mgrid[0:H,0:W].astype(float)
    rad=np.interp(yy,[top,top+90,top+170,bot-110,bot-30,bot+ry],[.84,.87,1,1,.86,.80])*R
    nx=(xx-cx)/rad; inside=np.abs(nx)<1; c=np.sqrt(np.clip(1-nx**2,0,1)); t=np.arcsin(np.clip(nx,-1,1))
    sy=yy-ry*c; inside&=(sy>=top)&(sy<=bot)
    g=lambda m,w:np.exp(-((t-m)/w)**2)
    env=.22+.55*np.clip(np.cos(t+.45),0,1)+.5*g(-.55,.16)+.25*g(.75,.1)-.2*g(1.2,.18)-.15*g(-1.15,.15)
    metal=np.clip(env[...,None]*np.array([226,222,216.]),0,255)
    u=((t/(2*math.pi)+.5+(.5 if back else 0))%1*(tw-1)).astype(int); ly0,ly1=top+190,bot-140
    v=np.clip((sy-ly0)/(ly1-ly0)*(th-1),0,th-1).astype(int)
    shade=(.28+.82*np.clip(np.cos(t+.35),0,1)**.8)[...,None]
    lab=tex[v,u]*shade+255*(.42*g(-.72,.07)+.12*g(-.45,.22)+.2*g(.98,.06))[...,None]
    col=np.where(((sy>ly0)&(sy<ly1))[...,None],lab,metal)
    edge=np.clip((np.abs(nx)-.86)/.14,0,1)[...,None]; col=col*(1-edge*.55)+hx(rim)*edge*.55
    for y0,a in ((top+90,-.35),(top+170,.25),(bot-110,-.3),(ly0,.3),(ly1,-.3)): col*=1+a*np.exp(-((sy-y0)/7)**2)[...,None]
    random.seed(len(k)+back)
    for _ in range(520):
        r=random.choice([3,4,5,6,8])+random.random()*3 if random.random()<.96 else random.uniform(12,18)
        px=cx+math.sin(random.uniform(-1.35,1.35))*R*.97; py=random.uniform(top+200,bot-90)
        x0,x1,y0,y1=int(px-r*2),int(px+r*2),int(py-r*2),int(py+r*3)
        dx=(xx[y0:y1,x0:x1]-px)/r; dy=(yy[y0:y1,x0:x1]-py)/(r*1.2); q=dx**2+dy**2; m=np.clip((1-q)*r/2,0,1)
        sh=np.exp(-((dx-.25)**2+(dy-.85)**2)*2.2)*.3
        light=np.clip(dy+dx*.4,-1,1)*.3*m                      # lensa: atas gelap, bawah terang
        spec=np.exp(-((dx+.35)**2+(dy+.45)**2)*14)*220
        col[y0:y1,x0:x1]=col[y0:y1,x0:x1]*(1-sh+light)[...,None]+(spec*m)[...,None]
    col+=np.random.default_rng(1).normal(0,2.2,col.shape[:2])[...,None]
    img=Image.fromarray(np.dstack([np.clip(col,0,255),inside*255]).astype(np.uint8),'RGBA')
    d=ImageDraw.Draw(img); r0=.84*R
    def el(s,dy,col): d.ellipse((cx-r0*s,top+dy-ry*s*.9,cx+r0*s,top+dy+ry*s*.9),fill=col)
    el(1,ry,(238,236,232,255)); el(.95,ry+3,(120,116,110,255)); el(.9,ry+6,(196,192,186,255)); el(.62,ry+8,(170,166,160,255))
    d.rounded_rectangle((cx-62,top+ry-4,cx+62,top+ry+38),20,fill=(222,219,212,255),outline=(110,105,100,255),width=5)
    d.ellipse((cx-28,top+ry+8,cx+28,top+ry+28),fill=(140,135,128,255))
    m=Image.new('L',(W,H),255); e=ImageDraw.Draw(m); e.rectangle((0,0,W,top+ry),fill=0); e.ellipse((cx-r0,top+ry*.1,cx+r0,top+ry*1.9),fill=255)
    img.putalpha(Image.fromarray(np.minimum(np.array(img.getchannel('A')),np.array(m))))   # buang ujung lancip
    img.resize((600,1200),Image.LANCZOS).save(f'src/assets/{k}-can{"-back" if back else ""}.webp',quality=88,method=6)
for k in V:
    for b in (0,1): render(k,b)
