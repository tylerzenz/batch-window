import {fixed,slack,pack,pulse,learned} from './policies.mjs';
import {trees} from './trees.mjs';
import {rolloutTrees} from './rollout.mjs';

export const policies = {
  five: {name:'Fixed 5',type:'Previous winner',run:fixed(5),info:'Start immediately with up to five waiting requests.'},
  hybrid: {name:'Hybrid',type:'Learned + planner',run:learned(rolloutTrees),info:'A trained decision tree can wait or dispatch while the oldest request is under 10 ms old and the queue has fewer than eight jobs. Otherwise use Queue plan.'},
  pack: {name:'Queue plan',type:'Dynamic program',run:pack,info:'Find a partition of the first 16 visible requests that minimizes misses, then batches. Send its first batch immediately and replan.'},
  pulse: {name:'Pulse',type:'Adaptive timer',run:pulse(10,2,6),info:'Use recent arrival gaps and available deadline slack to wait up to 6 or 10 ms, then run Queue plan.'},
  imitate: {name:'Imitation',type:'Learned tree',run:learned(trees),info:'A tree trained to minimize regret against a teacher that knew the training futures. The deployed tree sees only past arrivals.'},
  slack: {name:'Slack',type:'Greedy',run:slack,info:'Choose the largest batch that saves the oldest request. If even one job cannot fit, drain up to eight.'},
  retuned: {name:'Fixed 6',type:'Grid search',run:fixed(6,6),info:'Up to six requests, with a 6 ms timer. Best fixed rule on the new validation mix.'},
  eight: {name:'Fixed 8',type:'Greedy',run:fixed(8),info:'Start immediately with the full available capacity, up to eight.'},
  original: {name:'Reference',type:'Original rule',run:fixed(4,12),info:'Up to four requests. The original guard shortens the 16 ms timer to 12 ms.'}
};
export const suites = {
  classic: {name:'Original mix',first:300000,count:2048,kinds:[0,1,2,3],length:48,info:'Fresh seeds from the four original generators.'},
  extended: {name:'New traffic',first:400000,count:2048,kinds:[4,5,6,7],length:48,info:'Fresh traces from the four additional training families.'},
  shift: {name:'Unseen families',first:500000,count:2048,kinds:[8,9,10,11],length:48,info:'All four traffic patterns were withheld from training and validation.'},
  long: {name:'Long traces',first:600000,count:512,kinds:[0,1,2,3,4,5,6,7],length:192,info:'Four times the training length. New seeds from all eight development families.'},
  archive: {name:'Archive',first:20000,count:1024,kinds:[0,1,2,3],length:48,info:'Previously published traces. This replay is a regression check.'}
};
