"""Independent microsecond clock and resource accounting for Stream study 02.

Only workloads and declarative rules cross into this oracle. Search integer
budgets by enumeration, never by the JS predictor. Compare all emissions.
"""
import json
import subprocess
from pathlib import Path


def solve(jobs, rule):
    n = len(jobs)
    now = jobs[0]['arrival']
    arrival = [j['arrival'] for j in jobs]
    prompt = [j['prompt'] for j in jobs]
    pages = [(p+143)//16 for p in prompt]
    used = [0]*n
    emitted = [[] for _ in jobs]
    steps = []
    active = []
    head = 0
    while head < n or active:
        if not active:
            now = max(now, arrival[head])
        if not active or not rule.get('closed'):
            while head < n and arrival[head] <= now and len(active) < 8:
                if pages[head] + sum(pages[i] for i in active) > 160:
                    break
                active.append(head)
                head += 1
        decode = [i for i in active if used[i] == prompt[i]]
        waiting = [i for i in active if used[i] != prompt[i]]
        if rule['order'] == 'short':
            waiting.sort(key=lambda i: prompt[i]-used[i])
        assert rule['order'] in ('short', 'share', 'fifo')
        scope = rule.get('scope')
        protect = False
        for i in decode:
            times = emitted[i]
            if not times or not scope:
                continue
            passing = times[0] <= arrival[i]+24000 and all(
                y-x <= 1800 for x,y in zip(times,times[1:]))
            if scope == 'all' or passing:
                protect = True
        cap = rule['cap'] if waiting else 0
        def launch(budget):
            rem = budget
            delta = [0]*n
            for k,i in enumerate(waiting):
                jobs_left = len(waiting)-k
                share = (rem+jobs_left-1)//jobs_left if rule['order']=='share' else rem
                delta[i] = min(share, prompt[i]-used[i])
                rem -= delta[i]
            occupancy = sum((15+used[i]+delta[i]+len(emitted[i])+(i in decode))//16
                            for i in active)
            return 660+2*occupancy+55*len(decode)+9*sum(delta), delta
        if protect and cap:
            cap = max((b for b in range(cap+1) if launch(b)[0]+rule['reserve']<=1800), default=0)
        duration,delta = launch(cap)
        now += duration
        steps.append([now,cap])
        for i in decode:
            emitted[i].append(now)
        for i in waiting:
            used[i] += delta[i]
        active = [i for i in active if len(emitted[i]) < jobs[i]['length']]
    return emitted,steps


def main():
    program = """
    import {stream} from './src/stream/engine.mjs';
    import {streamTraffic} from './src/stream/traffic.mjs';
    import {read} from './research/stream/common.mjs';
    const rules={...read('study').rules,...read('diagnostics').rules};
    for(const [kind,seed] of [[0,2300404],[1,2300021],[2,2300002],[3,2300003],[4,2400000],[5,2400001]]){
      const jobs=streamTraffic(kind,seed);
      for(const rule of Object.values(rules)){
        const {events,outputs}=stream(jobs,rule,{},{record:true});
        console.log(JSON.stringify({jobs,rule,outputs,steps:events.map(e=>[e.end,e.budget])}));
      }
    }
    """
    lines = subprocess.check_output(['node','--input-type=module','-e',program],
                                    cwd=Path(__file__).resolve().parents[2],text=True).splitlines()
    count = 0
    for line in lines:
        row = json.loads(line)
        outputs,steps = solve(row['jobs'], row['rule'])
        assert outputs == row['outputs'] and steps == row['steps'], row['rule']
        count += len(steps)
    assert len(lines)==60
    print('Independent Python replay matched every emission and',count,'launches in 60 schedules.')


if __name__ == '__main__':
    main()
