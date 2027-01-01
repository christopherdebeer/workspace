# Does the power switch stay off while the 3 V line empties? A simple model of the parts, not a measurement.
import itertools
def off(R,C,Cv,qod,V0,I,th,bor,gpio):
    dt=5e-6; v=V0; on=V0; t=0; drive=True; opened=False; lo=9; peak=0
    while t<.6:
        if v<bor: drive=False                                   # the chip resets and lets go of D30
        d=(v-on)/R-(on/750e3 if on<.35 else 0)-(on/(1e3+gpio) if drive else 0); on+=d/C*dt
        if on<th: opened=True
        v+=((V0-v)/1.0 if not opened else -v/qod-(I if v>1.6 else 0))/Cv*dt; v=min(v,V0)
        if opened and not drive: lo=min(lo,on); peak=max(peak,on)
        t+=dt
        if v<.02: break
    return max(peak-th,-9),peak,t*1e3                            # how far the line climbs back past where it opened
sets={'first try: 100k, 1 uF':((99e3,),(.4e-6,1.1e-6)),'chosen: 1M, 100 nF':((.99e6,),(.07e-6,.11e-6))}
for n,(Rs,Cs) in sets.items():
    r=[(off(*c),c) for c in itertools.product(Rs,Cs,(20e-6,50e-6),(100,220),(1.8,2.0,3.2),(0,8e-3),(.35,.6,1.0),(1.62,1.75),(150,500))]
    m,c=max(r); print(f'{n}: worst line voltage after the chip lets go {m[1]:.2f} V where the switch opens at {c[6]} V, margin {-m[0]:.2f} V (cell {c[4]} V); empty in {max(x[0][2] for x in r):.0f} ms at most')
print('Holding on: 1M carrying 10 nA (U7) + 30 nA (D5) + 50 nA (D30, allowance) loses %.2f V'%(1e6*90e-9))
print('Switching on: cell 2.0 V less 0.7 V in D5 = 1.3 V, U7 needs 1.0 V')
