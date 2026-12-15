# Session 04 · The scheduler believed its own forecast

December 15, 2026 · [Local lab](../../index.html#calibration) · [Roadmap](../../ROADMAP.md) · [Prior findings](../drift/REPORT.md)

The most accurate model of one CPU call predicted that its own scheduler would never interrupt a reply. In a CPU-timed replay, **596 of 1,536 requests stalled**. The scheduler repeatedly chose work just inside the forecast limit. A small error on a single step could delay several active replies at once. The useful question for a scheduler is how often a prediction is wrong at the decisions it actually makes.

**Recommendation.** Keep both the upper guard and Cap 4 as benchmarks. The upper guard started faster and had slightly more passes in both primary blocks, while Cap 4 stalled fewer requests. The first comparison did not establish a reliable advantage in passes. A separate correction for uncertain predictions deserves a fresh-day replication before use in any planning decision.

## Evidence and scope

Only the duration of the [C forward pass](block.c) is measured. The worker, synthetic workload, admissions, output lengths, 3 µs dispatch debit, deadlines and scheduling outcomes are simulated. Each step requested a CPU call of the shape that the scheduler chose, then advanced simulation time by the median of three calls plus dispatch. This is a closed-loop experiment on a small random-weight block. It cannot predict absolute latency, throughput or optimal scheduling for a trained language model, GPU, Azure deployment or the earlier experiments. The Azure sample remains separate.

- Apple M1 Pro, macOS arm64, Apple clang 15.0.0, `-std=c11 -O3`, single-thread FP32. A width-64 pre-normalized residual block runs four heads of causal softmax attention with cached K/V, output projection and a width-128 SiLU feed-forward network. Dense loops share weights across four rows with a scalar row tail. No vocabulary head, sampling, inter-layer communication or model download.
- Deterministic synthetic states and prefix caches are staged outside measurement. Context counts advance, but cached values do not propagate across launches. The monotonic timer excludes IPC, staging, checksumming and scheduler computation. Cache warmth, compiler, clock resolution, frequency and background load can affect timings. The host ran normally with no core affinity or thermal control. Repeated forwards measure warmed work. No claim about single-call tail latency.
- A launch can process up to 32 input rows from one request and one decode row per ready sequence. One worker, eight slots, 96 pages of 16 tokens, whole reservations with a public output limit of 32. Each admitted request has at most 192 prompt tokens. Prefixes for model inputs are limited to 0–224. Decoding starts on a separate step. The controller sees only arrived work and completed tokens. A request must start within 3 ms and keep every later gap at or below 95 µs. A single excess gap counts the request as stalled even after a late start.
- The two-stage adapter in [replay.mjs](../../src/calibration/replay.mjs) chooses work before yielding a frozen launch description. Live measurement, recorded medians and [simulation models](../../src/calibration/service.mjs) consume the same interface. A test matches every emission, step time and reserved and occupied page count of the 02 engine under matching FIFO allocations. The older engines and studies remain intact. The measured domain allows only one prompt segment per launch.
- Model fitting uses weighted least squares on measured times or table interpolation. Scheduling uses constrained search with a fitted service model. There is no learned text model or reinforcement learning in this work. The work on chunked prefills in [SARATHI](https://arxiv.org/abs/2308.16369) motivates testing mixed steps. The CPU experiment does not reproduce its GPU results.

## 04b · Timing accuracy versus ranking

[Protocol and pilot history](protocol.md) · [Frozen models](../../data/calibration/freeze.json) · [Results](../../results/calibration/study.json) · [Per-run CSV](../../results/calibration/episodes.csv)

504 grid shapes for fitting, 320 disjoint validation shapes, 312 separate upper-margin shapes, 152 disjoint test shapes including new prompt widths and decode counts. A shape contains an input row count, its previous context and a vector of decode contexts. Each grid result uses seven observations. An extra 48 repeated shapes showed median change 0% and 95th percentile absolute change 12.5%. Trials, including outliers, are retained.

The additive baseline refits coefficients for input count, decode count and pages. Attention replaces pages with the number of causal query-key pairs. The selected model splits total rows into four-row tiles and the remainder, and includes active sequence count and pair count. The grid linearly interpolates between legal vertices using row-weighted prior context. All costs round to whole µs, minimum one. The selected fit used the lowest validation mean absolute percentage error among the challengers. Each upper factor came from rank 298 of 312 actual-to-estimate ratios, floored at one.

| Timing model | Validation error | Test error | Mean absolute error | Test p95 absolute % error | Rank loss | Throughput error |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Additive | 14.85% | 16.02% | 31.35 µs | 35.77% | 14.87% | 2.34% |
| Attention | 3.71% | 3.56% | 5.32 µs | 9.52% | 8.60% | 2.36% |
| Four-row tiles | 2.71% | 2.64% | 4.46 µs | 6.43% | 15.33% | 1.87% |
| Grid | 5.00% | 5.63% | 8.78 µs | 18.18% | 7.13% | 1.99% |

The primary timing criterion passed. Mean absolute percentage error fell **83.50%** relative to additive, paired 95% interval 80.71–85.95%. The selected model's errors were 2.78% on 32 prompt shapes, 2.93% on 24 decode shapes and 2.52% on 96 mixed shapes. Its upper multiplier of 1.741 covered all 152 test medians. That is a conservative estimate on this test, with no hard cost guarantee.

The separate scheduling challenge measured five policies on 64 new workloads of 24 requests, balanced by renewal or clustered arrivals and shorter or longer contexts. The shape holdout evaluated launch times alone. Recurrent shapes are expected in the policy study. Ties between predicted pass counts cost half a reversal on strict observed pairs. Rank loss is averaged over episodes with strict comparisons. Four-row tiles reversed 33 of 529 strict pairs and forecast 98 ties, against 9 and 59 for interpolation. The ranking comparison is exploratory. Static estimates can agree with their own guard by construction, biasing policy comparisons.

| Controller | Passed / 1,536 | Requests stalled | Mean first token | Mean episode p95 gap |
| --- | ---: | ---: | ---: | ---: |
| Cap 4 | 953 | 13 | 3.159 ms | 40.0 µs |
| Cap 16 | 351 | 1,153 | 2.666 ms | 128.7 µs |
| Cap 32 | 355 | 1,149 | 2.950 ms | 234.6 µs |
| Point guard | 657 | 596 | 2.758 ms | 97.3 µs |
| Upper guard | 964 | 18 | 2.823 ms | 57.5 µs |

Both guards enumerate the feasible input counts. If any stream is waiting for another token, point guard takes the most work whose predicted duration fits. Upper guard uses the calibrated upper estimate. Full cap remains available without a streaming deadline. Upper guard gained 19.99 percentage points over point guard (16.80–23.31) and 0.72 points over Cap 4 (−0.65 to 2.02). Adding 10 simulated µs per step to the point guard reduced simulated passes from 996 to 954. That sensitivity run used the same fitted timing model for planning and service. Hardware scheduling overhead remains unknown.

**Featured failure.** Seed 14100029 was selected for its extreme ranking reversal. The forecast gave point guard 24 passes and Cap 32 eight. CPU replay gave point guard four and Cap 32 eight. At launch 10, five ongoing replies share a launch with 12 prompt rows. The 91 µs kernel estimate grows to 94 µs with dispatch. A 94 µs CPU median grows to 97 µs with dispatch. All five gaps cross 95 µs. The entire run changes from 9.464 to 9.555 ms. The top chart predicts each recorded shape. The two whole-run summaries let the clocks diverge. Moving the gap slider changes the score only.

## 04c · Forecasting stalls

[Protocol](../uncertainty/protocol.md) · [Saved predictions](../../data/uncertainty/predictions.json) · [Results](../../results/uncertainty/study.json) · [Per-run CSV](../../results/uncertainty/episodes.csv)

The 04b point-guard schedules became development data. Group their observed-to-predicted ratios by step type and predicted duration. Each new simulation samples one ratio per launch from the corresponding group with fallback to the same type. This assumes independent errors. We froze 48 stochastic simulations and one point simulation per rule and workload before acquiring responses. The new guard keeps 9 µs free, the 95th percentile excess on 5,575 streaming mixed launches with estimates ≥75 µs. A total of 64 fresh workloads went through all four rules. The first four seeds per stratum were repeated separately.

| Rule | Passes | Stalled | Mean first ms | Single forecast MAE | Ensemble MAE | Central 90% covered |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Cap 4 | 946 | 4 | 3.096 | 0.06 | 0.18 | 64/64 |
| Point guard | 682 | 551 | 2.706 | 8.61 | 5.12 | 38/64 |
| Upper guard | 964 | 18 | 2.805 | 0.28 | 0.88 | 62/64 |
| 9 µs margin | 922 | 126 | 2.686 | 1.97 | 3.45 | 43/64 |

The primary point-guard criterion passed. The mean absolute stall-count error decreased by 3.49 requests per episode (95% interval 1.69–5.23). **All three other policies had worse predictions.** The point rule averaged 11.92 forecast stalls and 8.61 actual replay stalls. Of 26 misses, 23 were below the simulated range. Rank loss among the four rules fell from 48.33% to 9.66% on the 58 workloads with strict comparisons. This is a different set of policies and a new evaluation.

The new margin rule gained 15.63 percentage points in passes over point guard but lost 2.73 points against upper guard (−4.62 to −1.04). The control was faster on average. Its interruptions remain expensive. Repeated identical workloads under point guard changed stall counts by 5.38 on average. The point-versus-margin ranking strictly reversed on two of 16 repeats. This variation and the independent-error assumption limit interpretation.

## 04d · Correcting the range

[Protocol and scoring references](../uncertainty/interval.md) · [Frozen forecasts](../../data/interval/predictions.json) · [All outcomes](../../results/interval/study.json)

The 64 earlier point-guard outcomes were used only for calibration in this follow-up. We froze four interval forecasts for another 64 workloads. We compared the previous central simulation range with a constant interval and two corrections based on past misses. Width costs one per unit and each count outside the interval costs 20, following the [interval score](https://sites.stat.washington.edu/raftery/Research/PDF/Gneiting2007jasa.pdf#page=13). Lower is better. The correction follows the residual ranking idea from [conformalized quantile regression](https://arxiv.org/abs/1905.03222). Distributional assumptions are uncertain here. Interpret coverage empirically.

| Forecast | Covered | Mean width | Mean score |
| --- | ---: | ---: | ---: |
| Original | 25/64 | 7.89 | 80.08 |
| Fixed 0–19 | 63/64 | 19.00 | 19.31 |
| Add 8 on both sides | 55/64 | 18.64 | 24.27 |
| Extend 10 below and 1 above | 60/64 | 15.16 | 17.03 |

The separate correction passed the predeclared test with an 11.81% score reduction versus fixed. The paired 95% interval for the absolute gain was only 0.09–4.20 points. The fixed range covered more, and a mean width of 15.16 on a 24-request problem is still broad. The question remains whether the improvement would survive another day.

## Reproduction and evidence limits

- `sh lab.sh calibration` refits, reselects, checks hashes, regenerates both forecast sets, recomputes schedules, bootstrap intervals and rankings, runs the independent Python reference, and checks seven generated files byte for byte. No compiler is required. `sh lab.sh verify` also rebuilds the older studies. `sh lab.sh collect` separately profiles the local host for a new 04b example under `build/profile-*` using a C11 compiler. It leaves frozen files untouched. New measurements will vary.
- [Collection and raw data](../../data/calibration/README.md) describe units, timing, hashes and sources. The numerical C versus scalar Python check compared 1,728 output components, maximum absolute error below 0.0000003. [Independent Python replay](reference.py) replicated all 162,333 launch shapes and schedule-level outcomes for 04b and 04c. In 04d the Python scheduler drove the C process and JS reproduced all 12,101 launches. None of those cross-checks establish physical accuracy beyond this target.
- The three captures have 192 distinct workload hashes and 704 schedules including repeats. All primary comparisons used 4,000 paired whole-unit resamples within defined strata. Confidence intervals are conditional on these inputs, fitted policies and timing samples. They do not account for device selection, neighboring time dependence, model search or future-day variation. Secondary comparisons are exploratory. Protocols and hashes serve as local records. No external registration.
- Next test the locked profiles on an independent day and a different block configuration. Evaluate timing error, stall-count error, coverage, width, interval score and ranking stability before making any further changes. Check whether preserving correlated residuals or reserving processing time by service class helps. Keep the original measurements as a permanent regression fixture.
