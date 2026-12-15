// Discrete events: reveal every arrival through "now" first, then invoke the
// policy only if the worker is idle and work is queued. No end-of-stream signal.
export const model = Object.freeze({setup:8, unit:3, cap:8, deadline:32});
export const service = (size,m=model) => m.setup + m.unit*size;

export function validate(a,m) {
  if (!a.length || !a.every((t,i) => Number.isSafeInteger(t) && t >= 0 &&
      t <= 1e9 && (!i || a[i-1] <= t))) throw Error('Expected sorted, nonnegative integer arrivals');
  if (![m.setup,m.unit,m.cap,m.deadline].every(v=>Number.isInteger(v) && v > 0 && v<=1000) ||
      m.cap>64) throw Error('Invalid worker settings');
}

export function simulate(a, policy, settings=model, record=false) {
  validate(a,settings);
  const m = settings===model ? model : Object.freeze({...settings});
  const lat = [], batches = [], events = [];
  let now = 0, head = 0, seen = 0, busy = 0, count = 0, late = 0, sum = 0, maxQueue = 0;
  while (head < a.length) {
    if (seen === head) now = Math.max(now,a[head]);
    while (seen < a.length && a[seen] <= now) seen++;
    const depth = seen-head;
    maxQueue = Math.max(maxQueue,depth);
    // Isolate each decision from the event source. History contains recent
    // arrivals, including requests that have already completed.
    const state = Object.freeze({now, m, depth,
      queue:Object.freeze(a.slice(head,Math.min(seen,head+2*m.cap))),
      recent:Object.freeze(a.slice(Math.max(0,seen-16),seen))});
    const decision = policy(state);
    const {size, wait, reason} = decision;
    if (record) events.push({now,head,depth,size,wait,reason});
    if (size === 0) {
      if (!Number.isSafeInteger(wait) || wait<1 || now-a[head]+wait>10000)
        throw Error('Invalid wake-up or excessive waiting');
      // Only the engine can interrupt the timer at the next arrival.
      now = Math.min(now+wait,a[seen] ?? Infinity);
      continue;
    }
    if (!Number.isInteger(size) || size<1 || size>m.cap || size>depth)
      throw Error('Illegal dispatch');
    const duration = service(size,m);
    if (record) batches.push({start:now,end:now+duration,head,size,depth,reason});
    now += duration;
    busy += duration;
    count++;
    for (let j=0;j<size;j++) {
      const delay = now-a[head++];
      lat.push(delay);
      late += +(delay>m.deadline);
      sum += delay;
    }
  }
  return {late,sum,lat,busy,count,maxQueue,finish:now,batches,events};
}
