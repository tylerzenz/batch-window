// Clean-room rebuild in an isolated subdirectory of build/. Refuse to
// overwrite any checked-in measurements or silently select a new policy.
import {mkdirSync,mkdtempSync,copyFileSync,cpSync,readFileSync,existsSync,readdirSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import assert from 'node:assert/strict';

mkdirSync('build',{recursive:true});
const dir=mkdtempSync('build/verify-');
console.log('Rebuilding into',dir);
for (const name of ['original','src','research','ui','tests','data'])
  cpSync(name,join(dir,name),{recursive:true,filter:p=>!p.endsWith('.DS_Store') && !['src/trees.mjs','src/rollout.mjs'].includes(p)});
copyFileSync('build.mjs',join(dir,'build.mjs'));
mkdirSync(join(dir,'results'));
for (const file of ['src/trees.mjs','src/rollout.mjs','index.html'])
  assert.ok(!existsSync(join(dir,file)),file+' must be regenerated');
function run(name,cmd,args) {
  console.log('Running',name);
  const bytes=execFileSync(cmd,args,{cwd:dir,timeout:600000,maxBuffer:4000000});
  writeFileSync(join(dir,name+'.log'),bytes);
}
run('audit','python3',['-B','research/audit.py']);
for(const name of ['select','train','rollout','benchmark','failures','robustness','token-bench',
                   'stream/select','stream/evaluate','stream/diagnose','stream/cases','feedback/run','feedback/probe'])
  run(name.replace('/','-'),process.execPath,['research/'+name+'.mjs']);
run('independent-stream','python3',['-B','research/stream/reference.py']);
run('drift-pilot',process.execPath,['research/drift/select.mjs','pilot']);
run('drift-validation',process.execPath,['research/drift/select.mjs','validation']);
for(const name of ['drift/evaluate','drift/cases','contain/run','trace','windows'])
  run(name.replace('/','-'),process.execPath,['research/'+name+'.mjs']);
run('independent-drift','python3',['-B','research/drift/reference.py']);
run('cpu-models',process.execPath,['research/calibration/evaluate.mjs']);
run('uncertainty',process.execPath,['research/uncertainty/report.mjs']);
run('interval',process.execPath,['research/uncertainty/interval.mjs']);
run('independent-cpu','python3',['-B','research/calibration/reference.py']);
run('memory',process.execPath,['research/memory/reproduce.mjs','--stage']);
run('build',process.execPath,['build.mjs']);
run('test',process.execPath,['--test',...readdirSync(join(dir,'tests')).filter(x=>x.endsWith('.test.mjs')).map(f=>'tests/'+f)]);
const files=['src/trees.mjs','src/rollout.mjs','index.html',...readdirSync('results',{recursive:true}).filter(f=>/\.(json|csv)$/.test(f)).map(f=>'results/'+f)];
for (const file of files) {
  assert.ok(readFileSync(file).equals(readFileSync(join(dir,file))),file+' changed');
  console.log('Identical',file);
}
console.log('All '+files.length+' files reproduced byte for byte. Logs in '+dir);
