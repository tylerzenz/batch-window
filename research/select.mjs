import {optimize,validation,metrics} from './dev.mjs';
import {fixed} from '../src/policies.mjs';
import {writeFileSync} from 'node:fs';
const list=validation();
const grid=[];
for(let cap=2;cap<=8;cap++) for(let wait=0;wait<=45;wait++) {
  grid.push({cap,wait,...metrics(list,fixed(cap,wait))});
}
grid.sort((a,b)=>a.late-b.late||a.mean-b.mean||a.cap-b.cap||a.wait-b.wait);
const adaptive=optimize(list);
console.log(grid[0],adaptive[0]);
writeFileSync('results/selection.json', JSON.stringify({fixed:grid,adaptive},null,2)+'\n');
