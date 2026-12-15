export const reserve=Object.freeze({type:'fixed',cushion:128,victim:'newest'});
export const eager=Object.freeze({type:'fixed',cushion:1,victim:'newest'});
export function validateRule(rule){
  if(!rule||!['newest','cost'].includes(rule.victim)||
    !(rule.type==='fixed'&&Number.isInteger(rule.cushion)&&rule.cushion>=1&&rule.cushion<=128||
      rule.type==='feedback'&&[.5,.75,.9].includes(rule.quantile)))throw Error('Invalid memory rule');
}
export function target(rule,history,penalty){
  if(rule.type==='fixed')return rule.cushion;
  const list=history.slice().sort((a,b)=>a-b);
  return Math.min(128,list[Math.ceil(rule.quantile*list.length)-1]+penalty*8);
}
export function commitment(j,allowance,rule,size){
  const floor=j.output+1;
  const output=rule.type==='feedback'&&floor>allowance?floor+15:Math.max(floor,allowance);
  return Math.ceil((j.prompt+Math.min(j.limit,output))/size);
}
export function victimOrder(active,rule){
  // All candidates are public resident state. Keep the oldest admission.
  return active.slice(1).map(j=>{
    const owned=j.table.reduce((n,p)=>n+Number(p.refs.length===1),0);
    return {id:j.id,context:j.ctx,owned};
  }).sort((a,b)=>{
    const price=x=>x.owned?x.context/x.owned:Infinity;
    return (rule.victim==='cost'&&(price(a)-price(b)))||b.id-a.id;
  });
}
