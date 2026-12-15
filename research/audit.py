"""Independent transcription of the reference experiment. Python 3.9+, stdlib."""
from itertools import combinations
from collections import Counter
from pathlib import Path
import hashlib
import json

ROOT = Path(__file__).resolve().parents[1]
MASK = 2**32-1


def integers(seed):
    z = seed & MASK
    while True:
        z = (z + 0x6D2B79F5) & MASK
        t = ((z ^ (z >> 15)) * (z | 1)) & MASK
        t ^= (t + ((t ^ (t >> 7)) * (61 | t))) & MASK
        yield t ^ (t >> 14)


def generate(number):
    stream = integers(number + 26823)

    def rand(a,b):
        return a + (next(stream)*(b-a+1) >> 32)

    kind = number % 4
    base = rand(5,10)
    remaining = 0
    arrivals = [0]
    while len(arrivals) < 48:
        if kind == 0:
            gap = rand(24,65)
        elif kind == 1:
            gap = base + rand(-3,3)
        elif kind == 2:
            if remaining:
                gap = rand(0,3)
                remaining -= 1
            else:
                gap = 0 if len(arrivals) == 1 else rand(45,118)
                remaining = rand(4,10)
        elif next(stream)/2**32 < .12:
            gap = rand(32,80)
        elif next(stream) < 2**31:
            gap = rand(0,3)
        else:
            gap = rand(4,10)
        arrivals.append(arrivals[-1]+gap)
    return arrivals


def simulate(times, cap, wait):
    # Accumulate a batch one arrival at a time until full or its timer expires.
    clock = i = 0
    lat = []
    while i < len(times):
        end = i+1
        timer = max(clock, times[i]+wait)
        while end < len(times) and end-i < cap and times[end] <= timer:
            end += 1
        clock = (max(clock,times[end-1]) if end-i == cap else timer) + 8 + 3*(end-i)
        lat.extend(clock-a for a in times[i:end])
        i = end
    return sum(x>32 for x in lat), sum(lat)


def subset(times, cap, wait):
    count = 0
    for n in range(1,7):
        for ids in combinations(range(len(times)), n):
            count += 1
            # For <=4 the eager rule can split the arrivals, but a first
            # batch plus the entire remainder takes <=28 ms of service.
            if n <= 4:
                continue
            t = [times[i]-times[ids[0]] for i in ids]
            if simulate(t,cap,wait)[0] > simulate(t,4,12)[0]:
                return dict(checked=count, indices=[i+1 for i in ids], arrivals=t)


def main():
    source = ROOT/'original'/'Batch_Window_Experiment.html'
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    assert digest == '06c565897fe47dfde8b546373a7c37b9ebe70b18fb59f1255e465f10fada051d'
    train = [generate(i) for i in range(256)]

    def score(c,w):
        late, latency = map(sum, zip(*(simulate(a,c,w) for a in train)))
        return dict(late=late, sum=latency, cap=c, wait=w)

    grid = sorted((score(c,w) for c in range(2,9) for w in range(46)),
                  key=lambda row:tuple(row.values()))
    winner = grid[0]
    pair = winner['cap'], winner['wait']
    assert pair == (5,0) and winner['late'] == 1859 and score(4,12)['late'] == 2330
    results = []
    for i in range(20000,21024):
        t = generate(i)
        baseline, winner_sum = simulate(t,4,12), simulate(t,*pair)
        results.append((i,baseline[0]-winner_sum[0],*baseline,*winner_sum))
    ids, delta, old, olds, new, news = zip(*results)
    outcomes = Counter((x>0)-(x<0) for x in delta)
    assert (sum(old),sum(new),outcomes[1],outcomes[0],outcomes[-1]) == (9157,7348,500,466,58)
    worst = ids[delta.index(min(delta))]
    best = ids[delta.index(max(delta))]
    totals = dict(base=sum(old), win=sum(new), bSum=sum(olds), wSum=sum(news),
                  better=outcomes[1], tie=outcomes[0], worse=outcomes[-1], worst=worst, best=best)
    print(totals, flush=True)
    case = subset(generate(worst),*pair)
    assert worst == 20750 and case == dict(checked=4830091,indices=[3,4,5,6,8,9],arrivals=[0,0,0,1,5,8])
    print(case)
    report = dict(sha256=digest,referenceTrain=score(4,12),winner=winner,test=totals,subset=case,grid=grid)
    (ROOT/'results'/'audit.json').write_text(json.dumps(report,indent=2)+'\n')


if __name__ == '__main__':
    main()
