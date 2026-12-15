import {policies} from '../src/catalog.mjs';
import {pack} from '../src/policies.mjs';

// Present the cap-five ablation as a policy on the standard worker.
// Model setup/unit, the FIFO discipline and the clock are unchanged.
export const choices={
  ...policies,
  pack5:{
    name:'Queue plan · 5',type:'Cap control',
    info:'Queue plan limited to five requests per batch, with a ten-request planning horizon.',
    run:s=>pack({...s,m:{...s.m,cap:5},queue:s.queue.slice(0,10)})
  }
};
