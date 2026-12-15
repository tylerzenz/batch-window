// This controller has no trace or price input. Measurements arrive only at
// the end of a fully drained window. Only the known non-prompt cost is removed.
export function measuredPrice(events,overhead) {
  let time=0,tokens=0;
  for (const e of events) {
    time+=e.end-e.start-(650+overhead+55*e.ready+2*e.pages);
    tokens+=e.input;
  }
  if (!tokens) throw Error('No completed prompt work');
  return time/tokens;
}
export function reserveFromHistory(history,horizon) {
  if (![1,3].includes(horizon)) throw Error('Expected one or three past windows');
  return !history.length||Math.max(...history.slice(-horizon))>9?125:0;
}
