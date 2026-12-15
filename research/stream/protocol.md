# Stream study 02 · protocol

Written on December 15, 2026 before policy selection or test runs. Freeze the selected configurations and protocol with source digests before opening the two evaluation blocks. The checked-in freeze is a reproducibility record, not an external preregistration.

**Question.** At constant resources, can a causal scheduler get more requests through both a first-token deadline and every subsequent spacing deadline than the best validation-selected constant chunk with the original split? We expect that protecting the next decode and concentrating work on finishable prompts helps joint attainment but can hurt long prompts. No claim of production benefit.

## Fixed experiment

One initially empty GPU. Eight active slots, 160 pages of 16 tokens, FIFO admission reserving prompt plus the declared 128 outputs. At each boundary remove finished sequences and admit as many heads as fit. No skipping, cancellation or eviction. Closed admission waits for the entire active group. Every ready sequence emits one token per iteration, starting on the iteration *after* its last prefill, matching Session 01. New arrivals wait for the next boundary. Integer microseconds. Cost = 650 + 9 per prompt token + 55 per decode + 2 per occupied page after the step + 10 for scheduling. Same 256 input token ceiling and cost for everyone. The adaptive predictor knows these coefficients. Sensitivities below relax that favorable condition. All schedules drain.

Primary endpoint is the fraction of *all requests* with first token by 24 ms AND no consecutive pair more than 1.8 ms apart. Equality passes. Each trace has 32 requests. These synthetic targets put the gap between a crowded decode and a full mixed iteration. No target is a hardware specification. Primary contrast is the one frozen adaptive winner minus the validation-selected constant budget with continuous equal sharing, in percentage points. A positive lower paired 95% limit supports improvement on this mixture only.

Secondary diagnostics include the two failure types (may overlap), gaps individually over target, the p95 of each trace's TTFT, gap and completion times, pooled throughput (total outputs / summed durations), good requests per second, slot admission delay, peak queue and long-prompt (≥384) and shorter attainment. A request with one output has no gap failures. Tail summaries average nearest-rank trace p95s. Include all trace wins, ties and losses, family breakdowns and worst example. All other comparisons, scenarios and sweeps are exploratory.

## Workloads and budget

Stream generator v2 has independent seed blocks. Keep the first distinct traces, round robin by family. Fingerprint complete workload tuples (arrival, prompt, limit, realized length) with SHA-256, excluding seed and family. Reject matches against any earlier split or earlier accepted trace. Prior published token workloads have 96 requests, earlier FIFO data have no token lengths. Neither can match. Log rejections. Use equal weights across the four development families (chat, fan-out, phases, documents). Test shift separately on two held-out families (echo arrivals and correlated overload). All are synthetic open-loop arrivals. No real requests, model fitting or training set.

| Purpose | Initial seed | Count |
|---|---:|---:|
| Discovery | 2100000 | 96 |
| Selection | 2200000 | 160 |
| Primary test | 2300000 | 640 |
| Family shift | 2400000 | 320 |

Search once. Cross four prefill orders (share, FIFO, shortest remaining, age-protected shortest), two protection scopes (all or still able to pass both), two reserves (0 or 100 μs), and two constrained chunk caps (128 or 256). Screen all 32 on discovery and carry eight to selection. Tune the original sharing rule on fixed budgets 16, 32, 48, 64, 80, 96, 112, 128, 192 and 256 on selection. Also select a stronger fixed competitor over those budgets and four orders. Sort by joint count descending, sum of first-token delays ascending, aggregate elapsed time ascending, then deterministic enumeration order. No policy changes after selection. Report closed 128, continuous 128, strict largest-fitting shared budget, the same with FIFO, the two fixed controls and the winner. Collapse no rows even when identical. Save all search scores.

Use 4,000 paired percentile bootstrap replicates resampling traces within each family, seed 2500000, retaining each pair. Report absolute difference and interval. Same procedure for descriptive shift and ablation comparisons. Include a matched ablation replacing only the winner's prefill order with sharing. Estimates are conditional on these generators, fixed algorithm and selected targets, with no correction for secondary comparisons.

Run paired diagnostic sweeps on first 128 primary traces. Add 0, 10, 25, 50, 100, 200 or 400 μs per iteration to the winner only, informing its planner, holding the fixed control at 10 μs. Separately vary gap (1.4, 1.6, 1.8, 2.0, 2.4 ms), first target (12, 24, 48 ms), emit first token on prefill completion or increase real prompt cost to 10 μs without informing the predictor. Compare frozen rules without reranking. Measure host CPU time separately on development data, never feed it to simulated policies.

Compute ceiling is 25,000 full trace runs plus bounded single-decision diagnostics (at most 512 alternatives per example). Stop when the fixed schedule ends. All observed test cases are retired from future confirmation. Single-decision edits are counterfactual replay on identical exogenous input with the original policy resuming. They may inspect outcomes retrospectively and cannot inform online choices.
