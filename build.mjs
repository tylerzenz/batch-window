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
    .replace(/^export (const|function|class) ([\w$]+)/gm,(_,type,name)=>{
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
const code='const evidence='+JSON.stringify(data)+';\n'+bundle;
new Function(code); // Syntax check only.
const html=read('ui/index.html').replace('<!--CSS-->',()=>license+'\n<style>'+font+'\n'+read('ui/style.css')+'</style>')
  .replace('<!--JS-->',()=>'<script>\n'+code+'\n</script>');
writeFileSync('index.html',html);
console.log('Built index.html ('+Buffer.byteLength(html)+' bytes)');
