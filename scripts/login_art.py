"""Draws the login page artwork: sampaguita sprays (login-plants.html) and the linen weave (login-linen.png).

The output is already in client/src/assets. Run this only to redraw it:
  python3 scripts/login_art.py      (needs numpy and Pillow)
"""
import math, random
from pathlib import Path
import numpy as np
from PIL import Image
R=random.Random(7)
OUT=Path(__file__).resolve().parent.parent/'client/src/assets'
# ---- woven linen tile (seamless), pre-made so it costs nothing to draw
N=240; rng=np.random.default_rng(3); P=3
def slub(seed):   # thickness of each thread, varying slowly along its length
    r=np.random.default_rng(seed); T=N//P; x=np.arange(N)/N*2*np.pi; out=np.zeros((T,N))
    for k in range(1,9): out+=r.normal(0,1/k**.6,(T,1))*np.sin(k*x+r.uniform(0,6.28,(T,1)))
    return out/2.2+r.normal(0,.55,(T,1))
wa,we=slub(1),slub(2); y,x=np.mgrid[0:N,0:N]
prof=np.array([-.75,.75,.25])
A=wa[y//P,x]*.55+prof[y%P]; B=we[x//P,y]*.55+prof[x%P]
over=((x//P+y//P)%2==0); v=np.where(over,A,B)*.6+(A+B)*.2+rng.normal(0,.18,(N,N))
a=np.clip(np.abs(v)*30,0,80).astype('uint8')
t=np.zeros((N,N,4),'uint8'); t[v>0]=[255,248,236,0]; t[v<=0]=[44,33,24,0]; t[...,3]=(a//5)*5
Image.fromarray(t).quantize(48).save(OUT/'login-linen.png','PNG',optimize=True)
# ---- botanicals: sampaguita (leaves in opposite pairs, layered cream flowers)
f=lambda n:f'{n:.1f}'
ID=[0]
def leaf(L,W,bend,tone,op=1):
    ID[0]+=1; c=f'k{ID[0]}'
    b=bend*L
    tip=(b,-L)
    def half(s): return f'M0,0 C{f(s*W*.95)},{f(-L*.12)} {f(s*W*1.05+b*.3)},{f(-L*.62)} {f(tip[0])},{f(tip[1])}'
    back=f'C{f(b*.35)},{f(-L*.68)} {f(b*.05)},{f(-L*.3)} 0,0 Z'
    dark,light,vein=tone
    g=f'<path d="{half(-1)} {back}" fill="{dark}"/><path d="{half(1)} {back}" fill="{light}"/>'
    v=''
    for i in range(1,7):
        t=i/7.6; my=-L*t; mx=b*t*t; w=W*.74*math.sin(math.pi*min(1,t*.86+.12))
        for s in(-1,1): v+=f'M{f(mx)},{f(my)} Q{f(mx+s*w*.55)},{f(my-L*.035)} {f(mx+s*w+b*.12)},{f(my-L*.115)} '
    g+=f'<clipPath id="{c}"><path d="{half(-1)} {back} {half(1)} {back}"/></clipPath><path clip-path="url(#{c})" d="{v}" stroke="{vein}" stroke-opacity=".32" stroke-width="1" fill="none"/>'
    g+=f'<path d="M0,0 C{f(b*.05)},{f(-L*.3)} {f(b*.35)},{f(-L*.68)} {f(tip[0])},{f(tip[1])}" stroke="{vein}" stroke-opacity=".6" stroke-width="1.6" fill="none"/>'
    return g
GR=[('#3F6B1B','#4F8420','#D5E6B4'),('#34591A','#436F1E','#C5DAA0'),('#4F8A1B','#62A024','#E4F0C8')]
def bez(p,t):
    a,b,c,d=p;u=1-t
    q=[u**3*a[i]+3*u*u*t*b[i]+3*u*t*t*c[i]+t**3*d[i] for i in(0,1)]
    r=[3*u*u*(b[i]-a[i])+6*u*t*(c[i]-b[i])+3*t*t*(d[i]-c[i]) for i in(0,1)]
    return q,math.degrees(math.atan2(r[0],-r[1]))
def spray(p,n,L,start=.12,tones=GR):
    s=f'<path d="M{p[0][0]},{p[0][1]} C{p[1][0]},{p[1][1]} {p[2][0]},{p[2][1]} {p[3][0]},{p[3][1]}" stroke="#4A5A26" stroke-width="5" stroke-linecap="round" fill="none"/>'
    for i in range(n):
        t=start+(1-start)*i/n; (x,y),an=bez(p,t); k=(1-.42*t)
        for sd in(-1,1):
            l=L*k*R.uniform(.9,1.08); ang=an+sd*(62-18*t+R.uniform(-9,9))
            s+=f'<g transform="translate({f(x)},{f(y)}) rotate({f(ang)})">{leaf(l,l*.31,sd*-.09+R.uniform(-.04,.04),R.choice(tones))}</g>'
    (x,y),an=bez(p,1); l=L*.62
    return s+f'<g transform="translate({f(x)},{f(y)}) rotate({f(an)})">{leaf(l,l*.3,.06,tones[2])}</g>'
def petal(L,W,fill): return f'<path d="M0,0 C{f(-W*.6)},{f(-L*.25)} {f(-W*1.15)},{f(-L*.82)} {f(-W*.2)},{f(-L*.98)} Q0,{f(-L*1.05)} {f(W*.25)},{f(-L*.97)} C{f(W*1.1)},{f(-L*.8)} {f(W*.6)},{f(-L*.25)} 0,0Z" fill="{fill}" stroke="#B9A88C" stroke-opacity=".38" stroke-width=".8"/>'
def flower(x,y,r,rot=0,sq=1):
    s=f'<g transform="translate({x},{y}) rotate({rot}) scale(1,{sq})">'
    for n,k,w,fl,off in((8,1,.27,'url(#p1)',0),(7,.74,.25,'url(#p2)',22),(5,.46,.22,'url(#p2)',8)):
        for i in range(n): s+=f'<g transform="rotate({f(i*360/n+off+R.uniform(-5,5))})">{petal(r*k*R.uniform(.94,1.05),r*w,fl)}</g>'
    return s+f'<circle r="{f(r*.09)}" fill="#D9C98F"/></g>'
def bud(x,y,r,rot): return f'<g transform="translate({x},{y}) rotate({rot})"><path d="M0,{f(r*.9)}V0" stroke="#5B7A2A" stroke-width="3"/>{petal(r,r*.34,"url(#p1)")}<path d="M0,0 C{f(-r*.1)},{f(-r*.3)} {f(r*.18)},{f(-r*.7)} {f(r*.04)},{f(-r*.97)}" stroke="#B9A88C" stroke-opacity=".6" fill="none"/><path d="M{f(-r*.17)},{f(-r*.2)} Q0,{f(r*.16)} {f(r*.17)},{f(-r*.2)} L0,{f(r*.1)}Z" fill="#5B7A2A"/></g>'
DEF='<defs><radialGradient id="p1" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="62"><stop offset="0" stop-color="#E3D9B4"/><stop offset=".45" stop-color="#F6EEDC"/><stop offset="1" stop-color="#FFFAF1"/></radialGradient><radialGradient id="p2" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="46"><stop offset="0" stop-color="#D8CC9C"/><stop offset=".5" stop-color="#F3EAD4"/><stop offset="1" stop-color="#FFFBF3"/></radialGradient></defs>'
def svg(cls,w,h,body,d=''): return f'<svg class="plant {cls}" viewBox="0 0 {w} {h}" aria-hidden="true" focusable="false">{d}{body}</svg>'
back=svg('a',620,420,spray([(20,430),(120,330),(290,250),(560,210)],5,170,tones=[GR[1],GR[1],GR[0]]))
front=svg('b',620,420,spray([(-10,400),(60,290),(110,190),(210,70)],5,165)+spray([(20,430),(170,390),(300,370),(430,340)],4,130)
  +bud(276,150,38,40)+bud(352,226,32,64)+flower(200,196,66,10,.94)+flower(292,254,46,40,.88),DEF)
top=svg('c',560,420,spray([(560,-20),(470,60),(330,90),(150,70)],5,165)+spray([(570,40),(520,150),(470,230),(440,350)],4,140))
loose=lambda i,r:f'<svg class="petal l{i}" viewBox="-30 -50 60 60" aria-hidden="true"><g transform="rotate({r})">{petal(40,15,"#FBF4E6")}</g></svg>'
(OUT/'login-plants.html').write_text(back+front+top+loose(1,20)+loose(2,-60)+loose(3,95))
