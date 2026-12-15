import {model, service, validate} from './engine.mjs';

// Exact offline bound. A size sequence fixes earliest starts. For a given prefix
// keep only states that improve misses as finish time increases. A dominated
// state cannot beat its dominator on any suffix, even allowing deliberate waits.
export function offline(a,m=model) {
  validate(a,m);
  const front = Array.from({length:a.length+1},()=>[]);
  front[0].push({late:0,end:0});
  for (let i=0;i<a.length;i++) {
    for (const prev of front[i]) {
      for (let n=1;n<=m.cap && i+n<=a.length;n++) {
        const start = Math.max(prev.end,a[i+n-1]);
        const end = start+service(n,m);
        let late = prev.late;
        for (let j=i;j<i+n && end-a[j]>m.deadline;j++) late++;
        const next = front[i+n];
        if (next.some(p=>p.end<=end && p.late<=late)) continue;
        for (let k=next.length-1;k>=0;k--)
          if (next[k].end>=end && next[k].late>=late) next.splice(k,1);
        next.push({late,end,prev,head:i,size:n,start});
      }
    }
  }
  const best = front.at(-1).sort((x,y)=>x.late-y.late || x.end-y.end)[0];
  const batches = [];
  for (let p=best;p.prev;p=p.prev)
    batches.unshift({head:p.head,start:p.start,end:p.end,size:p.size});
  const lat = batches.flatMap(b=>a.slice(b.head,b.head+b.size).map(t=>b.end-t));
  return {late:best.late, finish:best.end,lat,batches};
}
