"""04d. Independent CPU challenge capture using the scalar reference scheduler."""
import math
import random
import signal
import subprocess
import sys
import time
from reference import Path, check, digest, traffic, read, hashlib, json

folder,binary = [Path(p).resolve() for p in sys.argv[1:3]]
for path in (folder,binary):
    assert Path('build').resolve() in path.parents
meta = read('data/calibration/development.json')
assert hashlib.sha256(binary.read_bytes()).hexdigest()==meta['binary']
def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()
assert sha(folder/'predictions.json')==sys.argv[3]
pred = read(folder/'predictions.json')
assert all(sha(p)==h for p,h in pred['inputs'].items())
order = list(range(16100000,16100064))
random.Random(16300000).shuffle(order)
records = []
calls = 0
def stop(signum,frame):
    raise TimeoutError
signal.signal(signal.SIGALRM,stop)
signal.alarm(120)
start = time.monotonic()
with subprocess.Popen([binary],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as device:
    try:
        for _ in range(64):
            device.stdin.write('7 8 16 4 16 16 16 16\n')
            device.stdin.flush()
            assert len(device.stdout.readline().split())==7
        for seed in order:
            row = dict(seed=seed,workload=digest(traffic(seed)),rule='point',ns=[])
            assert row['workload']==pred['rows'][seed-16100000]['workload']
            row['values']=check(row,device)
            records.append(row)
            calls+=len(row['ns'])
            assert calls*3<=120000
    finally:
        device.stdin.close()
        assert device.wait(timeout=10)==0
signal.alarm(0)
info = dict(identity=meta['identity'],binary=meta['binary'],predictions=sys.argv[3],calls=calls,
            elapsedMs=round((time.monotonic()-start)*1000))
with (folder/'observations.json').open('x') as f:
    json.dump(dict(info=info,records=records),f,separators=(',',':'))
    f.write('\n')
print(info)
