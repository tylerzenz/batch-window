"""Independent scalar float64 check of actual C output. Only Python stdlib."""
import math
import subprocess
import sys

seed = 14367
def weights(size, scale=262144):
    global seed
    vals = []
    for _ in range(size):
        seed = (1664525*seed + 1013904223) % 2**32
        vals.append(((seed >> 16)-32768)/scale)
    return vals

wq, wo, up, down = [weights(n) for n in (64*192, 64*64, 64*128, 128*64)]
x = [weights(64,32768) for _ in range(40)]
kv = [[weights(128,32768) for _ in range(256)] for _ in range(8)]

def dense(a, w):
    n = len(w)//len(a)
    return [sum(ai*wi for ai,wi in zip(a,w[j::n])) for j in range(n)]

def norm(a):
    rms = math.sqrt(sum(v*v for v in a)/64+1e-5)
    return [v/rms for v in a]

def block(p, prior, past):
    prefix = [kv[s][:length] for s,length in enumerate(past+([prior] if p else []))]
    result = []
    for i,row in enumerate(x[:p+len(past)]):
        projection = dense(norm(row), wq)
        cache = prefix[min(i,len(past))]
        cache.append(projection[64:])
        att = []
        for h in range(0,64,16):
            scores = [sum(projection[j]*k[j] for j in range(h,h+16))/4 for k in cache]
            exps = [math.exp(s-max(scores)) for s in scores]
            for j in range(h,h+16):
                att.append(sum(w*v[64+j] for w,v in zip(exps,cache))/sum(exps))
        y = [a+b for a,b in zip(row,dense(att,wo))]
        z = [t/(1+math.exp(-t)) for t in dense(norm(y),up)]
        result.extend(a+b for a,b in zip(y,dense(z,down)))
    return result

shapes = [(1,0,[]),(4,12,[2,17,6]),(0,0,[2,17,6,1,21,0,12,11]),(3,224,[224]),(4,12,[2,17,6])]
msg = ''.join(' '.join(map(str,[0,p,h,len(d),*d]))+'\n' for p,h,d in shapes)
rows = subprocess.check_output([sys.argv[1]],input=msg,text=True).splitlines()
assert len(rows)==len(shapes) and rows[1]==rows[-1]
error = 0
count = 0
for shape, line in zip(shapes,rows):
    actual = list(map(float,line.split()))
    expected = block(*shape)
    assert len(actual)==len(expected) and all(map(math.isfinite,actual))
    count += len(actual)
    error = max(error,max(abs(a-b) for a,b in zip(expected,actual)))
assert error < 0.00002, error
for bad in ['1 0 0 0','1 33 0 1 1','1 5 252 0','4 1 0 8','1 0 0 1 256']:
    assert subprocess.run([sys.argv[1]],input=bad,text=True).returncode==2
print('C forward vs scalar Python,', count,'values, max absolute error',error)
