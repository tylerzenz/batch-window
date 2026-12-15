// One measurement from the first prefill, expressed in microseconds after
// subtracting known costs. Retain 108 µs unless a release criterion holds.
export function firstReserve({input,residual},mode) {
  if (!Number.isInteger(input)||input<1||input>256||!Number.isSafeInteger(residual))
    throw Error('Invalid first measurement');
  if(mode==='midpoint') return 2*residual<19*input?0:108;
  if(mode==='interval') return residual<10*input-64?0:108;
  throw Error('Unknown first measurement policy');
}
