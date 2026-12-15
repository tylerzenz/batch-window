# Batch Window research report

Session 01 · December 14, 2026

**Question.** Can a causal policy improve on the original five-request winner under its original service law? Yes, on the specified synthetic mixture. Deadline misses fell from 14.85% to 12.64%, a drop of 2.21 percentage points. The cost was a higher mean and worse tail latency on that mixture.

## What the original got right

The [archived file](../original/Batch_Window_Experiment.html) has SHA-256 `06c565897fe47dfde8b546373a7c37b9ebe70b18fb59f1255e465f10fada051d`. It uses a deterministic 32-bit generator and a FIFO worker. The fixed rule computes the next fill time directly from the arrival array. This shortcut is equivalent to a timer interrupted by arrivals for these fixed rules. Its choice can be reproduced online. A general policy should never receive that array.

The reference waits up to 16 ms, shortened to 12 ms to leave 20 ms for serving four. The original grid searches caps 2–8 and integer waits 0–45, then orders by misses, total latency, cap and wait. The winner was cap five with zero wait. Zero wait still allows batching queued work.

| Quantity | Reference | Fixed 5 |
| --- | ---: | ---: |
| Training misses, 12,288 requests | 2,330 | 1,859 |
| Test misses, 49,152 requests | 9,157 | 7,348 |
| Test total latency, ms | 1,302,799 | 1,054,341 |

Relative reduction was 19.76%. Fixed 5 won 500 traces, tied 466 and lost 58. Its first largest win was 20709 and first largest loss was 20750. The first losing subset in the latter appeared at 4,830,091, using one-based positions 3, 4, 5, 6, 8 and 9. The normalized arrivals were [0, 0, 0, 1, 5, 8]. Waiting 1 ms with cap five fixes that case.

The Python audit independently implements the generator, timer model, grid and subset search. It counts the subsets of size four and below without simulating them. In an eager queue any of those jobs can wait for at most the in-flight batch before its own batch. Two batches with at most four total jobs take at most 28 ms. The reference JavaScript search separately evaluates every subset. The tests compare the archived code, the independent audit and the event engine. See [all grid scores](../results/audit.json).

The original page embeds headline totals, uses one fixed trace length and offers interactive tuning on its published test set. Its Mixed generator randomly draws gaps rather than enforcing strict alternation. Its Bursts generator starts with a second arrival at zero and then adds another 4–10 short gaps. The reimplementation preserves both behaviors. These assumptions affect the score.

## Experiment design

The [protocol](protocol.md) specified the original traffic mixture as the primary endpoint. Each policy gets its own copy of an identical, initially empty worker. An arrival at the current clock is visible before deciding. A dispatch removes the oldest n requests, runs without interruption for 8 + 3n ms, and completes them simultaneously. Capacity is eight. Jobs are never discarded. Latency is completion minus arrival. Exactly 32 ms passes. Policy compute and memory overhead are free in this model.

On each idle decision, the engine passes a frozen copy of the model, time, depth, up to 16 oldest queued timestamps and the 16 most recent arrivals. No trace seed, traffic class, trace length, remaining request count or next arrival enters that interface. A policy can request a positive delay. The environment interrupts that timer at the next arrival. The interface limits access by the supplied policies. Untrusted policy code would need a separate security sandbox. No policy is updated during evaluation.

| Role | Seeds | Requests per trace | Traffic |
| --- | --- | ---: | --- |
| Original tuning | 0–255 | 48 | Original four |
| Archive replay | 20000–21023 | 48 | Original four |
| New training | 100000–102047 | 48 | First eight |
| New validation | 200000–201023 | 48 | First eight |
| Primary test | 300000–302047 | 48 | Original four |
| Additional test | 400000–402047 | 48 | Next four |
| Family shift | 500000–502047 | 48 | Four unseen families |
| Length shift | 600000–600511 | 192 | First eight |
| Token sweep | 700000–700063 | 96 | Separate generator |
| Exploratory sensitivity | 900000–901023 | 48 | First eight |

Every suite cycles evenly over its listed families. The training and validation sets share no seeds. Tree splits and action costs use training traces. Validation selects hyperparameters and the policy used to collect the next round of training states. The original winner remains fixed. The four additional families were available during development. The family-shift generators were excluded from all training and selection.

| Group | Families and construction |
| --- | --- |
| Original | Sparse gaps of 24–65 ms. Steady trace-specific gaps of 5–10 ms with ±3 ms jitter. Bursts separated by 45–118 ms. Mixed short and long gaps. |
| Additional | Poisson arrivals rounded at absolute event times. Alternating high and low waves. Near-simultaneous fan-out groups. A mostly periodic metronome with occasional short gaps. |
| Unseen | A sustained flash crowd between quiet periods. Capped heavy-tailed pauses. Echoes of paired bursts. Sustained overload with 1–5 ms gaps. |

Different seeds sometimes generate the same arrival array. The [post-hoc duplication check](../results/robustness.json) excluded every match to original training, archive, new training or validation and kept one instance of each remaining array. The primary, family-shift and length-shift suites were already unique. The additional suite went from 2,048 to 2,041 traces. Five matched prior arrays. The other two were repeats within that suite. Misses in the distinct subset fell from 26,272 to 19,607.

## Scheduling methods

| Policy | How the online decision is made |
| --- | --- |
| Fixed 5 | Historical winner, immediate dispatch. Fixed 8 is a same-capacity greedy control. |
| Fixed 6 | New validation grid winner. Cap six, wait six. The search tested all 322 settings. |
| Slack | Send the largest group that still saves the oldest job. Drain the queue up to capacity when that deadline is unreachable. |
| Queue plan | Optimize a FIFO partition of the first 16 visible arrivals, minimizing misses and then number of batches. Commit only its first batch and replan. |
| Queue plan · 5 | Restricted control with cap five and a ten-request planning horizon. |
| Pulse | Estimate the arrival interval from up to four clipped, exponentially weighted recent gaps. Allow additional waiting if another job fits. Fall back to Queue plan. 125 configurations were searched. |
| Imitation | Cost-sensitive decision trees trained from exact offline continuation values on training traces. |
| Hybrid | Learned decisions when depth is below eight and the oldest job is younger than 10 ms. Queue plan handles the remaining states. Trees were trained using causal continuation policies. |

**Queue planning.** All currently visible arrivals are ready. After serving i of them in k consecutive batches the clock has advanced exactly 8k + 3i. The planner minimizes misses for each (k, i) by testing every feasible size of the last batch. It recomputes after service. Later arrivals can invalidate its plan.

**Actual learning.** Both tree methods fit split features, thresholds and leaf actions from data. A leaf selects a legal batch size or a 1 ms wait where permitted. Features include request ages, queue depth, recent interarrival spans and how many deadlines each candidate batch would miss. There is a separate tree for each combination of legal action count and wait eligibility. For each visited training state the trainer computes a cost for each candidate action, subtracts the minimum and greedily splits to reduce aggregate regret. The loss charges one point per millisecond of total latency plus a penalty per late response. The price is a modeling choice.

Imitation uses a teacher that can plan the entire training suffix. Validation selected round 1, depth 12 and minimum leaf size 4 out of 27 candidates. Later rounds failed to improve. Hybrid instead asks how each first action would work if a previous online policy controlled the remainder. It starts with Queue plan and tries three rounds for each of two penalties, three leaf sizes and two fallback choices. Validation selected a 2,000-point penalty, round 3, depth 8, minimum leaf size 16 and planner fallback. The selected fit used 203,184 unique per-trace decision states. The deployed model is a small set of decision trees. It has no lookup table of future traffic.

The new validation miss counts were 9,959 for Fixed 5, 9,389 for Fixed 6, 7,958 for Queue plan, 7,882 for Pulse, 8,235 for Imitation and 7,654 for Hybrid. The grid searches are parameter optimization. The learned splits are supervised learning. No neural network was trained.

[Fixed and Pulse selection](../results/selection.json) · [Imitation history](../results/training.json) · [Hybrid history](../results/rollout.json)

## Primary results and failures

| Policy | Misses | Mean ms | P95 ms | P99 ms | Busy ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hybrid | 12,423 | 21.98 | 43 | 51 | 760,744 |
| Queue plan | 12,566 | 21.70 | 43 | 51 | 770,224 |
| Queue plan · 5 | 12,860 | 21.75 | 43 | 51 | 772,568 |
| Pulse | 13,196 | 24.41 | 44 | 52 | 733,648 |
| Imitation | 13,645 | 25.69 | 43 | 52 | 710,400 |
| Slack | 14,176 | 22.20 | 46 | 54 | 774,792 |
| Fixed 5 | 14,600 | 21.47 | 41 | 49 | 766,168 |
| Fixed 6 | 15,331 | 24.07 | 41 | 48 | 725,912 |
| Fixed 8 | 17,496 | 21.57 | 40 | 46 | 757,568 |
| Reference | 18,356 | 26.53 | 42 | 52 | 704,544 |

Hybrid beat Fixed 5 on 859 traces, tied 1,061 and lost 128. It saved 1,476 burst misses and 775 mixed misses. Steady traffic lost 74. Neither policy missed on sparse traffic. The new grid winner underperformed Fixed 5 on the primary suite. Imitation spent less busy time than Hybrid while missing 1,222 more deadlines.

Hybrid saved 2,177 of the 4,342 misses that were theoretically avoidable relative to Fixed 5. Restricting Queue plan to five jobs still saved 1,740. Hybrid's incremental reduction over Queue plan was 1.14% (paired 95% interval 0.62–1.65%). On the additional families, the gain over Queue plan was 5.26%. A large share of the learned benefit comes from near-simultaneous arrivals. On fan-out, Hybrid saved 1,183 relative to Queue plan, more than its 1,090 net savings across the four additional families.

The primary comparison resamples 2,000 matched sets of whole traces with replacement inside each family. Relative reduction is one minus the ratio of total misses, recomputed for each draw. Intervals use nearest-rank percentiles. This preserves request dependence within a trace and the planned workload mix. It measures seed variability conditional on a fixed model and generator. It excludes uncertainty about workload realism, training variation or hardware. Other comparisons are exploratory, without multiplicity adjustment. Throughput divides total requests by summed trace durations including idle time. Worker busy time counts service only.

**Example 300634.** The first five requests arrive at 0, 0, 3, 3 and 4 ms. Hybrid waits to 4 ms and serves all five by 27 ms. Fixed 5 sends two immediately, then five at 14 ms, missing three of their deadlines. Both ultimately use 16 batches, 272 busy milliseconds and finish at 511 ms. Hybrid reaches the minimum of 12 misses while increasing mean latency.

**Example 300229.** On this steady trace Hybrid first diverges at 59 ms by serving four of five. At 122 ms it serves two of four. The next two requests have to pay another batch setup cost. That second choice increases the best achievable total by four. The final score is 20 versus 12 with an offline minimum of 11. This failure arises in the planner branch. Blaming the tree for every loss would be misleading.

**Example 401164.** The full Poisson trace costs Hybrid 11 extra misses. Repeated single-request deletion preserves a smaller failing trace of 13 arrivals. After two milliseconds of waiting, dispatching two at 24 ms forces a miss. Queue plan and Fixed 5 both save all 13. This reduction is locally minimal under single deletions, with no global minimality claim.

**Tighter targets.** In an exploratory 40-cell sweep, Hybrid lost at 20 ms for all five setup costs. At 8 ms setup it missed 28,923 deadlines against 27,361 for Fixed 5. Queue plan missed 25,206 there and beat Fixed 5 on all 40 tested combinations. The model was trained at 32 ms. This result supports testing policies that adapt to the objective.

[Per-trace counts](../results/traces.csv) · [Aggregate results](../results/benchmark.json) · [Failure traces](../results/failures.json) · [Model sweep](../results/robustness.json)

## The offline bound and the cost of a decision

For a fixed sequence of FIFO batch sizes, moving each launch as early as worker availability and the last arrival in that batch permit cannot increase any completion time. Therefore the offline solver need only consider ordered partitions. For each prefix it keeps the nondominated combinations of finish time and miss count. If a partial schedule finishes no later with no more misses than another at the same prefix, it can match or improve every continuation of that other schedule. This proves the pruning rule for this specific service model.

A second solver works backward from an actual decision. It computes the minimum future misses V for the remaining suffix and the current worker clock. If a decision immediately incurs m misses and moves from state s to state t, its opportunity cost is

```text
m + V(t) − V(s)
```

For a wait, m is zero and time advances to the next arrival or timer, whichever comes first. The costs are nonnegative and telescope to actual misses minus the offline minimum. On the primary set, Hybrid matched the bound on 1,112 traces. The remaining gap of 2,165 decomposes into 225 from waits and 1,940 from dispatches. The numbers depend on the path taken and the available opportunities. They do not identify which alternative a causal policy could have predicted.

### No online scheduler always matches the bound

At time zero there are six requests. Request seven will arrive at either 1 or 5 ms. An immediate batch of six completes at 26 ms. The last response completes at 37 ms, on time only in the second future. Waiting 1 ms and sending all seven in the first future completes them by 30 ms. Waiting in the second future pushes a two-batch finish to at least 38 ms. Sending all seven at 5 ms finishes at 34 ms and loses the original six. Sending fewer than six initially leaves an original job for a completion no earlier than 37 ms. Both futures admit zero offline misses, and they require incompatible initial actions. A randomized online rule also cannot guarantee zero on both.

## Token lab

This separate experiment models one to four simulated GPUs sharing a FIFO queue. New jobs arrive with an exponentially distributed gap, a synthetic prompt of 16–511 tokens and a declared output limit of 128. Actual output lengths of 4–128 are hidden from admission decisions. The simulator checks for end-of-sequence after each decode iteration. There is no language model.

A worker admits a request only if it can reserve enough 16-token pages for its entire prompt and declared output. It holds those pages through completion. The chart distinguishes reserved from occupied pages. This conservative scheme prevents overcommit and can leave slots empty. In a tie, the lower-index GPU admits first. A closed batch admits only when empty. A continuous batch admits at every iteration boundary. New jobs never interrupt an in-flight iteration.

Ready sequences decode one token each. Other sequences share the chunk budget for prompt processing in FIFO order. The hypothetical iteration takes 650 μs plus 9 μs per input token, 55 μs per generated token, and 2 μs per occupied page. This cost model deliberately excludes transfer, fragmentation, eviction, synchronization, scheduling overhead and hardware calibration. The interface shows peak concurrency indirectly through per-GPU activity and page counts.

The [token sweep](../results/tokens.json) uses the same 64 seeds at each setting and the same jobs in each matched pair. Each GPU has eight slots, 160 pages and a prefill budget of 128 tokens. The table reports arithmetic means of per-trace output throughput and per-trace p95 time to first token (TTFT). Throughput gain is the ratio of the two mean rates minus one.

| Mean arrival gap | GPUs | Closed tokens/s | Continuous tokens/s | Gain | P95 TTFT, ms | Continuous slower on |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4 ms | 1 | 2,857 | 4,411 | 54.4% | 1,018 → 494 | 0/64 |
| 4 ms | 2 | 5,385 | 7,961 | 47.8% | 336 → 79 | 0/64 |
| 4 ms | 4 | 8,546 | 9,349 | 9.4% | 68 → 10 | 1/64 |
| 12 ms | 2 | 3,527 | 3,606 | 2.2% | 73 → 9 | 4/64 |
| 32 ms | 4 | 1,410 | 1,410 | 0.0% | 8.4 → 7.7 | 0/64 |

The apparent gain contracts as spare capacity grows. Under a low offered load the next arrival can determine throughput even when completed requests have very different latencies. The magnitudes are specific to these equations. They are unsuitable for hardware sizing or cost estimates.

## What to trust

- The deterministic code reproduces the original headline claims. The exact lower bound was checked against exhaustive enumeration for small inputs. Tests vary the future after a common prefix, verify that online actions through the prefix agree and confirm resource conservation.
- The main comparison holds on this traffic mixture under a fixed synthetic service rule. The policy ranking can reverse under a changed objective or workload.
- The results cannot establish a production speedup, power savings, real GPU utilization or cost savings. More complex policies also spend CPU time in a real scheduler. The simulator does not debit that time.
- The benchmark manifest hashes the primary study sources and records the protocol and suite definitions. The full verifier rebuilds the additional experiments and HTML and compares their bytes as well. Keep the release outputs when changing the model so later results retain their original context.

