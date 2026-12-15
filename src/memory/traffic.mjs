import {random} from '../workloads.mjs';

export const regimes=['Short · renewal','Short · groups','Mixed · renewal','Mixed · groups',
  'Long · renewal','Long · groups','Changing prefixes · renewal','Changing prefixes · groups'];

export function memoryTraffic(seed,regime=seed%4){
  if(!Number.isSafeInteger(seed)||seed<0||seed>4294967295||
     !Number.isInteger(regime)||regime<0||regime>=regimes.length)throw Error('Invalid memory traffic');
  const u=random(seed),clustered=regime%2,mix=regime>>1;
  let now=0;
  return Array.from({length:32},(_,id)=>{
    if(id)now+=Math.round(clustered?(id%6?u()*1300:21000+u()*24000):-Math.log1p(-u())*6600);
    const repeated=u()<.80;
    const group=repeated?(mix===3?Math.floor(id/4)*4:0)+(u()<.60?0:1+Math.floor(u()*3)):null;
    const prefix=group===null?0:group%2?64:96;
    const prompt=prefix+12+Math.floor(117*u()**1.7);
    const long=u()<[.08,.35,.82,id<16?.03:.82][mix];
    const length=long?64+Math.floor(u()*65):4+Math.floor(u()**1.5*29);
    return {id,arrival:now,prompt,limit:128,group,prefix,length};
  });
}
