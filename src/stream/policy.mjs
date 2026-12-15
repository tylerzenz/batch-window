export const streamDefaults=Object.freeze({
  slots:8,pages:160,maxChunk:256,firstTarget:24000,gapTarget:1800,overhead:10,fused:false
});
export const orders=['share','fifo','short','aging'];
export const blocks=tokens=>Math.ceil(tokens/16);
export const continuous={order:'share',cap:128};
export const guarded={order:'share',cap:256,scope:'all',reserve:0};

export function orderPrefills(pending,order,now,firstTarget) {
  if (order==='share'||order==='fifo') return pending;
  return pending.slice().sort((a,b)=>{
    if (order==='aging') {
      const x=now-a.arrival>=firstTarget/2, y=now-b.arrival>=firstTarget/2;
      if (x||y) return x&&y ? a.id-b.id : x?-1:1;
    }
    return (a.prompt-a.input)-(b.prompt-b.input)||a.id-b.id;
  });
}

// Tokens assigned in one iteration. Equal sharing matches the original lab,
// including its single forward pass over partially filled shares.
export function splitPrompt(ordered,budget,order) {
  const amounts=[];
  for (let i=0;i<ordered.length;i++) {
    const j=ordered[i];
    const share=order==='share'?Math.ceil(budget/(ordered.length-i)):budget;
    const take=Math.min(j.prompt-j.input,share);
    amounts.push(take);
    budget-=take;
  }
  return amounts;
}

// Only a public snapshot is used. Prediction and realized accounting live
// in separate functions so a model mismatch can be injected in experiments.
export function chooseChunk(state,rule) {
  const {pending,ready,now,config:c}=state;
  const {order,scope,reserve=0}=rule;
  // Do not truncate the budget to total remaining work. The legacy
  // forward split can leave a share unused when a later prompt is short.
  const ceiling=pending.length?Math.min(rule.cap,c.maxChunk):0;
  if (!scope||!pending.length) return {budget:ceiling,order,reason:scope?'decode':'fixed'};
  let slack=Infinity,occupied=0;
  for (const j of ready) {
    occupied+=blocks(j.input+j.output+(c.fused?0:1));
    if (!j.output) continue;
    if (scope==='eligible' && (j.first-j.arrival>c.firstTarget || j.worst>c.gapTarget)) continue;
    slack=Math.min(slack,j.last+c.gapTarget-now);
  }
  if (slack===Infinity) return {budget:ceiling,order,reason:'free'};
  const ordered=orderPrefills(pending,order,now,c.firstTarget);
  const base=c.overhead+650+55*ready.length+2*occupied;
  const fits=n=>{
    const parts=splitPrompt(ordered,n,order);
    let predicted=base;
    for (let i=0;i<parts.length;i++) predicted+=9*parts[i]+2*blocks(ordered[i].input+parts[i]);
    return predicted+reserve<=slack;
  };
  // Increasing the budget cannot reduce any job's allocation. At each
  // position both the capped share and remaining budget are nondecreasing.
  if (!fits(0)) return {budget:0,order,reason:'tight'};
  let low=0, high=ceiling;
  while (low<high) {
    const mid=Math.ceil((low+high)/2);
    if (fits(mid)) low=mid;
    else high=mid-1;
  }
  return {budget:low,order,reason:low===ceiling?'fits':'guard'};
}
