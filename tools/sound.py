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
def ride(t):                              # скорость поезда 0..1 за петлю: станция, разгон, перегон, торможение
    e=lambda a,b:(lambda u:u*u*(3-2*u))(np.clip((t-a)/(b-a),0,1))
    return e(2.0,9.5)*(1-e(26.5,33.4))
def crowd(P):                             # разговор пассажиров: синтезированные голоса из гласных и согласных, слов в них нет
    sr=11025; N=P*sr; g=np.random.default_rng(21); out=np.zeros((N,2)); t=np.arange(N)/sr
    V=[(730,1150,2500),(480,900,2450),(340,750,2300),(500,1750,2500),(300,2150,2900),(340,1450,2350),(620,1350,2500)]
    for who in range(11):
        low=who%2==0; base=g.uniform(95,135) if low else g.uniform(175,235); far=g.uniform(.45,1); scale=1 if low else 1.15
        kt,kv,kf,ka=[0.],[V[0]],[base],[0.]; at=g.uniform(0,2.5); cons=np.zeros(N)
        while at<P-1.2:                    # фраза, затем пауза
            m=int(g.integers(5,15)); rate=g.uniform(.13,.20)
            for i in range(m):
                d=rate*g.uniform(.7,1.6)
                if at+d>P-.5: break
                f=base*(1.13-.28*i/m+g.uniform(-.07,.09)); vow=V[g.integers(len(V))]; a=g.uniform(.6,1)
                for q,z in [(0,.12),(.3,1),(.7,.9),(.97,.15)]: kt.append(at+d*q); kv.append(vow); kf.append(f); ka.append(a*z)
                if g.random()<.55:
                    j=int(at*sr); n=int(g.uniform(.03,.07)*sr); cons[j:j+n]+=g.normal(size=n)*np.hanning(n)*.16
                at+=d
            kt.append(at+.03); kv.append(vow); kf.append(f); ka.append(0); at+=g.uniform(.4,2.6); kt.append(at-.02); kv.append(vow); kf.append(f); ka.append(0)
        f0=np.interp(t,kt,kf)*(1+.012*np.sin(2*np.pi*5.1*t+who)); am=np.interp(t,kt,ka); F=[np.interp(t,kt,[v[i]*scale for v in kv]) for i in range(3)]; ph=2*np.pi*np.cumsum(f0)/sr; x=np.zeros(N)
        for k in range(1,34):
            h=k*f0; res=sum(a/(1+((h-c)/b)**2) for c,b,a in zip(F,(75,95,140),(1,.62,.28))); x+=np.sin(ph*k+k*k*.7)*(res+.03)/k**.55*(h<4300)
        x=(x*am+cons)*far; p=g.uniform(-.85,.85); out[:,0]+=x*np.cos((p+1)*np.pi/4); out[:,1]+=x*np.sin((p+1)*np.pi/4)
    M=P*SR; Z=np.fft.rfft(out,axis=0); big=np.zeros((M//2+1,2),complex); big[:len(Z)-1]=Z[:-1]; y=np.fft.irfft(big,M,axis=0)*M/N
    y=room(shape(y,bp(170,3000,1)),.6,2800,.7); return y/np.std(y)
def metro():
    P=36; N=P*SR; t=np.arange(N)/SR; v=ride(t); unit=lambda x:x/np.std(x); pan=lambda s,p=0:np.stack([s*np.cos((p+1)*np.pi/4),s*np.sin((p+1)*np.pi/4)],1)*1.414
    slow=lambda ks,ps:sum(np.sin(2*np.pi*k*t/P+q)/len(ks) for k,q in zip(ks,ps))
    def n(): c=rng.normal(size=N); return np.stack([rng.normal(size=N)*.7+c*.7 for _ in range(2)],1)
    x=np.zeros((N,2)); hits=np.zeros((N,2))
    def put(buf,s,at,p=0,g=1): k=(int(at*SR)+np.arange(len(s)))%N; buf[k]+=pan(s*g,p)
    # фон: гул вагона растёт со скоростью, шипящего верха мало, он только подложка
    sway=1+.22*slow([9,14,23],[0,2,1])
    x+=unit(shape(n(),bp(38,170,2)))*(.08+.26*v**1.2*sway)[:,None]
    x+=unit(shape(n(),bp(190,620,2)))*(.03+.07*v**1.5*(1+.2*slow([5,11],[1,3])))[:,None]
    x+=unit(shape(n(),bp(800,3000,1)))*(.014+.034*v**2)[:,None]
    x+=crowd(P)*(.15+.03*v)[:,None]        # на ходу говорят чуть громче
    # мотор: вой поднимается при разгоне и опускается при торможении, на перегоне тише
    acc=np.gradient(v,1/SR); pull=np.clip(abs(acc)/.16,0,1); ph=2*np.pi*np.cumsum(95+560*v)/SR
    w=sum(a*np.sin(ph*k+q) for k,a,q in [(1,1,0),(2,.62,.4),(3,.36,1.1),(4.02,.16,2),(6.01,.10,.7)])
    x+=pan(w*(.03+.21*pull)*np.clip(v*9,0,1)*(1+.12*np.sin(2*np.pi*7*t)),.1)
    # колёса на стыках: рельс 25 м, четыре оси соседних тележек. Место удара считаем по пройденному пути, поэтому ритм ускоряется вместе с поездом
    road=np.cumsum(v)*17/SR
    def knock():
        q=np.arange(int(.34*SR))/SR; f=rng.uniform(.96,1.04)
        s=1.25*np.sin(2*np.pi*(62*q+26*(1-np.exp(-q*38))/38))*np.exp(-q*17)
        for hz,a,d in [(205,.85,26),(415,.62,34),(790,.40,46),(1340,.24,60),(2250,.13,85)]: s+=a*np.sin(2*np.pi*hz*f*q+rng.uniform(0,6))*np.exp(-q*d)
        return (s+shape(rng.normal(size=len(q)),bp(260,2600,1))*np.exp(-q*52)*.9)*np.minimum(1,q/.0015)
    for m in np.arange(3,road[-1],25):
        for d,g in [(0,1),(2.1,.86),(7.4,.62),(9.5,.54)]:
            k=np.searchsorted(road,m+d)
            if k<N and v[k]>.07: put(hits,knock(),k/SR,-.25 if d<5 else .3,g*(.45+.55*v[k])*rng.uniform(.92,1.08))
    x+=room(hits,.45,2600,.35)*1.7
    # поручни и стёкла мелко дребезжат после ударов
    e=shape(abs(hits).mean(1),lp(7)); x+=unit(shape(n(),bp(2600,5200,2)))*(np.clip(e,0,None)/e.max()*.07)[:,None]
    # скрип: в повороте и перед остановкой
    for a,b,f0,f1,g in [(15.2,18.0,2050,2180,.075),(30.6,33.5,2350,1650,.12)]:
        u=np.clip((t-a)/(b-a),0,1); en=np.sin(np.pi*u)**.8*(1+.35*shape(rng.normal(size=N),lp(14))*90); fr=2*np.pi*np.cumsum(f0+(f1-f0)*u+shape(rng.normal(size=N),lp(16))*1100)/SR
        x+=pan((np.sin(fr)+.45*np.sin(fr*1.503)+.25*np.sin(fr*2.01))*np.clip(en,0,2)*g,-.35)
    # станция: воздух, двери, сигнал из двух нот, двери закрылись
    def hiss(sec,g,at): q=np.arange(int(sec*SR))/SR; put(x,shape(rng.normal(size=len(q)),bp(1500,6500,1))*np.minimum(1,q/.03)*np.exp(-q*3.4/sec)*g,at,.2)
    def slide(sec,at,end): 
        q=np.arange(int(sec*SR))/SR; put(x,unit(shape(rng.normal(size=len(q)),bp(240,1500,1)))*np.sin(np.pi*np.clip(q/sec,0,1))**.6*(1+.5*np.sin(2*np.pi*31*q))*.17,at,-.3)
        for d in (0,.07): put(x,knock(),at+sec-.03+d,-.3+d*6,end*(1 if d==0 else .6))
    hiss(1.0,.75,33.55); slide(.75,34.35,.55)
    for at,hz in [(.12,659.26),(.60,523.25)]:
        q=np.arange(int(1.5*SR))/SR; put(chime:=np.zeros((N,2)),sum(a*np.sin(2*np.pi*hz*k*q)*np.exp(-q*d) for k,a,d in [(1,1,3.2),(2,.34,4.5),(3,.16,7),(4.2,.07,12)])*np.minimum(1,q/.004)*.40,at); x+=room(chime,.8,3200,.25)
    slide(.70,1.15,.95); hiss(.6,.45,1.95)
    x=room(x,.35,2600,.14); x=shape(x,hp(30))*(1+.8*(1-v))[:,None]; return np.tanh(x*LOUD)*.9
LOUD=.40
for n,f in [('music',music),('metro',metro)]:
    if n in sys.argv[1:]: x=f(); save(n+'.wav',x,0); print(n,len(x)/SR,'стык',float(abs(x[0]-x[-1]).max()),'обычный шаг',float(np.percentile(abs(np.diff(x[:,0])),99)))
