// All times use integer milliseconds. A generated trace is just an arrival array.
export function random(seed) {
  let z = seed | 0;
  return () => {
    z = (z + 0x6D2B79F5) | 0;
    let t = z;
    t = Math.imul(t ^ t >>> 15, 1 | t);
    t ^= t + Math.imul(t ^ t >>> 7, 61 | t);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export const families = [
  'Sparse', 'Steady', 'Bursts', 'Mixed',
  'Poisson', 'Waves', 'Fan-out', 'Metronome',
  'Flash crowd', 'Long pauses', 'Echoes', 'Overload'
];

export function workload(kind, seed, length = 48) {
  if (!Number.isInteger(kind) || !families[kind] || !Number.isSafeInteger(seed) ||
      !Number.isInteger(length) || length < 1 || length > 4096) throw Error('Invalid traffic settings');
  const u = random(seed + 26823);
  const r = (a,b) => a + Math.floor(u()*(b-a+1));
  const a = [0];
  const gap = r(5,10);
  let left = 0, high = false, clock = 0;
  // Draw trace-specific parameters only in the extended generators.
  const mean = kind >= 4 ? 4 + 7*u() : 0;
  while (a.length < length) {
    let g;
    switch (kind) {
      case 0: g = r(24,65); break;
      case 1: g = gap + r(-3,3); break;
      case 2:
        if (!left) { g = a.length === 1 ? 0 : r(45,118); left = r(4,10); }
        else { g = r(0,3); left--; }
        break;
      case 3: g = u()<.12 ? r(32,80) : u()<.5 ? r(0,3) : r(4,10); break;
      case 4: // Quantize the absolute event time, not every gap.
        clock += -Math.log1p(-u()) * mean;
        g = Math.round(clock) - a.at(-1);
        break;
      case 5:
        if (!left) { high = !high; left = r(6,18); }
        g = high ? r(0,5) : r(6,16);
        left--;
        break;
      case 6:
        if (!left) { g = a.length === 1 ? 0 : r(20,68); left = r(1,9); }
        else { g = u()<.78 ? 0 : r(1,3); left--; }
        break;
      case 7:
        g = u()<.08 ? r(0,2) : Math.round(mean);
        break;
      case 8: // A quiet interval, then one sustained surge.
        g = a.length < length*.25 || a.length > length*.72 ? r(9,18) : r(0,4);
        break;
      case 9: g = Math.min(300, Math.floor(2.7*(1-u())**(-1/1.3))); break;
      case 10: // Two pulses separated by about one service interval.
        if (!left) { high = !high; g = high ? (a.length===1 ? 0 : r(35,90)) : r(8,16); left=r(2,7); }
        else { g = r(0,1); left--; }
        break;
      case 11: g = r(1,5); break;
    }
    a.push(a.at(-1)+g);
  }
  return a;
}

export function corpus(first, count, kinds, length = 48) {
  return Array.from({length:count}, (_,i) => {
    const kind = kinds[i % kinds.length], seed = first + i;
    return {kind, seed, a:workload(kind,seed,length)};
  });
}
