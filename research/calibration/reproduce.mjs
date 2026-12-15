// The archived evidence is immutable. Any optional remeasurement uses an
// isolated profile and never updates the shipped model or captures.
import {cpSync,mkdirSync,mkdtempSync,readFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';

mkdirSync('build',{recursive:true});
const collect=process.argv.includes('--collect');
const dir=mkdtempSync(collect?'build/profile-':'build/calibration-');
console.log('Workspace',dir);
const run=(program,args,cwd)=>execFileSync(program,args,{cwd,stdio:'inherit',timeout:300000});
if(collect){
  for(const phase of ['development','freeze','challenge'])
    run(process.execPath,['research/calibration/capture.mjs',phase,dir],'.');
  run(process.execPath,['research/calibration/evaluate.mjs',dir,join(dir,'evidence')],'.');
  console.log('New 04b profile only. Local timings may vary. Inspect',resolve(dir));
}else{
  for(const name of ['research','src','data'])cpSync(name,join(dir,name),{recursive:true});
  run(process.execPath,['research/calibration/evaluate.mjs'],dir);
  run(process.execPath,['research/uncertainty/report.mjs'],dir);
  run(process.execPath,['research/uncertainty/interval.mjs'],dir);
  run('python3',['-B','research/calibration/reference.py'],dir);
  let n=0;
  for(const name of ['calibration','uncertainty','interval']){
    const path=join('results',name),output=join(dir,path);
    const list=f=>readdirSync(f).filter(x=>/\.(csv|json)$/.test(x)).sort();
    assert.deepEqual(list(output),list(path));
    for(const file of list(path)){
      assert.ok(readFileSync(join(output,file)).equals(readFileSync(join(path,file))),file);
      n++;
    }
  }
  console.log(n,'files reproduced byte for byte in',dir);
}
