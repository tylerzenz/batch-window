// Quick isolated reproduction without retraining the original FIFO models.
import {mkdirSync,mkdtempSync,cpSync,readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import assert from 'node:assert/strict';

mkdirSync('build',{recursive:true});
const dir=mkdtempSync('build/stream-');
for(const folder of ['src','research']) cpSync(folder,join(dir,folder),{recursive:true});
for(const cmd of ['stream/select','stream/evaluate','stream/diagnose','stream/cases','feedback/run','feedback/probe'])
  execFileSync(process.execPath,['research/'+cmd+'.mjs'],{cwd:dir,timeout:180000,stdio:'inherit'});
execFileSync('python3',['-B','research/stream/reference.py'],{cwd:dir,timeout:120000,stdio:'inherit'});
const folder='results/stream',files=readdirSync(folder).filter(f=>/\.(json|csv)$/.test(f)).sort();
assert.deepEqual(readdirSync(join(dir,folder)).sort(),files);
for(const f of files) assert.ok(readFileSync(join(folder,f)).equals(readFileSync(join(dir,folder,f))),f);
console.log(files.length+' stream artifacts reproduced byte for byte in '+dir);
