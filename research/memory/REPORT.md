# Phase 05 · When a bigger KV cache interrupts a reply

December 15, 2026 · [05a plan](protocol.md) · [05b plan](capacity.md) · [Launch the lab](../../index.html#memory) · [Raw results](../../results/memory/)

**The finding.** With enough repeated prompts, a scheduler that shares prefix pages and adjusts how much future space it promises met three predefined service tolerances using 64 pages against a 128-page control. At 64 pages it still interrupted 56 of 6,144 replies. Longer generations and changing prefixes broke the result. The page counts are simulated token capacity. They do not measure GPU bytes, device speed or cost savings.

## Why change the engine?

Previous token labs could show a budget or count reserved pages. They could not explain which physical page was still pinned, which requests owned it together, or what happened to already emitted tokens when the next allocation failed. The [new simulator](../../src/memory/engine.mjs) keeps integer microseconds and the earlier convention of one prompt chunk alongside streaming replies. Its [page pool](../../src/memory/pool.mjs), [rules](../../src/memory/policy.mjs) and [generator](../../src/memory/traffic.mjs) are separate. These experiments use a new timing law. Results across the older studies cannot be added.

Physical pages and prefix reuse draw on the ideas in the [PagedAttention paper](https://arxiv.org/abs/2309.06180) and [vLLM prefix caching design](https://docs.vllm.ai/en/latest/design/prefix_caching/). Here, group and index stand for an exact common prefix. We simulate no model weights, actual attention tensors, page transfers, fragmentation outside the pool, kernel launches on a GPU or production allocator. Public traffic has no prompt content from which to infer this locality. The separate [CPU transfer study](../transfer/REPORT.md) measures a different system.

At each launch a single simulated worker uses eight slots, admits at most one FIFO request and processes up to 64 input or recovery tokens for one prompt. Each ready reply emits one token. A request passes if its first token arrives within 36 ms of arrival and all later gaps are at most 2 ms, including deadline equality. A stall is any such late gap. All requests drain. Realized output length is used for input validation and emission termination only. The scheduler receives no arrival suffix, seed or hidden length. Forecasts come from completed requests.

## 05a · Equal memory first

In a pilot we checked private ownership and sharing invariants. We then screened rules on 48 distinct 32-request workloads. The 8-workload pilot ran twice including the selection replay, for 928 development runs overall. Fixed cushions and rolling quantiles were searched by hand-defined criteria. These are heuristics with parameter selection. No neural network was trained in 05. The [lock](../../results/memory/freeze.json) records all candidates, program hashes and traffic fingerprints.

The selected fixed rule promises 48 output positions. Feedback uses the lower median of 16 recent completions, initialized with four 32-token examples. An eviction adds 64 positions of caution, decreasing by eight per subsequent completion. Surviving the estimate earns extra headroom. The cheapest-context-per-exclusive-page eviction alternative lost selection to evicting the highest request ID among eligible residents. The lowest resident ID is protected. Following a fault, admissions wait for a completion. Missing state is rebuilt before new outputs can be emitted. The [protocol](protocol.md) specifies all timing terms, including allocation, replacement and reprocessing.

**192 fresh workloads, 6,144 requests per policy, 64 pages with 16 tokens each.** Mean first-token latency includes queueing. Held pages are the time-weighted promises left unfilled while busy, excluding live allocations. A cached idle page can be reclaimed to fulfill such a promise. Output rate uses the sum of drain durations.

| Rule | Pass | Stall | Mean first ms | Held pages | Output tokens/s | Evictions | Rebuilt tokens |
|---|---:|---:|---:|---:|---:|---:|---:|
| Full private reservation | 3,030 | 0 | 66.82 | 18.64 | 2,786 | 0 | 0 |
| Next token | 4,305 | 401 | 32.38 | 1.08 | 3,264 | 559 | 76,637 |
| Fixed 48 | 4,153 | 50 | 37.48 | 6.63 | 3,214 | 51 | 8,955 |
| Feedback | 4,313 | 90 | 35.33 | 4.94 | 3,242 | 90 | 15,247 |
| Shared reservation | 3,857 | 0 | 43.69 | 19.60 | 3,143 | 0 | 0 |
| Shared feedback | 5,176 | 59 | 17.22 | 4.38 | 3,608 | 59 | 5,404 |

Each 95% interval below uses 4,000 paired whole-episode bootstrap samples stratified by the four traffic regimes. Thresholds were registered before evaluation. These intervals describe generator variability within those strata. They do not cover model misspecification.

1. Private feedback raised the pass rate over private full reservation by **20.88 percentage points** [18.41, 23.27]. Stalls rose by 1.46 points [1.22, 1.71], within the registered two-point ceiling. The mean first-token delay fell 31.49 ms. The worst initial admission delay still reached 277.52 ms.
2. Adding reuse to feedback improved passes by **14.05 points** [12.17, 15.95] and lowered stalls by 0.50 points [0.23, 0.78]. It reused 368,064 input positions including reloads. Time spent per reader still includes that reader's logical pages.
3. Next-token admission was a surprisingly strong pass-count control. Feedback gained only 0.13 points [−0.26, 0.52] against it. The measurable advantage was avoiding 311 stalled replies. Fixed 48 gave up 160 passes in exchange for 40 fewer stalls than private feedback.

On the separate 96-episode challenge, full reservation passed 1,067 of 3,072 without interruption. Private feedback passed 1,334 with 162 stalled. Shared feedback passed 1,464 with **201 stalled**. The reliability constraint no longer held. These harder regimes include long replies and a workload where both length and locality change. This comparison alone cannot isolate those two effects.

### Where the timing bound comes from

For private full reservation with 16-token pages and up to 128 pages, every admitted request can grow all the way to its public cap. Without preemption, each streaming request emits on every launch. A launch with prompt work uses at most 64 input tokens, seven decodes, 128 logical pages and eleven new pages. Its duration is bounded by 660 + 576 + 385 + 256 + 44 = **1,921 µs**. A decode-only launch costs at most 1,388 µs. Both are below the 2 ms gap limit. First-token times have no corresponding protection. This bound depends on the synthetic costs, private pages, eight slots and the stated cap. It explains the zero-stall reference.

Smaller pages can backfire. In the first 32 episodes with a fixed 1,024 positions, 8/16/32-token blocks wasted an average 15.51/31.51/61.72 slots but passed 849/896/896 requests respectively under shared feedback. More logical pages cost time. At 8 tokens per page, 26 stalls occurred with only nine evictions. At 16 tokens, tripling the recovery charge alone changed 896 passes to 870 and nine stalls to 36 despite the same nine evictions. Removing the idle prefix cache left 895 passes. These checks are exploratory.

## 05b · A separate test of half the capacity

After seeing the first sweep, we registered a second test on 192 new standard and 96 new challenge workloads. Compare shared feedback at 64 pages against private reservation at 128 pages. A pass requires the lower pass-rate bound to be at least −2 points, the upper stall-rate bound no more than +2 points and the pooled output rate at least 98% of control. Capacity and policy both change. This is a test of the combination.

| Traffic | Baseline passes | Half-cache passes | Pass difference and 95% interval, points | Stall difference and 95% interval, points | Rate change | Decision |
|---|---:|---:|---|---|---:|---|
| Standard | 5,234 / 6,144 | 5,297 / 6,144 | +1.03 [0.016, 2.051] | +0.91 [0.684, 1.172] | +2.14% | Meets all three |
| Long or changing | 1,639 / 3,072 | 1,470 / 3,072 | −5.50 [−6.25, −4.75] | +5.92 [5.24, 6.64] | −9.69% | Misses all three |

On standard traffic, 41 episodes gained passes, 33 lost and 118 tied. The lower bound for improvement barely clears zero. The primary question concerns tolerances. At equal 128-page capacity, private feedback passed 5,425 and shared feedback 5,690. A user who can afford the larger pool still has reason to keep it.

**Same requests, changed keys.** Around 80% of requests are eligible to share. We preserve 0%, 50% or 100% of eligible namespaces using the same per-request random draws. Others receive unique group IDs. At 64 pages on standard traffic the pass counts were 4,480, 4,749 and 5,297. Private feedback managed 4,487. The small difference from the unique-key control reflects cold-cache bookkeeping. At full retention the prefix-only 64-page reserve control passed 3,929.

| Eligible keys retained | First tested capacity meeting all limits, standard | Long or changing |
|---|---:|---:|
| 0% | 96 | 112 |
| 50% | 80 | 112 |
| 100% | 64 | 96 |

Every larger sampled capacity also met the limits for its row. These are descriptive crossings on a sparse grid. They are neither exact minima nor guarantees for individual workloads.

### Who gained and who lost?

This retrospective analysis regenerates only the two existing comparison arms. Each replay must match every field of the archived episode CSV before contributing. Final reply length is used solely to analyze outcomes. The [request rows](../../results/memory/impact.csv) use zero-based request indices. The UI uses one-based labels.

| Traffic | Passed both | Newly passed | Lost pass | Failed both | Long replies stalled | Short replies stalled |
|---|---:|---:|---:|---:|---:|---:|
| Standard | 5,125 | 172 | 109 | 738 | 40 / 1,293 | 16 / 4,851 |
| Long or changing | 1,463 | 7 | 176 | 1,426 | 176 / 1,911 | 6 / 1,161 |

The net 63 extra passes hide 109 regressions. Of those, 82 had a late first token and 29 had a late gap, with two in both sets. Long replies (64 or more output tokens) stalled about **9.4 times** as often as short replies on standard traffic, 3.09% versus 0.33%. Longer replies have more opportunities to be interrupted. The association does not isolate an effect of length. In each main 64-page comparison the sets of evicted and stalled requests coincided. Changing costs or granularity broke that link in 05a.

## Explain a failure in Memory

- **One page too many.** A bounded search spent 2,775 replays including the adjacent scan, reduction and branch search. Of 1,792 adjacent comparisons on 32 exposed workloads, 28 lost passes after adding one page. The selected 32-job case lost five. Repeated single deletions left twelve requests with the effect. This is a local reduction without a global minimality proof.
- At 40 pages request #12 enters at 92.215 ms and passes. At 41 pages it enters at 75.070 ms. At 88.230 ms the launch needs one more page and evicts #12 with 136 tokens of context. It gets 96 back from the prefix cache, rebuilds 40 and resumes at 99.340 ms. **The 11.110 ms gap costs a pass even though the whole run finishes sooner.** The extra space changed the admission decision.
- **Choose the eviction.** For seed 18300000, next-token admission at 48 pages evicts #21 at launch 114. Evicting #17 changes 20 passes to 22 with two stalls in both runs. This is a hindsight intervention. It is unavailable to the evaluated rules. **The shared prompt** is a deliberately selected 10-to-32 pass win.

## Verification and next question

Run `sh lab.sh memory`. It reproduces the locks, 9,600 evaluation runs, explanatory cases, 8,640 replication runs, matched-request analysis, independent Python checks and the separate CPU transfer report from stored samples. All writes go to a new directory under `build/`. Across development, study and replication, 632 full workload hashes are distinct. Treat all as exposed.

The [Python reference](reference.py) counts prefix identities and context lengths without assigning physical page IDs. It independently generates traffic and compares 96 05a runs, all 576 main 05b schedules including the 9,216 request pairs, and both sides of the reduced example. Tests inspect exact physical ownership and terminal accounting, including repeated evictions. At drain, processed input plus reused positions minus discarded context equals original prompt work. Decoded output equals requested output. Infeasible jobs are identified before a simulation. These checks cannot validate the assumed service law.

**Next experiment.** Protect replies that have already started. Price the lost admission opportunities at fixed 64, 80 and 96 pages. Compare a rule that reserves an extra block before first emission, a remaining-gap guard and a conservative full-cap rule. Freeze the service and worst-cohort targets first. Use new seeds, separately vary locality and length, and charge decision overhead. Start an exact small-instance solver to check which losses are avoidable.
