// Numeric metadata only. No prompts or identifiers are needed for a replay.
export const traceLimit=2048;
export const tracePages=1024;
const azure='TIMESTAMP,ContextTokens,GeneratedTokens';
const numeric='ArrivalUs,ContextTokens,GeneratedTokens';

function timestamp(text,line){
  const match=/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(?:Z|\+00:00)$/.exec(text);
  if(!match)throw Error('Use UTC timestamps with up to six decimal places at line '+line+'.');
  const iso=match[1]+'T'+match[2],t=Date.parse(iso+'Z');
  if(!Number.isSafeInteger(t*1000)||new Date(t).toISOString().slice(0,19)!==iso)
    throw Error('Invalid timestamp at line '+line+'.');
  return t*1000+Number((match[3]??'').padEnd(6,'0'));
}

export function parseTrace(raw){
  if(typeof raw!=='string'||raw.length>65536)throw Error('Limit each file to 64 KiB.');
  const lines=raw.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  const format=lines.shift();
  if(format!==azure&&format!==numeric)throw Error('Expected '+numeric+' or the Azure header.');
  if(!lines.length||lines.length>128)throw Error('Use 1 to 128 requests per replay.');
  let start,prev=-Infinity,input=0,output=0;
  const jobs=lines.map((line,id)=>{
    const cells=line.split(','),n=id+2;
    if(cells.length!==3||!cells.slice(format===azure?1:0).every(x=>/^\d+$/.test(x)))
      throw Error('Invalid columns at line '+n+'.');
    const t=format===azure?timestamp(cells[0],n):Number(cells[0]);
    if(start==null)start=t;
    if(!Number.isSafeInteger(t)||t<prev||t-start>3600e6)
      throw Error('Check arrival order and the one-hour limit at line '+n+'.');
    prev=t;
    const prompt=Number(cells[1]),length=Number(cells[2]);
    if(prompt<1||prompt>8192||length<1||length>traceLimit)
      throw Error('Expected 1–8192 inputs and 1–2048 outputs at line '+n+'.');
    input+=prompt;output+=length;
    if(output>32768||input>524288)throw Error('Use a smaller window of requests.');
    return {id,arrival:t-start,prompt,length,limit:traceLimit};
  });
  return {schema:format===azure?'Azure UTC':'Relative µs',jobs,input,output,span:prev-start};
}
