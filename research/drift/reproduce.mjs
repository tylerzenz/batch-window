// Rebuild 03c, 03d and the trace example under build/. All inputs are local.
import {mkdirSync,mkdtempSync,cpSync,readdirSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import assert from 'node:assert/strict';

mkdirSync('build',{recursive:true});
const dir=mkdtempSync('build/replay-');
for(const folder of ['src','research','data'])cpSync(folder,join(dir,folder),{recursive:true});
const opts={cwd:dir,timeout:600000,stdio:'inherit'};
for(const args of [['drift/select','pilot'],['drift/select','validation'],['drift/evaluate'],['drift/cases'],['contain/run'],['trace'],['windows']]){
  const [script,...extra]=args;
  execFileSync(process.execPath,['research/'+script+'.mjs',...extra],opts);
}
execFileSync('python3',['-B','research/drift/reference.py'],opts);
let count=0;
for(const name of ['drift','contain','trace']){
  const folder=join('results',name);
  const list=d=>readdirSync(d).filter(f=>/\.(csv|json)$/.test(f)).sort();
  assert.deepEqual(list(folder),list(join(dir,folder)));
  for(const f of list(folder)){
    const path=join(folder,f);
    assert.ok(readFileSync(path).equals(readFileSync(join(dir,path))),path+' changed');
    count++;
  }
}
console.log(count+' files reproduced byte for byte in '+dir);
