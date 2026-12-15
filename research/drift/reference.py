"""Integer replay of the 03c rate bound, full reserve and 03d one-gap cap.

JavaScript supplies exogenous samples, arrivals and the schedule to check.
Independently update every job, observation, rate bound and completion.
Enumerate integer budgets in place of the JS monotone search.
"""
import json
from pathlib import Path
import subprocess


def replay(case, mode):
    jobs = case['jobs']
    inputs = [0] * len(jobs)
    times = [[] for _ in jobs]
    hold = [(j['prompt'] + 143) // 16 for j in jobs]
    active, history, log = [], [], []
    now, head, spent = 0, 0, 0
    while head < len(jobs) or active:
        if not active:
            now = max(now, jobs[head]['arrival'])
        while head < len(jobs) and jobs[head]['arrival'] <= now and len(active) < 8:
            if sum(hold[i] for i in active) + hold[head] > 160:
                break
            active.append(head)
            head += 1
        decode = [i for i in active if inputs[i] == jobs[i]['prompt']]
        prefill = sorted((i for i in active if i not in decode),
                         key=lambda i: (jobs[i]['prompt']-inputs[i], i))
        gaps = {i: 2100 if jobs[i]['tier'] else 1800 for i in decode if times[i]}
        bound = 8
        if mode != 'ceiling':
            for t, z in history[-12:]:
                bound = min(bound, z + (now-t+11999)//12000)
        for n in range(256 if prefill else 0, -1, -1):
            rem = n
            assigned = {}
            for i in prefill:
                assigned[i] = min(rem, jobs[i]['prompt']-inputs[i])
                rem -= assigned[i]
            tokens = n - rem
            pages = sum((inputs[i]+assigned[i]+15)//16 for i in prefill)
            pages += sum((inputs[i]+len(times[i])+16)//16 for i in decode)
            base = 660 + 9*tokens + 55*len(decode) + 2*pages
            pred = base + (n*n+511)//512 + (bound*n+7)//8 + 32
            max_time = base + (n*n+511)//512 + n + 32
            if any(pred > g for g in gaps.values()):
                continue
            if mode == 'cap1' and sum(max_time > g for g in gaps.values()) > 1-spent:
                continue
            break
        else:
            raise AssertionError('No feasible launch')
        z, delay = case['bins'][now//12000]
        residual = (tokens*z+7)//8 + delay
        end = now + base + (tokens*tokens+511)//512 + residual
        log.append([now, end, n, tokens, pages, bound])
        if tokens:
            reading = residual + case['noise'][now//1000]
            history.append((now, max(0, min(8, 8*(reading+8)//tokens))))
        for i in prefill:
            inputs[i] += assigned[i]
        for i in decode:
            if i in gaps and end-times[i][-1] > gaps[i]:
                spent += 1
            times[i].append(end)
        active = [i for i in active if len(times[i]) < jobs[i]['length']]
        now = end
    return log, times


script = """
import {arrivals,field} from './src/drift/world.mjs';
import {runDrift} from './src/drift/engine.mjs';
import {boundedRun} from './src/drift/limited.mjs';
for(let i=0;i<4;i++){
  const seed=13200000+i,world=field(seed,i),jobs=arrivals(seed,i%2,32);
  const bins=Array.from({length:250},(_,k)=>{const {z,delay}=world.at(k*12000);return [z,delay]});
  const noise=Array.from({length:3000},(_,k)=>world.error(k*1000));
  const data={jobs,bins,noise};
  for(const mode of ['ceiling','track','cap1']){
    const r=mode==='cap1'?boundedRun(jobs,world,1,{record:true}):runDrift(jobs,world,{mode},{record:true});
    data[mode]=[r.events.map(t=>[t.start,t.end,t.budget,t.input,t.pages,t.upper]),r.outputs];
  }
  console.log(JSON.stringify(data));
}
"""
records = subprocess.check_output(['node', '--input-type=module', '-e', script],
                                  cwd=Path(__file__).resolve().parents[2], text=True).splitlines()
assert len(records) == 4
launches = emissions = 0
for record in records:
    inputs = json.loads(record)
    for policy in ('ceiling', 'track', 'cap1'):
        steps, outputs = replay(inputs, policy)
        assert steps == inputs[policy][0] and outputs == inputs[policy][1], policy
        launches += len(steps)
        emissions += sum(map(len, outputs))
print(f'Independent drift replay matched {launches} launches and {emissions} emissions in 12 schedules.')
