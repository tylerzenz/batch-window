# Batch Window · Why the best score hid 4,057 stalls

Local research edition · December 15, 2026 · [Launch](../../README.md) · [Roadmap](../../ROADMAP.md) · [Raw evidence](../../results/stream/)

**Recommendation.** Protect all active replies in the nominal simulation. A strict next-token guard got 11,955 passes, just 11 fewer than the selected policy, while avoiding all 4,057 stalled requests. If prompt service might cost an extra microsecond per token, leave headroom. Test sustained, changing service before extrapolating these results.

All inference figures below come from a deterministic simulator with synthetic arrivals. The host timing section measures JavaScript execution only. Studies 02, 03a and 03b have different estimands and cannot be combined into a single percentage.

## What the audit established

I inspected the working tree, the available project discussion, existing release files, the supplied HTML, engines, policies, UI, training, analysis, tests, and the local publication path. The base was `a409f05`. An existing untracked project reminder was left in place. No live service was queried for the audit. A local rebuild before development passed all 19 tests and reproduced 13 files byte for byte. The [original](../../original/Batch_Window_Experiment.html) retains SHA-256 `06c565897fe47dfde8b546373a7c37b9ebe70b18fb59f1255e465f10fada051d`.

- **The original numbers hold.** The independent Python generator and timer model, archived JS and causal engine agree on 322 rules, the five-request zero-wait winner, 9,157 to 7,348 misses on 49,152 test requests, and the six-request counterexample at subset 4,830,091. The archive's next-fill lookup has an equivalent arrival-interrupted timer for that fixed rule. The public test and displayed examples have already been explored.
- **The strongest work is attribution.** In [Session 01](../REPORT.md), exact FIFO dynamic programming bounds what an online scheduler could save under the stated service law. Across 2,048 paired primary traces, Hybrid cut misses from 14,600 to 12,423 among 98,304 requests, a relative reduction of 14.91% (95% interval 14.00–15.78%). Planning explains 2,034 of those 2,177 saves. A trained component explains 143 more. Mean latency rose 21.47 to 21.98 ms, p95 rose 41 to 43 ms, and steady traffic incurred 74 more misses. A tighter 20 ms target reversed the result. Earlier CART fitting is real learning. Grid selection and the new feedback rules are deterministic optimization and control.
- **Statistics need care.** The old additional suite had five previously seen arrival arrays plus two repeated cases. Its distinct-trace sensitivity was 25.37% versus 25.35% originally. The primary result was unaffected. Hash entire workloads before evaluation. Replaying a seed is useful for regression only. Source hashes cover specific files, so the full clean rebuild remains necessary.
- **The old token lab is useful but incomplete.** It models closed and continuous admission on one to four simulated workers with a shared FIFO queue. Across 64 matched seeds at a 4 ms mean gap and two workers, continuous admission raised mean throughput from 5,385 to 7,961 tokens/s. The gain disappeared with spare capacity. Only first and last emission times were available per request. A stream can stall and catch up between those timestamps. This justified studying individual launches before adding more GPUs.
- **Engineering limits.** The FIFO model charges no decision time. Simple page reservation cannot test fragmentation, sharing or recovery. Independent simulated workers have no transfer or topology. The offline named-module packer uses a limited syntax transform. Main-thread scans, object snapshots, repeated queue scans and retained timestamp arrays are adequate for these bounded examples. Larger traces need a summary path, worker isolation and measured profiling. The current policy API enforces a causal observation boundary for built-in rules. It is insufficient for running arbitrary untrusted programs.
- **Release boundary.** The repository separates the offline build from the static introduction, archive, tests, manual deployment and search-exclusion header. The new local preview links into Decisions. The previous live version, public repository, release artifacts and indexing settings were left alone.

## Relationship to real systems

[Slotted prompt chunks in Sarathi-Serve](https://arxiv.org/abs/2403.02310) and [vLLM's optimization guidance](https://docs.vllm.ai/en/stable/configuration/optimization/) motivate letting generation continue alongside prefill. The [vLLM scheduler source](https://github.com/vllm-project/vllm/blob/main/vllm/v1/core/sched/scheduler.py) handles token budgets and memory management together. Our simplified budget caps prompt input alone and reserves entire sequences.

The closest related method I found is [SLOWeave](https://arxiv.org/abs/2609.07883), which also maximizes the prefill chunk under a predicted next-decode deadline. [Reservoir](https://arxiv.org/abs/2612.10091) explores cumulative deadlines, a per-gap cap and online residual reserves. [Etalon](https://arxiv.org/abs/2407.07000) motivates measuring fluidity beyond averages. These are conceptual references, including recent preprints. No paper's benchmark or production runtime was replicated. The distinctive experiment here is the paired comparison of protection scopes, causal one-step edits and failure tests under model error.

[Vidur](https://arxiv.org/abs/2405.05465) shows why profiling hardware matters for inference simulation. [Frontier](https://arxiv.org/abs/2605.21312) motivates testing whether rankings survive richer serving assumptions. [PagedAttention](https://arxiv.org/abs/2309.06180) and [DistServe](https://www.usenix.org/conference/osdi24/presentation/zhong-yinmin) provide specific later targets for memory and disaggregation. The [Azure trace schema](https://github.com/Azure/AzurePublicDataset/blob/master/AzureLLMInferenceDataset2024.md) includes arrival times and context and generated token counts. It could inform workload shape. It lacks the device timings needed for a service model. No external trace entered the results.

## Study 02 · Competing deadlines

[Protocol](protocol.md) · [Pre-evaluation addendum](addendum.md) · [Search history](../../results/stream/search.json) · [Freeze](../../results/stream/freeze.json) · [Results](../../results/stream/study.json) · [Additional comparisons](../../results/stream/diagnostics.json)

**Design.** A pass requires first output within 24 ms of arrival and every later gap at most 1.8 ms. Equality passes. Every request counts, including late starts. A stalled request has one or more excessive gaps. Late starts and stalls can overlap. One hypothetical GPU starts empty. Eight slots, 160 pages of 16 tokens, FIFO head admission, 128 declared maximum outputs, a 256-input ceiling and full reservation are identical across controllers. All schedules drain. No cancellation or drop.

At each boundary ready sequences emit one output each at step end. Pending prompts share the remaining work according to a policy. The original convention emits the first token on the step after prompt completion. A separate sensitivity samples it at prefill completion. In microseconds,

```text
step = 10 scheduling + 650 launch + 9 × prompt inputs
     + 55 × ready decodes + 2 × occupied pages after the step
```

The scheduler sees an immutable copy of admitted work, visible queue depth, reservations, public settings and past time. It cannot access future arrivals, generator state, workload type, realized lengths or actual injected price. The environment checks end of sequence on emission. The guard binary-searches the largest feasible integer budget using the nominal cost. The split is monotone. A larger budget cannot reduce an earlier share or the budget left after that share. No output can be protected if decoding alone already exceeds its deadline.

**Search.** Screen 32 policies on 96 discovery traces. Cross equal sharing, FIFO, shortest remaining prompt and age-protected shortest with two caps, two protection scopes and two reserves. Carry eight to 160 selection traces. Compare 40 fixed alternatives there, including ten original-share choices. All share the same admission discipline. Tie-break by summed first-token time, duration, then enumeration order. The selected setting protects only replies still capable of passing both tests, uses shortest remaining prompt, cap 256 and zero reserve. The best fixed controls both chose 48. The latter is the best of a grid, with no claim of a global optimum.

The winner beat strict shortest by 2,929 to 2,918 passes on validation but stalled 1,092 requests versus zero. I recorded the strict and buffered comparisons **after validation and before opening either test block**, preserving the primary contrast. The unsuccessful aging finalist scored 2,867. Search is finite and automatic. The hypothesis, policies and interpretation were designed by the coding agent. No autonomous code generator or reinforcement learner is present.

**Sampling and inference.** Full tuple SHA-256 checks found 1,216 distinct traces across discovery, selection, primary and shift, no rejection. All have 32 requests. Prior token and FIFO workloads have different structures or sizes. Test on 640 traces balanced across four families, then separately on 320 from two unseen families. The primary interval uses 4,000 paired trace bootstrap draws stratified by family. Intervals condition on the generators, selected rules, weights, costs and objectives. They do not account for model error, repeated selection, or multiple exploratory comparisons. Freeze files record a local sequence of work without external preregistration.

### Primary test · 20,480 requests per policy

| Policy | Pass | Both | Late starts | Stalled | First p95 ms | Gap p95 ms | End p95 ms | Outputs/s | Passes/s |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Closed 128 | 1,580 | 7.71% | 18,288 | 11,102 | 279.57 | 1.710 | 335.43 | 2,269 | 3.8 |
| Continuous 128 | 3,246 | 15.85% | 8,245 | 14,940 | 100.34 | 2.222 | 201.85 | 3,081 | 10.7 |
| Tuned 48, shared | 9,425 | 46.02% | 11,055 | 0 | 131.19 | 1.578 | 224.48 | 2,910 | 29.4 |
| Shortest 48 | 10,518 | 51.36% | 9,962 | 0 | 123.56 | 1.588 | 217.79 | 2,952 | 33.3 |
| Guard, shared | 11,726 | 57.26% | 8,754 | 0 | 106.73 | 1.797 | 205.14 | 3,046 | 38.3 |
| Guard, FIFO | 11,846 | 57.84% | 8,634 | 0 | 104.41 | 1.797 | 203.86 | 3,055 | 38.8 |
| Eligible, shared | 11,749 | 57.37% | 8,731 | 4,073 | 101.14 | 1.971 | 201.80 | 3,082 | 38.8 |
| Eligible, shortest | 11,966 | 58.43% | 8,514 | 4,057 | 99.38 | 1.988 | 200.45 | 3,091 | 39.7 |
| Guard, shortest | 11,955 | 58.37% | 8,525 | 0 | 104.35 | 1.797 | 203.47 | 3,058 | 39.2 |
| Guard, shortest + 125 µs | 11,678 | 57.02% | 8,802 | 0 | 108.26 | 1.674 | 205.67 | 3,037 | 38.0 |

Throughputs divide totals by summed trace durations. Tail values average per-trace nearest-rank p95s. A gap percentile pools individual gaps within a trace. A pass tests the worst gap per request. The older multi-worker study used means of trace rates. Avoid comparing those magnitudes directly.

**Primary result.** Eligible shortest minus Tuned 48 was **+12.407 percentage points** (95% +11.738 to +13.086). It won 571 traces, tied 67 and lost two. Against Shortest 48 it gained +7.07 points (+6.65 to +7.50). Changing only prefill ordering from eligible sharing to eligible shortest added +1.06 (+0.86 to +1.26). Much of the benefit survives both fairer ordering and protecting every stream.

**Why I prefer the runner-up.** The selected policy had 19,277 excessive gaps on 4,057 requests. All of them were already late to first token, so those gaps carried no additional score penalty. Protecting everyone lost 0.054 points (strict minus selected interval −0.093 to −0.015) and about 1% of throughput. The magnitude matters more than whether the interval excludes zero. Short prompts passed 10,269/15,629 times under the winner, versus 1,697/4,851 for prompts of at least 384 tokens. Strict FIFO served more long prompts successfully (1,828) than strict shortest (1,692). A fairness objective could change the recommendation.

| Traffic, 5,120 requests each | Tuned 48 passes | Shortest 48 passes | Eligible shortest passes | Eligible shortest stalled |
|---|---:|---:|---:|---:|
| Chat | 4,101 | 4,269 | 4,510 | 142 |
| Fan-out | 2,013 | 2,489 | 2,969 | 785 |
| Phases | 2,598 | 2,864 | 3,172 | 713 |
| Documents | 713 | 896 | 1,315 | 2,417 |
| Echoes, shift | 366 | 503 | 669 | 2,848 |
| Correlated overload, shift | 1,078 | 1,192 | 1,307 | 3,052 |

**Generalization.** On the last two families, passes rose from 1,444 to 1,976 of 10,240 (14.10% to 19.30%, +5.195 points, interval +4.785 to +5.615). There were 269 wins, 49 ties and two losses. Guard shortest had 1,973 passes and zero stalls versus 5,900 stalled requests under the winner. Four out of five requests still failed. This workload needs admission or capacity changes.

### What changes the conclusion?

- **Cost of thinking.** On the first 128 primary traces (4,096 requests), charging the adaptive rule an additional 0, 10, 25, 50, 100, 200 or 400 µs on every iteration yielded gains of +12.72, +12.06, +11.16, +9.86, +6.91, +1.03 and −10.30 points. The sign differs at the last two tested settings. This does not locate an exact crossover.
- **Service error.** Change realized prompt cost from 9 to 10 µs/token without notifying the predictor. The adaptive winner falls to 619 passes versus 1,738 for Tuned 48, a −27.32-point difference. Strict shortest gets only 483. The predeclared 125 µs reserve gets 2,179 and zero stalls, with a nominal penalty of 277 passes on the full primary suite relative to strict. These are paired perturbations on a subset, not another independent holdout.
- **Other conventions.** Sampling the first output at prefill completion gives +12.77 points. Varying first target from 12 to 48 ms changes the gain from +14.87 to +7.45. Gap-target gains range from +12.72 to +34.20 over tested settings. These use frozen rules without retuning at each target.
- **Counterexample.** On chat seed 2300404, request 19 has only 16 prompt tokens. Under Tuned 48 it waits 18.749 ms for a slot and needs 3.191 ms more. The adaptive rule shortens the latter to 2.790 ms but increases the wait to 22.021 ms. The first token moves from 21.940 to 24.811 ms and passes fall 20 to 19. A greedy deletion search shrinks this loss to 11 jobs (10 versus 9) and a shifted loss to nine (9 versus 8). Removing any single remaining request erases the respective loss. Global minimality is unknown. The largest win was fan-out seed 2300021, 8 to 24.
- **Counterfactual.** In the hand-built five-request replay, four streams have just emitted when launch 3 begins at 2,140 µs. At 99 prompt tokens the step costs 660 + 220 + 891 + 30 = 1,801 µs. At 98 it costs 1,792. The next step absorbs one more token. All first and last timestamps stay identical and both traces finish at 11.323 ms. A full scan finds exactly 78–98 inclusive pass all five. At 77 the next step breaks the limit. [Cases and sweep](../../results/stream/cases.json) are retrospective explanations, never controller features.

## Study 03a · A negative result from history

[Protocol](../feedback/protocol.md) · [Summary](../../results/stream/feedback.json) · [Windows and actions](../../results/stream/windows.csv)

Can the last completed workload tell us how cautious to be on the next? Take 288 independent episodes of eight drained 24-request windows each, 2,304 unique workloads. Prices 9 or 10 remain fixed within each window. Estimate price exactly from completed elapsed time after subtracting known costs. Start conservatively. Release the reserve when the previous price was 9. Compare against constant 125, no reserve, and the last three windows' maximum. These rules use only their own past measurements. Each block has 96 paired episodes and 18,432 requests per controller.

| Regime | Fixed 125 passes | Last-window passes | Last-window stalled | Last minus fixed, points |
|---|---:|---:|---:|---:|
| 20% switch probability, primary | 11,670 | 10,850 | 1,503 | −4.45 |
| Constant | 11,663 | 11,828 | 0 | +0.90 |
| Single slow window | 11,887 | 10,991 | 1,713 | −4.86 |

The primary paired episode bootstrap (4,000 draws) gives **−5.37 to −3.48 points**. The hypothesis failed. All 1,503 stalled requests occurred immediately after upward changes. Three-window memory recovered some losses (11,033 passes, 1,173 stalled). Even exact observations can be stale. This was the motivation for a different measurement in 03b.

## Study 03b · Use the first launch instead

[Protocol](../feedback/probe-protocol.md) · [Summary](../../results/stream/probe.json) · [Paired outcomes](../../results/stream/probe.csv)

The first launch of an empty GPU is prompt-only. All tested reserves choose the same action. Time that launch, subtract known setup and page costs, and call the residual `r` for `x` inputs. A limited observation channel reports `r = price × x + error`. The reserve choice sees only `r` and `x`. The harness independently constructs the common launch from simultaneous arrivals, replays the whole schedule with the resulting reserve and verifies the first allocation, duration and inputs every time. No extra physical step is charged. This is equivalent to updating immediately after the common launch under the stated model.

**Two useful bounds.** With a protected decode, non-prompt work costs at least 715 µs. A reserve of 108 permits at most floor((1,800 − 715 − 108)/9) = 108 inputs. One extra µs per token is then covered. A decode-only step fits within the deadline at these resource limits. With timer error bounded by ±64 µs and a constant price of 9 or 10, a reading below `10x − 64` rules out the slower price. Only then does the interval rule release all 108 µs. The midpoint rule instead selects the nearest price. Choosing the wrong price has asymmetric consequences.

**Fresh test.** Use 512 primary and 256 additional distinct 28-request traces on the shifted families. Pair each trace at both prices with matched noise. The primary denominator is 28,672 request evaluations from 14,336 distinct primary requests. Resample whole traces with both prices together, stratified by family, 4,000 times. No tuning. With uniform bounded noise, the interval rule had 17,081 passes versus 16,932 for constant 108 and 16,864 for constant 125. Primary gain **+0.520 points** (95% +0.422 to +0.624) with zero stalled requests. Shift gain was +0.216 points (+0.140 to +0.293), also zero stalls.

The interval rule released 409/512 fast runs and 0/512 slow runs on primary. Midpoint incorrectly released 48 slow runs, had 16,437 passes and stalled 996 requests. With exact readings midpoint achieved 17,109, exceeding the conservative rule's 17,069. Under biased error from −160 to −32 µs the assumed bound fails. The interval rule released 398 slow runs and **stalled 8,604 requests**, worse than midpoint's 6,281. A guarantee is only as strong as its error model. This is an intentionally constrained sensor test. Prices do not change mid-run, the rest of the cost model is known exactly and all controllers pay the same simulated scheduling charge. Actual telemetry requires validation.

## Architecture, costs and verification

- `src/stream/engine.mjs` owns time, admissions, reserved and occupied pages and private completion. `policy.mjs` chooses on a frozen public snapshot. `metrics.mjs` owns scoring. `fork.mjs` resimulates from the start, replacing exactly one budget on the identical history. Exported decisions are revalidated in `replay.mjs` by recomputing schedules, emission lists and scores. Offline scans are separate, bounded, cancellable between batches and explicitly labeled as hindsight.
- `research/stream/select.mjs` screens and freezes before `evaluate.mjs`. `diagnose.mjs` runs the stated addendum. `cases.mjs` performs 257 budget alternatives and 184 and 256 deletion tests for the two losses. The main study has 24,192 full schedules under its 25,000 cap, excluding retrospective diagnostics. Follow-ups run exactly 9,216 and 12,288 full schedules. See [selection freeze](../../results/stream/freeze.json), [02 manifest](../../results/stream/manifest.json), [03a manifest](../../results/stream/feedback-manifest.json) and [03b manifest](../../results/stream/probe-manifest.json). Files provide reproducibility and drift detection. They cannot prove external preregistration or absence of all researcher bias.
- The zero-overhead configuration reproduced 48 matched legacy single-GPU schedules. A compatibility test exposed a subtle forward-share error when a large budget was clipped to total remaining work. This was fixed before selection. The [independent Python checker](reference.py) uses the JS workload and policy parameters but computes service and allocations separately, exhaustively scanning budgets. It matched every emission and all 27,382 launch end times and budgets across ten policies on six traces. It checks the nominal convention on a sample. It does not separately implement the generator or every sensitivity.
- **Host profile.** Node 24.22.3 on macOS arm64, 32 discovery traces, two warm-ups and seven measured repetitions. Median CPU-side elapsed time per simulated step in one run was 0.528 µs fixed, 1.028 eligible and 1.847 strict. Calling the policy alone 12 times over 4,875 mixed snapshots per repetition gave medians 0.014, 0.557 and 1.613 µs respectively. JIT optimization, ordering, machine load and repeated inputs affect these microbenchmarks. Mixed-only and all-step measurements have different denominators. They neither measure accelerator work nor justify the synthetic 10 µs charge. Profile before considering a native rewrite.
- The final local run passed 32 automated tests, the independent reference, offline Chrome interaction tests and isolated static packaging checks. Full reproduction compared 27 generated files byte for byte. One intermediate rerun timed out during the previous rollout trainer. An isolated retry succeeded with the same sources and timeout. Individual browser tests include narrow layouts, local file loading, controls, altered-export rejection and previous lab navigation.

## Reproduce and extend

Run from the repository root on Node 24 with Python 3.11. No package installation is needed for numerical reproduction.

```sh
sh lab.sh test
sh lab.sh streams
sh lab.sh verify
sh lab.sh profile
```

The fast reproduction creates all 14 stream files from source under `build/stream-*`. The full run also retrains the original learned components, runs the audit and checks generated HTML in `build/verify-*`. Run `sh lab.sh ui` with Chrome and Playwright Core available. Open the top-level `index.html` and choose **Decisions**. See the [launch guide](../../README.md).

The next experiment should hold queues open during service changes, debit measured controller work in a sensitivity analysis, stratify by prompt length and protect already-late users explicitly. All evaluation traces here are retired for confirmatory claims. See [phase 03c](../../ROADMAP.md).
