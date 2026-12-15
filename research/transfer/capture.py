"""Paired single-block challenge. A capture is always written to a new local folder."""
import sys
import time
import signal
import random
import subprocess
import tempfile
import platform
from contextlib import ExitStack

sys.path.insert(0,'research/calibration')
from reference import Path, read, check, hashlib, json

def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def verify(folder):
    pred=read(folder/'forecast.json')
    assert all(sha(f)==h for f,h in pred['inputs'].items())
    return pred

def measure(folder):
    pred=verify(folder)
    flags=['-std=c11','-O3','-Wall','-Wextra','-Werror']
    info=dict(system=platform.system(),arch=platform.machine(),flags=flags,
              cpu=subprocess.check_output(['node','-p','require("node:os").cpus()[0].model'],text=True).strip(),
              compiler=subprocess.check_output(['cc','--version'],text=True).splitlines()[0],
              prediction=sha(folder/'forecast.json'),builds={})
    widths=[128,256]
    devices={}
    rng=random.Random(20600000)
    def pair():
        return rng.sample(widths,2)
    shapes=[]
    schedules=[]
    with ExitStack() as stack:
        for w in widths:
            src=folder/f'block-{w}.c'
            binary=folder/f'block-{w}'
            src.write_text(Path('research/calibration/block.c').read_text().replace('F=128',f'F={w}'))
            subprocess.run(['cc',*flags,str(src),'-lm','-o',str(binary)],check=True)
            script=Path('research/calibration/check_block.py').read_text().replace('64*128, 128*64',f'64*{w}, {w}*64')
            result=subprocess.check_output([sys.executable,'-B','-c',script,str(binary)],text=True)
            print(w,result.strip(),flush=True)
            info['builds'][w]=dict(binary=sha(binary),source=sha(src),validation=result.strip())
            devices[w]=stack.enter_context(subprocess.Popen([binary],text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE))
        start=time.monotonic()
        calls=0
        for d in devices.values():
            for _ in range(64):
                d.stdin.write('7 8 16 4 16 16 16 16\n')
                d.stdin.flush()
                assert len(d.stdout.readline().split())==7
        for i,x in enumerate(pred['unique']):
            s=x['shape']
            for w in pair():
                d=devices[w]
                d.stdin.write(' '.join(map(str,[7,s['prompt'],s['prior'],len(s['past']),*s['past']]))+'\n')
                d.stdin.flush()
                ns=list(map(int,d.stdout.readline().split()))
                assert len(ns)==7 and min(ns)>0
                shapes.append(dict(width=w,index=i,ns=ns))
                calls+=7
        class Limited:
            def __init__(self,device):
                self.stdin=self
                self.device=device
                self.stdout=device.stdout
            def write(self,line):
                nonlocal calls
                assert calls+3<=100000
                calls+=3
                self.device.stdin.write(line)
            def flush(self):
                self.device.stdin.flush()
        for plan in pred['rows']:
            for w in pair():
                row=dict(width=w,seed=plan['seed'],rule=plan['rule'],workload=plan['workload'],ns=[])
                row['values']=check(row,Limited(devices[w]))
                schedules.append(row)
                assert calls<=100000
        for d in devices.values():
            d.stdin.close()
            assert d.wait(timeout=10)==0
        info.update(forwards=calls,elapsedMs=round((time.monotonic()-start)*1000))
    with (folder/'observations.json').open('x') as f:
        json.dump(dict(info=info,shapes=shapes,schedules=schedules),f,separators=(',',':'))
        f.write('\n')
    print(info)

if __name__=='__main__':
    if '--replay' in sys.argv:
        folder=Path('data/transfer')
        verify(folder)
        rows=read(folder/'observations.json')['schedules']
        assert len(rows)==72 and all(tuple(row['values'])==check(row) for row in rows)
        print('Python matched all 72 CPU schedules at both widths')
    else:
        signal.alarm(120)
        Path('build').mkdir(exist_ok=True)
        folder=Path(tempfile.mkdtemp(dir='build',prefix='transfer-'))
        print('Capture',folder,flush=True)
        subprocess.run(['node','research/transfer/evaluate.mjs',str(folder),'lock'],check=True)
        measure(folder)
        subprocess.run(['node','research/transfer/evaluate.mjs',str(folder)],check=True)
