# Session 03 · When a reply slows down

December 15, 2026 · [Launch](../../README.md) · [Roadmap](../../ROADMAP.md) · [Previous study](../stream/REPORT.md)

**Decision.** Use Full reserve as the reliability reference within the tested physical limits. Gradual rate tracking improved average starts but missed its required gain in joint success. The same tracker performed badly under abrupt changes. Limiting its mistakes recovered most of the lost passes, yet full reserve still served more users successfully. A separate real-workload replay showed why throughput alone can hide a meaningful reduction in waiting.

All GPU and service times here are simulated. Studies 03c and 03d use synthetic traffic. Study 04a replays public arrival and token metadata through the earlier multi-worker simulator. No external model, accelerator, or serving stack was profiled. These experiments use causal estimation, constrained search and arithmetic rules. There is no trained model in this session.

## 03c · Gradual change versus sudden jumps

[Protocol](protocol.md) · [Frozen controls](../../results/drift/freeze.json) · [Study](../../results/drift/study.json) · [Rows](../../results/drift/episodes.csv)

### Model and algorithm

At each launch a single worker admits FIFO heads that fit its eight slots and 160 pages. It reserves prompt plus declared 128 outputs per request, decodes once per ready sequence and devotes up to 256 inputs to shortest remaining prompts first. All schedules drain. End-of-sequence is private until the corresponding token. The planner sees a frozen current state, public targets and a forecast produced from completed measurements. No future arrival, realized length, hidden rate or regime label enters planning.

An episode has 64 jobs. Classes are visible on arrival. Chat gets 24 ms to first token and 1,800 µs per gap. Documents get 48 ms and 2,100 µs. All targets are inclusive. One excessive gap makes a request stalled. A pass requires timely start and zero excessive gaps. A separate pacing check requires the k-th token after the first by first + 400 + k × period, with periods 1,600 and 1,850 µs. Hard gap limits always remain.

For input count x, ready count d, occupied pages p, and hidden state z, in µs,

```text
nominal = 650 + 10 controller + 9x + 55d + 2p
actual  = nominal + ceil(x²/512) + ceil(z × x/8) + background delay
```

The hidden integer z is 0–8 and background delay is 0 or 32. Prices are sampled at launch start and held through that launch. A common external clock uses 12 ms bins. Prices change while jobs are active, including when other jobs are waiting. The two schedules may sample different bins because they take different actions. They see the same underlying process, independent of their launch counts. Uniform integer timing error in [−8,8] is sampled from a separate millisecond field. This is a deliberately restricted noisy measurement interface. Deadline accounting uses actual elapsed time.

- **Full reserve** budgets for z = 8, curvature and all 32 µs of delay for each proposed input count.
- **Rate bound** uses the last 12 launches with prompt work. For completed x > 0, let r be the measured duration minus known nominal and curve. Since background delay is nonnegative, floor(8(r+8)/x) upper-bounds z at that launch under the noise assumption. Add ceil(elapsed/12,000) to bound its current value if the change is at most one per bin. Take the tightest bound, capped at eight. Maximize input by monotone search under the earliest active deadline. The clock and sensor assumptions are essential.
- **Rolling p90** uses an empirical upper quantile of the last twelve rate estimates. **P90 + fallback** uses the worst rate for a 48 ms interval from a surprising launch. **Cumulative** adds the pacing constraint to full reserve. **First reading** and **Fixed 108** keep the old linear assumptions, exposing model misspecification. **Fixed 160** won validation among eight constant allowances under a stall constraint. See [all candidates](../../results/drift/validation.json).

The rate tracker does not explicitly reset a stale upper bound after an inconsistency. Old low estimates can constrain several more decisions after a jump. The chart highlights the first prompt measurement above forecast plus 8 µs. This warning is retrospective. It shows when contradictory evidence became available, irrespective of whether a given rule acted on it.

### Experimental history

Before the pilot I wrote the [protocol](protocol.md). An initial runner counted 15 configurations as 16 and failed its run-count assertion after 180 pilot schedules. I corrected that assertion and repeated the same development block. Including the failed attempt, development used 1,320 runs under the 2,000 limit. The recorded pilot used about 0.32 CPU seconds and 91,296 KiB peak RSS on this host. Input digests are disjoint across the 12 pilot, 64 validation, 384 primary and 192 shift episodes. Selection, sources and the protocol were frozen before opening the tests. Hashes are a local reproducibility record, without external preregistration.

Two arrival patterns cross two cost regimes per block. The main test uses triangle waves and random walks, the shift uses abrupt steps and short shock trains. Results are paired by full episode. The bootstrap samples episodes within four strata 4,000 times. Intervals describe this generator and these fixed policies. Secondary comparisons are exploratory. The frozen experiment ran 5,760 schedules including cost and error diagnostics, about 3.58 CPU seconds and 198,672 KiB peak RSS in the initial run. Host performance varies.

### Gradual changes · 24,576 requests per rule

| Controller | Passed | Stalled | Mean first ms | First p95 ms | Behind pace |
|---|---:|---:|---:|---:|---:|
| Fixed 108 | 19,980 | 1,681 | 15.849 | 39.77 | 7,890 |
| First reading | 17,383 | 4,629 | 15.705 | 39.38 | 8,131 |
| Fixed 160 | 21,307 | 25 | 16.389 | 41.12 | 6,269 |
| Full reserve | 21,500 | 0 | 15.924 | 39.96 | 7,766 |
| Rate bound | 21,552 | 0 | 15.711 | 39.36 | 8,224 |
| Rolling p90 | 21,304 | 253 | 15.799 | 39.62 | 8,086 |
| P90 + fallback | 21,319 | 235 | 15.801 | 39.62 | 8,080 |
| Cumulative | 21,314 | 0 | 16.478 | 41.62 | 0 |

The confirmatory criterion **failed**. Rate tracking delivered 52 more passes than Full reserve, +0.212 percentage points (95% paired interval +0.126 to +0.305), below the stipulated 0.25 point estimate. The 1.33% mean start reduction (1.21–1.46%) and zero observed excess stalls met the other thresholds. It won 64 traces, tied 296 and lost 24. A degenerate zero empirical bootstrap interval on stalls cannot rule out unseen risk. The model-based bound is conditional on the stated inequalities.

Tracking observed 20,800 changes between successive launches while replies were streaming, 3,984 with a waiting queue. Chat passes improved 15,329 to 15,368 of 17,743. Document passes improved 6,171 to 6,184 of 6,833. For prompts ≥384 inputs, passes improved 3,633 to 3,640 of 4,128 and mean admission wait fell 9.52 to 9.39 ms. P95 values average per-episode nearest-rank tails. Pacing failures count requests with any late cumulative token. Preventing all individual excessive gaps still left 8,224 tracked requests behind pace. The cumulative rule removed that failure at a cost of 186 passes relative to Full reserve.

### Where it broke

On 12,288 shifted requests Full reserve passed 10,968 and tracking passed 8,714. The difference was **−18.34 points** (−19.38 to −17.33). Tracking started replies 2.30% faster on average while stalling 2,675 requests and producing 9,950 excessive gaps. Of the stalled requests, 379 already missed first token and 2,547 were chat requests. The rolling fallback reduced stalls to 1,457. Full reserve had zero. These shifts violate the tracker's change-rate assumption while respecting the physical cost limit.

In the first 96 primary episodes, adding 0, 2, 10 or 25 µs only to Rate bound yielded 5,379, 5,363, 5,323 and 5,254 passes versus 5,362 for the unchanged reference. An extra 2 µs consumed nearly the entire gain. These are assumed charges. A −40 µs timer offset caused 2,033 stalls versus zero under Full reserve. Increasing burst delay by 32 µs above its bound caused 1,231 versus 691. No rule can claim protection beyond its assumptions.

A deletion search used 11 diagnostic schedules including the final pair and reduced the worst stall-count example (seed 10400118) to [two requests](../../results/drift/case.json). It kept absolute times fixed. At 584.285 ms, the controller allows 135 inputs and predicts 2.099 ms against a 2.100 ms gap target. Actual duration is 2.185 ms. A single job cannot have prompt interference from another in this model. The example is retrospective and selected for explanation.

## 03d · Put a hard limit on the number of excessive gaps

[Protocol](../contain/protocol.md) · [Results](../../results/contain/study.json) · [Rows](../../results/contain/episodes.csv) · [Controller](../../src/drift/limited.mjs)

I designed this follow-up after seeing 03c's jump failure. It tests entirely new seeds from familiar shape classes. No learning or tuning. Across 768 new traces, SHA-256 checks exclude duplicates against all 652 earlier 03c traces. The main comparison uses 256 abrupt episodes, balanced across the four arrival/shape combinations. A second 256 use gradual changes. Two more blocks of 128 deliberately challenge the assumptions.

### Why the limit holds

Give a run an allowance K of excessive gaps. At every launch, order already-streaming requests by their next hard deadline. Let r be the remaining allowance.

1. Compute the largest prompt allocation predicted to protect everyone under the current rate estimate.
2. If there are more than r active streams, also require the full physical cost bound to fit before the (r+1)-st earliest deadline. Take the smaller allocation.
3. After completion, debit the actual number of late gaps. Never reset at idle times or rate changes.

If the cost limit is valid and decoding alone fits, at most r streams can violate the hard deadline on this step. Ties are protected together. The next allowance is nonnegative, so induction bounds the total across the episode by K. A request with multiple late gaps consumes multiple units. K = 0 matches the full-reserve schedule. This says nothing about first-token or cumulative deadlines. It requires accurate gap accounting even if the rate measurement is biased.

### Sudden jumps · 16,384 requests per rule

| Controller | Passes | Stalled requests | Late gaps | Most gaps in one run | Mean first ms |
|---|---:|---:|---:|---:|---:|
| Rate bound | 11,516 | 3,667 | 13,354 | 126 | 14.552 |
| Cap 7 | 13,598 | 1,081 | 1,738 | 7 | 14.820 |
| Cap 4 | 13,906 | 719 | 991 | 4 | 14.850 |
| Cap 2 | 14,222 | 398 | 479 | 2 | 14.875 |
| Cap 1 | 14,400 | 208 | 208 | 1 | 14.895 |
| Full reserve | 14,582 | 0 | 0 | 0 | 14.921 |

**Cap 1 versus tracking passed its criterion.** +17.60 percentage points (paired 95% +16.78 to +18.43), 255 wins and one tie, zero breaches. Against Full reserve it lost 1.11 points (−1.21 to −1.00). In this sudden-change block, allowing one gap saved about 26 µs on average first-token delay while losing 182 passes against Full reserve. The limited controller is useful for understanding risk. Full reserve remains the recommended reliability reference.

On gradual traces, cap 1 gained just +0.031 points over full reserve (−0.037 to +0.104), giving up most of tracking's advantage. Adding 5 µs per launch to cap 1 moved the first 64 gradual episodes to −0.46 points versus full reserve. On biased telemetry every tested cap held. When extra physical delay reached 80 µs beyond the expected ceiling, cap 1 failed in 126 of 128 episodes and reached 196 excessive gaps in one. The follow-up ran 4,608 policy evaluations plus 128 cost checks. Confidence intervals use 4,000 paired whole-episode resamples within strata.

**Featured example.** Seed 11100026 is the largest cap-1 improvement in this abrupt block. Rate bound passes 28/64, cap 1 passes 59 and full reserve passes 60. On A's first miss at 12.853 ms it schedules 97 inputs with a 1,795 µs forecast. Realized cost is 1,843 µs. B restricts its overlapping launch to 93 inputs and finishes that launch in 1,799 µs. A's measurement first contradicts its prediction at 14.696 ms. The warning arrives too late to undo that first interruption. Moving the cap slider recomputes the entire policy. The two simulations can begin overlapping steps at different times.

## 04a · Real arrivals, simulated service

[Source and permissions](../../data/README.md) · [First window](../../results/trace/azure.json) · [Twelve windows and joined runs](../../results/trace/windows.json)

The [Azure code trace](https://github.com/Azure/AzurePublicDataset/blob/master/AzureLLMInferenceDataset2024.md) associated with [DynamoLLM](https://arxiv.org/abs/2408.00741) provides timestamps, input counts and generated counts. I took the first 1,536 rows, a 59.894067-second prefix with 3,668,502 inputs and 34,749 outputs. Each time is relative to the first arrival while preserving microseconds. No length is clipped. The original deployment, service limits, network and execution times are unknown. These are **descriptive replays** of one short, contiguous, previously inspected sample, with no independent test claim or confidence interval.

The original Token lab accepts the long inputs without changing its service law. Each worker has eight slots, 1,024 pages, cap 128 and a common public 2,048-output reservation. These are modeling choices. The lab exposes the end only on emission. Closed batches and continuous admission see identical jobs. The smaller Drift simulator has different resource limits and has not been calibrated on this input.

| Simulated GPUs | Continuous throughput wins / ties / losses across 12 windows | Pooled throughput change after resets | Joined throughput change | Joined first p95 ms, closed → continuous |
|---|---:|---:|---:|---:|
| 1 | 12 / 0 / 0 | +8.83% | +9.86% | 31,374 → 23,323 |
| 2 | 6 / 4 / 2 | +0.57% | 0.00% | 477.607 → 315.921 |
| 4 | 2 / 9 / 1 | −0.03% | 0.00% | 139.067 → 139.067 |

The first two-GPU window illustrates a reversal. Continuous admission improves first-token p95 from 454.00 to 281.75 ms. The last request to finish in both is #126. It is admitted at the same time but its first token comes later with continuous admission, and the episode lasts 4.498393 instead of 4.406181 s. The workloads emit exactly 3,619 outputs each, so throughput drops 2.05%. The same sign pattern occurs twice in twelve windows.

I extended the descriptive comparison after noticing that reversal. Summing outputs and durations of separately drained windows changes both queue history and the timing denominator. The uninterrupted run preserves all boundary gaps. Both two-GPU schedules finish with request #1536 at 59.926858 s and reach 579.857 outputs/s. Peak queue falls from 18 to 12. Completion p95 drops from 528.240 to 380.357 ms. Equal throughput can coexist with a meaningful latency difference. There is no evidence here of an Azure hardware speedup.

## Verification and continuation

Run `sh lab.sh drift` for these studies, `sh lab.sh verify` for the complete project, `sh lab.sh ui` for offline browser checks. The first two need Node and Python only. The new numerical checks include prefix invariance, constant-service agreement with the previous engine, integer budget enumeration, reservation bounds, emission totals, cohort metrics, 10,496 matched test and sensitivity rows, real-trace ordering and every window seam. [Python replay](reference.py) uses JS-generated exogenous fields and jobs, independently schedules, exhaustively enumerates and compares all 4,487 launches and 13,281 emissions on 12 sample schedules. It does not independently reproduce the random generator.

Preserve the frozen code and input hashes. The two drift runners share launch primitives and use separate event loops. Maintain differential checks until they can be consolidated behind a versioned service interface. The sample importer presently uses the older engine. The next high-value task is to establish a common measured-service adapter, quantify the effects of context length and variable cost, and retest ranking stability before adding more policy complexity. See the [roadmap](../../ROADMAP.md).
