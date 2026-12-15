// Rebuild 05a, 05b and the separate 04e pilot. Only write to an empty stage.
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';

const stage=process.argv[2]==='--stage';
if(!stage)mkdirSync('build',{recursive:true});
const dir=stage?'.':mkdtempSync('build/memory-');
for(const name of ['memory','transfer'])assert(!existsSync(join(dir,'results',name)),'Refusing to replace '+name);
if(!stage)for(const name of ['src','research','data'])cpSync(name,join(dir,name),{recursive:true});
function run(cmd,...args){
  execFileSync(cmd,args,{cwd:dir,timeout:300000,stdio:'inherit'});
}
for(const step of ['select','evaluate','cases','capacity freeze','capacity','impact']){
  const [file,...args]=step.split(' ');
  run(process.execPath,'research/memory/'+file+'.mjs',...args);
}
run('python3','-B','research/memory/reference.py');
run(process.execPath,'research/transfer/evaluate.mjs');
run('python3','-B','research/transfer/capture.py','--replay');
if(!stage){
  let n=0;
  const list=p=>readdirSync(p).filter(x=>/\.(csv|json)$/.test(x)).sort();
  for(const name of ['memory','transfer']){
    const path=join('results',name),replay=join(dir,path);
    assert.deepEqual(list(replay),list(path));
    for(const file of list(path)){
      assert(readFileSync(join(path,file)).equals(readFileSync(join(replay,file))),file);
      n++;
    }
  }
  console.log(n,'memory and transfer files reproduced byte for byte in',dir);
}
