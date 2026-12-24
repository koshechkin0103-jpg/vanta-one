# Мелодия и гул метро для блока «Послушайте разницу». Всё синтезировано, чужих записей нет.
import numpy as np, sys, wave
SR=44100; rng=np.random.default_rng(5)
def save(name,x,L):                      # петля с запасом по краям: стык не слышен после сжатия
    pad=int(.25*SR); x=np.concatenate([x[-pad:],x,x[:pad]]); w=wave.open(name,'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.clip(x,-1,1)*32767).astype('<i2').tobytes()); w.close()
def shape(x,fn):                          # фильтр по кругу, поэтому петля остаётся бесшовной
    f=np.fft.rfftfreq(len(x),1/SR); return np.fft.irfft(np.fft.rfft(x,axis=0)*(fn(f)[:,None] if x.ndim==2 else fn(f)),len(x),axis=0)
lp=lambda c,n=2:lambda f:1/np.sqrt(1+(f/c)**(2*n))
hp=lambda c,n=2:lambda f:(f/c)**n/np.sqrt(1+(f/c)**(2*n))
bp=lambda a,b,n=2:lambda f:hp(a,n)(f)*lp(b,n)(f)
def room(x,sec,bright,mix):
    n=len(x); t=np.arange(int(sec*2*SR))/SR; ir=rng.normal(size=(len(t),2))*np.exp(-6.9*t/sec)[:,None]; ir[:int(.012*SR)]=0
    ir=np.pad(ir,((0,n-len(ir)),(0,0))); F=np.fft.rfft(ir,axis=0)*bp(180,bright)(np.fft.rfftfreq(n,1/SR))[:,None]
    w=np.fft.irfft(np.fft.rfft(x,axis=0)*F,n,axis=0); return x+w*mix*np.std(x)/np.std(w)
def music():
    beat=60/80; bars=16; N=int(round(bars*4*beat*SR)); out=np.zeros((N,2)); drums=np.zeros((N,2)); duck=np.ones(N)
    def put(buf,s,at,pan=0,g=1):
        i=(int(at*SR)+np.arange(len(s)))%N; buf[i,0]+=s*g*np.cos((pan+1)*np.pi/4)*1.414; buf[i,1]+=s*g*np.sin((pan+1)*np.pi/4)*1.414
    hz=lambda m:440*2**((m-69)/12)
    def keys(m,d,v):                      # электропиано
        t=np.arange(int((d+1.2)*SR))/SR; f=hz(m); e=np.exp(-t*1.1)*np.minimum(1,t/.006)*np.where(t>d,np.exp(-(t-d)*6),1)
        vib=1+.0012*np.sin(2*np.pi*4.6*t+m)
        ph=2*np.pi*f*np.cumsum(vib)/SR
        return v*e*(np.sin(ph+(.9*v+.25)*np.exp(-t*3.2)*np.sin(ph))+.10*np.exp(-t*14)*np.sin(ph*7)+.22*np.sin(ph*.998+.4*np.sin(ph)))
    def bell(m,d,v):
        t=np.arange(int((d+1.6)*SR))/SR; f=hz(m); ph=2*np.pi*f*t+.10*np.sin(2*np.pi*5*t)*np.minimum(1,t*2); return v*np.minimum(1,t/.012)*np.exp(-t*2.1)*(np.sin(ph)+.28*np.sin(2*ph)*np.exp(-t*4)+.1*np.sin(3*ph)*np.exp(-t*7))
    def bass(m,d,v):
        t=np.arange(int((d+.12)*SR))/SR; ph=2*np.pi*hz(m)*t; return v*np.minimum(1,t/.012)*np.where(t>d,np.exp(-(t-d)*40),1)*np.exp(-t*.5)*(np.sin(ph)+.32*np.sin(2*ph)+.10*np.sin(3*ph))
    A=[([57,60,64,65],38),([53,59,64,69],43),([55,59,62,64],36),([55,60,64,71],33)]     # Dm9 G13 Cmaj9 Am9
    B=[([57,60,64,65],38),([53,59,64,69],43),([55,59,62,67],40),([56,61,64,67],33)]     # Dm9 G13 Em7 A7
    tune={0:[(0,76,1.5),(1.5,74,.5),(2.5,72,1.5)],1:[(0.5,71,1),(2,69,2)],2:[(0,67,1.5),(2,71,.75),(2.75,74,1.25)],3:[(1,72,3)],
          4:[(0,76,1),(1,77,.5),(1.5,76,.5),(2.5,72,1.5)],5:[(.5,74,1),(2,71,2)],6:[(0,67,1),(1.5,71,1),(2.75,74,1.25)],7:[(.5,73,1.5),(2.5,69,1.5)]}
    sw=.09
    for b in range(bars):
        ch,r=(B if b%8>=4 else A)[b%4]; T=b*4*beat
        for k,(at,d,v) in enumerate([(0,2.2,.30),(2.5+sw,1.3,.22)]):
            for i,m in enumerate(ch): put(out,keys(m,d*beat,v),T+at*beat+i*.013+rng.uniform(0,.006),(i-1.5)*.22)
        for at,m,d,v in [(0,r,1.4,.42),(1.5+sw,r,.4,.28),(2.5+sw,r+7,.8,.32),(3.5+sw,r+12,.35,.2)]: put(out,bass(m if m>=33 else m+12,d*beat,v),T+at*beat)
        if b>=4 or True:
            q=b%8
            for at,m,d in tune[q]: put(out,bell(m+(12 if b>=8 else 0),d*beat,.13 if b>=8 else .19),T+at*beat+(sw*beat if at%1 else 0)+.012,.28 if at<2 else -.2)
        for at in [0,2.5+sw]+([3.75] if b%4==3 else []):
            t=np.arange(int(.34*SR))/SR; put(drums,.62*np.exp(-t*11)*np.sin(2*np.pi*(48*t+38*(1-np.exp(-t*32))/32*3)),T+at*beat)
            i=int((T+at*beat)*SR); j=(i+np.arange(int(.28*SR)))%N; duck[j]=np.minimum(duck[j],.68+.32*np.linspace(0,1,len(j))**.7)
        for at in [1,3]:
            t=np.arange(int(.26*SR))/SR; s=shape(rng.normal(size=len(t)),bp(700,5200))*np.exp(-t*19)*.55+.16*np.sin(2*np.pi*185*t)*np.exp(-t*26); put(drums,s*.5,T+at*beat+.012,.05)
        for k in range(8):
            at=k/2+(sw if k%2 else 0); t=np.arange(int(.09*SR))/SR; put(drums,shape(rng.normal(size=len(t)),hp(6500))*np.exp(-t*(60 if k%4!=3 else 34))*(.085 if k%2 else .055)*rng.uniform(.8,1.1),T+at*beat,.3)
    t=np.arange(N)/SR; out*=duck[:,None]
    out=room(out,1.7,4200,.26); x=out+room(drums,.5,6000,.1); x=shape(x,lambda f:lp(9500,1)(f)*hp(32,2)(f))
    x=np.tanh(x*.75/np.percentile(abs(x),99.7))*.95
    L=1/ (N/SR); w=(np.sin(2*np.pi*L*26*t)*.0009+np.sin(2*np.pi*L*7*t)*.0012)*SR*.12        # плёночное плавание высоты
    i=np.arange(N)+w; a=np.floor(i).astype(int); fr=(i-a)[:,None]; return x[a%N]*(1-fr)+x[(a+1)%N]*fr
def metro():
    N=36*SR; t=np.arange(N)/SR; P=36
    slow=lambda ks,ps:sum(np.sin(2*np.pi*k*t/P+p)/len(ks) for k,p in zip(ks,ps))
    v=1+.16*slow([1,2,5],[0,1.3,4]); n=lambda:np.stack([rng.normal(size=N)*.75+c for c in [rng.normal(size=N)*.65]*1 for _ in range(2)],1)
    unit=lambda x:x/np.std(x)
    low=unit(shape(n(),bp(32,150,2)))*1.0*(1+.3*slow([9,14,23],[0,2,1]))[:,None]
    mid=unit(shape(n(),bp(170,750,1)))*.52*(v**2)[:,None]
    air=unit(shape(n(),bp(900,4200,1)))*.17*(v**3)[:,None]
    ph=2*np.pi*np.cumsum(236*v)/SR; ph*=round(ph[-1]/(2*np.pi))*2*np.pi/ph[-1]                 # вой тягового двигателя
    whine=(np.sin(ph)+.5*np.sin(2*ph+.4)+.28*np.sin(5*ph)+.16*np.sin(7*ph))*.10*(.6+.4*slow([3,7],[1,2]))
    x=low+mid+air+whine[:,None]
    clack=np.zeros((N,2)); q=0
    while q<P-.4:                          # стыки рельсов: две тележки подряд
        for d,g in [(0,1),(.165,.8),(.5,.42),(.655,.36)]:
            s=np.arange(int(.2*SR))/SR; b=shape(rng.normal(size=len(s)),bp(90,900,1))*np.exp(-s*30); b=b/abs(b).max()*1.9+1.6*np.sin(2*np.pi*66*s)*np.exp(-s*21); k=(int((q+d)*SR)+np.arange(len(s)))%N; g2=g*rng.uniform(.8,1.1)
            clack[k,0]+=b*g2*1.0; clack[k,1]+=b*g2*.85
        q+=1.5+rng.uniform(-.03,.03)
    x+=room(clack,.7,2500,.5)*.8
    for c,d in [(11.5,2.6),(27,2.2)]:      # скрежет в повороте
        e=np.exp(-((t-c)/d*2.2)**2); fm=np.cumsum(2350+60*np.sin(2*np.pi*.7*t)+shape(rng.normal(size=N),lp(18))*900)/SR
        s=(np.sin(2*np.pi*fm)+.5*np.sin(2*np.pi*fm*1.497))*e*.10; x+=np.stack([s,s*.7],1)
    x=room(x,.9,3000,.22); return np.tanh(x/np.percentile(abs(x),99.5)*1.1)*.8
for n,f in [('music',music),('metro',metro)]:
    if n in sys.argv[1:]: x=f(); save(n+'.wav',x,0); print(n,len(x)/SR,'стык',float(abs(x[0]-x[-1]).max()),'обычный шаг',float(np.percentile(abs(np.diff(x[:,0])),99)))
