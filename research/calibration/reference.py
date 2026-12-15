"""Independent reconstruction of both CPU experiments from the recorded nanoseconds.

Recreate the workload stream and allocation by scalar arithmetic. Validate
the full sequence of native inputs, private EOS boundaries and CSV outcomes.
"""
import csv
import hashlib
import json
import math
from pathlib import Path

def read(path):
    return json.loads(Path(path).read_bytes())

def digest(x):
    return hashlib.sha256(json.dumps(x,separators=(',',':')).encode()).hexdigest()

def traffic(seed):
    z = seed
    def uniform():
        nonlocal z
        z = (z + 0x6d2b79f5) & 0xffffffff
        t = ((z ^ (z >> 15)) * (z | 1)) & 0xffffffff
        t ^= (t + (t ^ (t >> 7)) * (t | 61)) & 0xffffffff
        return (t ^ (t >> 14))/4294967296
    now, jobs = 0, []
    for i in range(24):
        if i:
            u = uniform()
            gap = (60*u if i%6 else 1400+1600*u) if seed%2 else -math.log1p(-u)*430
            now += math.floor(gap+.5)
        prompt = 48+int(145*uniform()**2) if seed%4>=2 else 8+int(41*uniform())
        jobs.append(dict(id=i,arrival=now,prompt=prompt,limit=32,length=4+int(21*uniform())))
    return jobs

lock = read('data/calibration/freeze.json')
tile = lock['fits'][lock['selected']]
assert tile['key']=='tile'
margin = read('data/uncertainty/predictions.json')['margin']

def allowance(rule, top, history, decodes, live):
    cap = {'small':4,'mid':16,'large':32}
    if rule in cap or not live:
        return min(top,cap.get(rule,32))
    eligible = 0
    for n in range(1, top+1):
        count = n+len(decodes)
        work = sum(decodes)+len(decodes)+sum(range(history+1,history+n+1))
        factors = (1, count//4, count%4, 1+len(decodes), work/100)
        us = max(1,math.floor(sum(a*b for a,b in zip(tile['beta'],factors))+.5))
        factor = {'point':1,'upper':tile['multiplier'],'margin':92/(92-margin)}[rule]
        if math.ceil(us*factor) <= 92:
            eligible = n
    return eligible

def check(entry, device=None):
    jobs = traffic(entry['seed'])
    assert digest(jobs)==entry['workload']
    n = len(jobs)
    held = [(j['prompt']+47)//16 for j in jobs]
    prompts = [j['prompt'] for j in jobs]
    answers,inputs,active = [[] for j in jobs],[0]*n,[]
    now,head,events = 0,0,[]
    while head<n or active:
        if not active:
            now = max(now,jobs[head]['arrival'])
        while head<n and jobs[head]['arrival']<=now and len(active)<8:
            if held[head]+sum(held[i] for i in active)>96:
                break
            active.append(head)
            head += 1
        ready = [i for i in active if inputs[i]==prompts[i]]
        first = next((i for i in active if i not in ready),None)
        ctx = [inputs[i]+len(answers[i]) for i in ready]
        prior = inputs[first] if first is not None else 0
        top = min(32,prompts[first]-prior) if first is not None else 0
        p = allowance(entry['rule'],top,prior,ctx,any(answers[i] for i in ready))
        events.append(dict(prompt=p,prior=prior if p else 0,past=ctx))
        if device:
            assert len(events)<=20000
            device.stdin.write(' '.join(map(str,[3,p,prior if p else 0,len(ctx),*ctx]))+'\n')
            device.stdin.flush()
            entry['ns'].append(list(map(int,device.stdout.readline().split())))
        times=entry['ns'][len(events)-1]
        assert len(times)==3 and all(t>0 for t in times)
        now += max(1,(sorted(times)[1]+500)//1000)+3
        if p:
            inputs[first]+=p
        for i in ready:
            answers[i].append(now)
            if len(answers[i])==jobs[i]['length']:
                active.remove(i)
    if device:
        entry['launches']=digest(events)
    assert len(events)==len(entry['ns']) and not active and head==n and inputs==prompts and digest(events)==entry['launches']
    stalled=passed=late=first_sum=0
    for j,a in zip(jobs,answers):
        dt=a[0]-j['arrival']
        bad=sum(y-x>95 for x,y in zip(a,a[1:]))
        stalled+=bad>0
        late+=bad
        passed+=dt<=3000 and not bad
        first_sum+=dt
    return passed,stalled,first_sum,now,late

def rows(name):
    with open('results/'+name+'/episodes.csv',newline='') as f:
        return {(int(r['seed']),r['rule']):r for r in csv.DictReader(f) if r.get('service','native')=='native'}

if __name__ == "__main__":
    calls=0
    for key,entryfile in [('calibration','schedules'),('uncertainty','observations')]:
        data=read('data/'+key+'/'+entryfile+'.json')
        table=rows(key)
        records=data if key=='calibration' else data['records']
        assert len(records)==320
        for entry in records:
            value=check(entry)
            row=table[entry['seed'],entry['rule']]
            if key=='calibration':
                fields=['success','stalled','first_sum_us','duration_us','late_gaps']
            elif entry['repeat']:
                fields=['repeatGood','repeatStalled']
            else:
                fields=['good','stalled','firstSumUs','durationUs']
            assert value[:len(fields)]==tuple(int(row[k]) for k in fields)
            calls+=len(entry['ns'])
        print(key,len(records),'CPU-timed schedules matched')
    print('Matched',calls,'launch shapes across both captures')
