# Research roadmap

## Next session — schedule tokens under competing deadlines

**Question.** Can a policy allocate prompt work without making ongoing generations stutter? The first release showed that a scheduler can reduce misses while worsening the tail. The token lab makes it possible to investigate that tradeoff at individual decode steps.

1. Extend the token event log to record every output timestamp, queueing delay, page allocation, slot arrival and per-GPU service breakdown. Stream the detailed log only when requested.
2. Measure time to first token, p95 inter-token gap, per-request slowdown, output throughput and the share of requests satisfying both service targets. Define the targets and comparison criteria before testing. Keep prompt-length strata visible so long jobs cannot disappear in an aggregate.
3. Compare closed batches, current continuous FIFO, a deadline-aware chunk budget, and a queue planner that estimates decode pressure from already active jobs. The controller must never receive realized output length. Charge an explicit simulated scheduling cost and sweep its magnitude.
4. Collect training examples only on new seeds. Reserve new workload families and holdout seeds for the final evaluation. Check complete trace fingerprints for duplication before the evaluation. Record rejected seeds and the sampling convention.
5. Add an interactive replay showing individual slots, each token step, reservation pressure and exactly when an admitted prompt interferes with a decode. Preserve the session 01 traces as regression tests.

A useful negative result would be to identify the operating region where a smarter controller costs more than it saves. Keep paired trace-level differences and confidence intervals for the primary comparison.

## After that

| Direction | Experiment | Evidence to collect |
| --- | --- | --- |
| Memory | Allocate KV pages incrementally. Compare conservative reservations, prefix reuse, and eviction with a specified recovery path. | Peak physical pages, recompute work, fragmentation, stalls and starvation |
| Prediction | Learn calibrated arrival and remaining-length distributions from past observations. Compare with simple rolling estimates. | Forecast error by horizon and downstream scheduling benefit |
| Multiple workers | Compare a shared queue with explicit routing, per-GPU queues and affinity for cached prefixes. | Queue imbalance, idle capacity, cache hit rate and latency by tenant |
| Distributed service | Split prefill and decode onto separate workers with a finite-bandwidth transport and transfer queues. | Transfer bottlenecks, sensitivity to link delays and crossover against a colocated worker |
| Automated search | Search policy expressions or train cost-sensitive models under several workload and deadline regimes. Compare with the current planner. | Pareto frontiers, compute cost, independent held-out behavior and small counterexamples |
| Calibration | Add optional import of local anonymized traces and service measurements with units and provenance. | Prediction error on held-out measurements, clearly separated from synthetic scores |

## Engineering conventions

Keep the FIFO and token models independently versioned in future studies. Add a new benchmark result directory for each scientific release and preserve its source hashes, protocol, parameters and per-trace outcomes. Keep causal scheduling inputs separate from offline analysis, use paired workloads, and rerun the invariant tests when changing event ordering. The existing static dashboard should remain available for local inspection without a runtime install.
