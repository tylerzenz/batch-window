import {service} from './engine.mjs';

const send = (size,reason) => ({size,reason});
const sleep = (wait,reason) => ({size:0,wait,reason});

export function fixed(cap,wait=0) {
  return ({now,m,queue,depth}) => {
    const limit = Math.min(cap,m.cap);
    const remaining = wait - (now-queue[0]);
    if (depth < limit && remaining > 0) return sleep(remaining,'Waiting for a full batch or the timer');
    return send(Math.min(depth,limit),depth>=limit?'Batch cap reached':'Wait budget spent');
  };
}

// How many can finish now without turning an on-time head into a miss?
export function slack({now,m,queue,depth}) {
  const budget = queue[0]+m.deadline-now-m.setup;
  const fit = Math.floor(budget/m.unit);
  const limit = Math.min(depth,m.cap);
  return fit>=1 ? send(Math.min(fit,limit),'Protect the oldest deadline') :
    send(limit,'Oldest deadline unreachable, drain backlog');
}

// Replan over the visible queue. After k batches covering i visible requests,
// the clock is now + k * setup + i * unit, independent of the partition.
export function pack({now,m,queue,depth}) {
  const len = queue.length;
  if (depth<=m.cap && now+service(depth,m)<=queue[0]+m.deadline)
    return send(depth,'Whole queue fits before the first deadline');
  const cost = new Float64Array(len+1).fill(Infinity);
  const first = new Uint8Array(len+1);
  cost[0]=0;
  let best = Infinity, pick = 1;
  for (let k=1;k<=len;k++) {
    for (let i=Math.min(len,k*m.cap);i>=k;i--) {
      const done = now+k*m.setup+i*m.unit;
      let score = Infinity, misses=0;
      for (let n=1;n<=m.cap && i-n>=k-1;n++) {
        misses += +(done>queue[i-n]+m.deadline);
        const value = cost[i-n]+misses;
        if (value < score) {
          score = value;
          first[i] = k===1 ? n : first[i-n];
        }
      }
      cost[i] = score;
    }
    if (cost[len]<best) { best=cost[len]; pick=first[len]; }
    if (best===0) break;
  }
  return send(pick,'Fewest misses in the visible queue, then fewest batches');
}

// Estimate a local arrival interval using the last few gaps, clipping long
// silences. Wait only while one more job would still fit under that estimate.
export function pulse(window=6, threshold=4, cold=2) {
  return state => {
    const {m,now,depth,queue,recent} = state;
    const age = now-queue[0];
    const gaps = Math.min(4,recent.length-1);
    let weight = 1, total = 0, scale = 0;
    for (let j=recent.length-1; j>recent.length-1-gaps; j--) {
      const d = recent[j]-recent[j-1];
      total += weight * Math.min(12,d);
      scale += weight;
      weight *= .55;
    }
    const interval = gaps ? total/scale : Infinity;
    const span = interval<=threshold ? window : cold;
    const spare = m.deadline-age-service(depth+1,m);
    if (depth<m.cap && spare>=1 && age<span && now-recent.at(-1)<Math.max(2,cold))
      return sleep(1,'Recent gaps suggest another arrival could fit');
    return pack(state);
  };
}

// Features are available online. Ages, not absolute times or request IDs.
export function features({now,depth,queue,recent,m}) {
  const last = recent.length-1;
  const age = now-queue[0];
  const x = [age,Math.min(depth,24),now-recent[last],now-queue[Math.min(depth,m.cap)-1]];
  for (let k=1;k<=5;k++) x.push(last>=k ? Math.min(40,recent[last]-recent[last-k]) : 41);
  for (let k=1;k<=m.cap;k++) {
    const deadline = now+service(k,m)-m.deadline;
    let misses=0;
    while (misses<k && misses<depth && queue[misses]<deadline) misses++;
    x.push(misses);
  }
  return x;
}

export function actionGroup({now,depth,queue,m}) {
  const n = Math.min(depth,m.cap);
  return n<m.cap && now-queue[0]<10 ? -n : n;
}

export function learned(trees) {
  return state => {
    const group = actionGroup(state);
    let node = trees[group];
    if (node===undefined) return pack(state);
    if (typeof node!=='number') {
      const x = features(state);
      while (typeof node!=='number') node = node[x[node[0]]<=node[1] ? 2 : 3];
    }
    return node ? send(node,'Learned dispatch from queue ages and recent gaps') :
      sleep(1,'Learned wait, reassess in 1 ms');
  };
}
