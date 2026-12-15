"""Independent CPU-only reference for Phase 05. Account by context lengths,
multisets of prefix identities and a cold list, without any physical page IDs.
"""
from pathlib import Path
from collections import Counter
import csv
import json
import math
import hashlib

def traffic(seed, regime):
    state = seed
    def u():
        nonlocal state
        state = (state + 0x6D2B79F5) % (1<<32)
        v = (state ^ (state >> 15)) * (state | 1) % (1<<32)
        v ^= (v+(v ^ (v >> 7))*(v | 61)) % (1<<32)
        return (v ^ (v >> 14))/(1<<32)
    result, arrival = [], 0
    for i in range(32):
        if i:
            r = u()
            dt = (r*1300 if i%6 else 21000+r*24000) if regime%2 else -math.log1p(-r)*6600
            arrival += int(.5+dt)
        group, prefix = None, 0
        if u()<.8:
            group = (i//4*4 if regime>=6 else 0)+(0 if u()<.6 else 1+int(u()*3))
            prefix = 64 if group%2 else 96
        prompt = prefix+12+int(117*u()**1.7)
        chance = [.08,.35,.82,.03 if i<16 else .82][regime//2]
        length = 64+int(u()*65) if u()<chance else 4+int(u()**1.5*29)
        result.append(dict(id=i,arrival=arrival,prompt=prompt,limit=128,group=group,prefix=prefix,length=length))
    return result

def simulate(jobs, rule, capacity, individual=None):
    block = lambda n: (n+15)//16
    share = rule in ('prefix','shared')
    n = len(jobs)
    arrivals = [j['arrival'] for j in jobs]
    prompts = [j['prompt'] for j in jobs]
    lens = [0]*n
    high = [0]*n
    faults, rebuilt = [0]*n, [0]*n
    emission = [[] for _ in jobs]
    active,waiting,cold,refs = [],[],[],Counter()
    def keys(i):
        return [(jobs[i]['group'],k) for k in range(jobs[i]['prefix']//16)] if share else []
    chains = [keys(i) for i in range(n)]
    def release(i):
        for key in reversed(chains[i][:lens[i]//16]):
            refs[key]-=1
            if refs[key]==0:
                del refs[key]
                cold.append(key)
        lens[i]=0
        active.remove(i)
    def pinned():
        return sum(block(lens[i]) for i in active)-sum(refs.values())+len(refs)
    def goal(i):
        return prompts[i]+len(emission[i])
    def claim(i):
        observed=len(emission[i])+1
        if rule in ('reserve','prefix'):
            total=128
        elif rule=='eager':
            total=observed
        elif rule=='fixed':
            total=max(48,observed)
        else:
            median=sorted(history)[(len(history)-1)//2]
            amount=min(128,median+8*pressure)
            total=amount if amount>=observed else min(128,observed+15)
        return block(prompts[i]+total)

    t=arrivals[0]
    head=pressure=0
    wait=False
    history=[32]*4
    steps=evictions=hits=recomputed=replaced=peak=alloc=0
    while active or waiting or head<n:
        if not active and not waiting:
            t=max(t,arrivals[head])
        while head<n and arrivals[head]<=t:
            waiting.append(head)
            head+=1
        found=lost=0
        if not wait and waiting and len(active)<8 and all(lens[i]==goal(i) for i in active):
            j=waiting[0]
            reuse=[]
            for key in chains[j]:
                if key not in refs and key not in cold:
                    break
                reuse.append(key)
            commitment=sum(claim(i) for i in active)+claim(j)
            duplicate=sum(refs.values())-len(refs)+sum(k in refs for k in reuse)
            if commitment-duplicate<=capacity:
                waiting.pop(0)
                active.append(j)
                active.sort()
                for key in reuse:
                    if key in cold:
                        cold.remove(key)
                    refs[key]+=1
                found=len(reuse)
                lens[j]=16*found
                high[j]=max(high[j],lens[j])
        while True:
            work={i:min(64,goal(i)-lens[i]) if lens[i]!=goal(i) else 1 for i in active}
            new=sum(block(lens[i]+v)-block(lens[i]) for i,v in work.items())
            if pinned()+new<=capacity:
                break
            assert len(active)>1
            faults[active[-1]] += 1
            waiting.append(active[-1])
            waiting.sort()
            release(active[-1])
            lost+=1
            wait=True
            pressure=8
        drop=max(0,len(cold)+pinned()+new-capacity)
        del cold[:drop]
        ready=[i for i in active if lens[i]==goal(i)]
        inputs=0
        for i,m in work.items():
            if i not in ready:
                inputs+=m
                extra=min(m,max(0,high[i]-lens[i]))
                recomputed+=extra
                rebuilt[i]+=extra
            for key in chains[i][lens[i]//16:(lens[i]+m)//16]:
                assert key not in refs and key not in cold
                refs[key]+=1
            lens[i]+=m
            high[i]=max(high[i],lens[i])
        assert pinned()+len(cold)<=capacity
        peak=max(peak,pinned())
        logical=sum(block(lens[i]) for i in active)
        t+=660+9*inputs+55*len(ready)+2*logical+4*new+found+3*drop+40*lost
        hits+=found
        steps+=1
        replaced+=drop
        evictions+=lost
        alloc+=new
        for i in reversed(ready):
            emission[i].append(t)
            if len(emission[i])==jobs[i]['length']:
                release(i)
                history=(history+[len(emission[i])])[-16:]
                wait=False
                pressure=max(0,pressure-1)
    assert not refs and not any(lens)
    first=[a[0]-b for a,b in zip(emission,arrivals)]
    gaps=[max([0]+[y-x for x,y in zip(a,a[1:])]) for a in emission]
    if individual is not None:
        individual.extend(zip(first,gaps,faults,rebuilt))
    return dict(duration=t-arrivals[0],firstSum=sum(first),steps=steps,evictions=evictions,
                recomputed=recomputed,hits=hits,replaced=replaced,peak=peak,blocks=alloc,
                decoded=sum(map(len,emission)),maxGap=max(gaps),stalled=sum(g>2000 for g in gaps),
                good=sum(f<=36000 and g<=2000 for f,g in zip(first,gaps)))

root=Path('results/memory')
def verify():
    counts=Counter()
    with (root/'impact.csv').open() as f:
        paired={(int(r['seed']),int(r['request_index'])):r for r in csv.DictReader(f)}
    assert len(paired)==9216
    lock=json.loads((root/'freeze.json').read_text())
    assert lock['rules']['feedback']['rule']==dict(type='feedback',quantile=.5,victim='newest')
    for name in ['episodes','capacity']:
        inputs=json.loads((root/('inputs.json' if name=='episodes' else 'capacity.json')).read_text())
        digests={r['seed']:r['id'] for r in (inputs if name=='episodes' else inputs['profiles'])}
        with (root/(name+'.csv')).open() as f:
            for row in csv.DictReader(f):
                seed,pages=int(row['seed']),int(row['pages'])
                if name=='episodes':
                    if row['variant']!='capacity' or seed%100000>=4 or pages not in (32,64):
                        continue
                    rule=row['policy']
                else:
                    rule=row['rule']
                    if (rule,pages,row['keyPercent']) not in [('reserve',128,'all'),('shared',64,'100')]:
                        continue
                jobs=traffic(seed,int(row['regime']))
                encoded=json.dumps(jobs,separators=(',',':')).encode()
                assert hashlib.sha256(encoded).hexdigest()==digests[seed],seed
                individual=[]
                for key,v in simulate(jobs,rule,pages,individual).items():
                    assert int(row[key])==v,(seed,rule,pages,key,v,row[key])
                if name=='capacity':
                    kind='baseline' if rule=='reserve' else 'shared'
                    for i,(first,gap,faults,extra) in enumerate(individual):
                        r=paired[seed,i]
                        assert int(r[kind+'_first_us'])==first and int(r[kind+'_gap_us'])==gap
                        assert int(r[kind+'_pass'])==int(first<=36000 and gap<=2000)
                        if kind=='shared':
                            assert int(r['evictions'])==faults and int(r['recomputed'])==extra
                counts[name]+=1
    case=json.loads((root/'cases.json').read_text())
    for i,k in enumerate('ab'):
        result=simulate(case['reduced']['jobs'],'shared',case['full']['pages']+i)
        for key,value in result.items():
            assert case['reduced'][k][key]==value
    assert counts=={'episodes':96,'capacity':576}
    print('Python matched 96 memory runs, 576 capacity runs including 9,216 request pairs, plus both sides of the reduced case.')
if __name__=='__main__':
    verify()
