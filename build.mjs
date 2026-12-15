// Dependency-free packer for this project's small set of named ES modules.
// The output opens on file:// without a server, package manager or network.
import {readFileSync,writeFileSync} from 'node:fs';
import {posix} from 'node:path';
const read=f=>readFileSync(f,'utf8');
const seen=new Set();
let bundle='"use strict";\nconst modules=Object.create(null);\n';
function include(file) {
  if (seen.has(file)) return;
  seen.add(file);
  const names=[];
  const code=read(file)
    .replace(/^import\s*\{([^}]+)\}\s*from ['"](.+?)['"];$/gm,(_,items,source)=>{
      const dep=posix.join(posix.dirname(file),source);
      include(dep);
      return 'const {'+items+'}=modules["'+dep+'"];';
    })
    .replace(/^export (const|function\*?|class) ([\w$]+)/gm,(_,type,name)=>{
      names.push(name);
      return type+' '+name;
    });
  bundle+='\n// '+file+'\nmodules["'+file+'"]=(()=>{\n'+code+'\nreturn {'+names.join(',')+'};\n})();\n';
}
include('ui/app.mjs');
const source=read('original/Batch_Window_Experiment.html');
const license=source.match(/<!-- Copyright[\s\S]*?-->/)[0];
const font=source.match(/@font-face\{[^}]+\}/)[0];
const data=Object.fromEntries(['benchmark','tokens','failures','audit','robustness'].map(k=>[k,JSON.parse(read('results/'+k+'.json'))]));
for(const key of ['study','diagnostics','feedback','cases','probe']) data[key]=JSON.parse(read('results/stream/'+key+'.json'));
data.drift=JSON.parse(read('results/drift/study.json'));
data.driftRules=JSON.parse(read('results/drift/freeze.json')).rules;
data.small=JSON.parse(read('results/drift/case.json'));
data.contain=JSON.parse(read('results/contain/study.json'));
data.azure=read('data/azure-code-128.csv');
data.following=read('data/azure-code-next-1408.csv');
data.windows=JSON.parse(read('results/trace/windows.json')).conditions[2];
data.cpu=JSON.parse(read('results/calibration/study.json'));
data.calibration=JSON.parse(read('results/calibration/replay.json'));
data.noise=JSON.parse(read('results/uncertainty/study.json'));
data.ranges=JSON.parse(read('results/interval/study.json'));
data.forecasts=JSON.parse(read('results/uncertainty/traces.json'));
data.memoryRules=JSON.parse(read('results/memory/freeze.json')).rules;
data.memoryCases=JSON.parse(read('results/memory/cases.json'));
const {primary,shift}=JSON.parse(read('results/memory/capacity.json'));
data.memoryPressure={primary,shift};
data.memoryImpact=JSON.parse(read('results/memory/impact.json'));
data.transfer=JSON.parse(read('results/transfer/study.json')).profiles;
for(const raw of [data.azure,data.following])
  if(!/^[\dA-Za-z,:+ .\r\n-]+$/.test(raw))throw Error('Unexpected trace characters');
const code='const evidence='+JSON.stringify(data)+';\n'+bundle;
new Function(code); // Syntax check only.
const html=read('ui/index.html').replace('<!--CSS-->',()=>license+'\n<style>'+font+'\n'+read('ui/style.css')+'\n'+read('ui/stream.css')+'\n'+read('ui/drift.css')+'\n'+read('ui/calibration.css')+'\n'+read('ui/memory.css')+'</style>')
  .replace('<!--JS-->',()=>'<script>\n'+code+'\n</script>');
writeFileSync('index.html',html);
console.log('Built index.html ('+Buffer.byteLength(html)+' bytes)');
