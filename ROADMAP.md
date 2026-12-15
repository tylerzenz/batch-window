# Batch Window research roadmap

Updated December 15, 2026 · [Current build and commands](README.md) · [Session 01](research/REPORT.md) · [Studies 02–03b](research/stream/REPORT.md) · [Drift and trace results](research/drift/REPORT.md) · [Measured block and uncertainty](research/calibration/REPORT.md) · [Transfer pilot](research/transfer/REPORT.md) · [Cache studies](research/memory/REPORT.md)

**Goal.** Start with a missed token, identify which decision changed it, replay the alternative, search for similar failures, and test a proposed fix on unseen traffic. Ultimately an engineer should be able to bring a workload, a service model and a latency objective, then leave with a reproducible policy comparison and a small example that challenges the preferred policy.

**Position.** Phases 01–03, 04a–04d and 05a–05b are complete for their defined targets. The 04e pilot measured a second block width. Independent-day validation remains open. Start Phase 06 with a question exposed by 05b. Can the scheduler protect replies that have already begun while preserving most of the admission gains? The live website is a separate release decision.

**Ground rules.** Freeze objectives, budgets, stopping rules and sources before evaluation. Store every candidate score, content hashes of complete workloads and per-trace outcomes. Use disjoint development, selection and holdout inputs. Retire exposed tests, including shifted families for any future claim of family novelty. Preserve previous engines and a byte-reproducible build. Pair by workload or independent episode. Charge comparable resources, including controller work. Preserve raw tails, failures, censored outcomes and service by cohort. A negative result with a reproducible explanation can close a phase.

Cost labels are planning estimates. Low means one local sweep or a small extension, medium means repeated bounded studies or a new subsystem, high means expensive search, hardware-dependent evidence or multiple coupled systems. Start with a small local pilot, log elapsed time and memory, and set a hard budget before scaling.

## Near term

### 01 · Queue decisions and exact hindsight — complete

- **Question and build.** Can an online FIFO scheduler beat Fixed 5? Preserve the HTML baseline, build integer events, causal timer actions, queue planning, tree training, replay and exact dynamic programming.
- **Depends on** the supplied experiment and its service law. Compare paired trace outcomes across the original mix, shift and longer traces. Independently regenerate the grid and test the oracle against enumeration.
- **Deliverable and gate.** [Report](research/REPORT.md), frozen models, CSV, offline replay and exact small examples. Original audit agrees, fresh primary reduction is 14.91%, p95 rises. The free controller and simultaneous completions limit interpretation.
- **Compute medium · engineering medium.**

### 02 · Every token and a reversible decision — complete

- **Question and build.** How much prompt work fits before the next token is late? Extend the token model with immutable per-step observations, emissions, deterministic branches and recorded resource use. Test equal sharing, FIFO, shortest remaining prompt, aging, fixed caps and deadline guards.
- **Depends on** the legacy token conventions. Compare against tuned controls at matched capacity. Screen on development, freeze on validation, evaluate held-out traffic and new families. Scan integer budgets offline and reduce losses by deletion.
- **Deliverable and gate.** [Decision lab](index.html#decisions), [study](research/stream/REPORT.md), independent Python scheduler and matching legacy runs. The selected rule improved joint attainment but hid stalled users. A strict guard preserved nearly all of the improvement. No device calibration.
- **Compute low · engineering medium.**

### 03 · Safe feedback under changing service — complete

- **Question.** Can a scheduler adapt quickly without giving away streaming quality on a sudden slowdown? [03a](research/feedback/protocol.md) tested history between drained workloads and lost under switches. [03b](research/feedback/probe-protocol.md) recovered a small gain with one bounded first-step measurement. Both are complete. Timing bias broke the latter.
- **03c result.** [Protocol](research/drift/protocol.md) and [report](research/drift/REPORT.md). Absolute-clock changes, noisy observations, nonlinear prompt costs, background delay and two service classes are implemented. A gradual-rate controller missed the 0.25-point improvement gate and lost 18.34 points when changes became discontinuous. Charging just two additional simulated microseconds nearly consumed the small advantage on the sensitivity sample.
- **03d result.** A [bounded count of late gaps](research/contain/protocol.md) recovered most of the lost quality on fresh workloads. Full reserve remains the reliability reference. A violated physical ceiling breaks the guarantee. The cumulative controller illustrates an alternative fluency objective.
- **Depends on** 02. Deliverables include paired Drift replay, launch-level CSV, controller frontier, two-job counterexample, source hashes and held-out episode rows. Closed with prefix tests, zero-drift parity, integer enumeration and independent Python replay. Preserve the observed losses in future comparisons.
- **Risk.** Two event loops remain to be reconciled. Preserve versioned archives and differential checks. **Compute low · engineering medium.**

### 04 · Workload evidence and calibration — current

- **04a complete.** [Dataset and units](data/README.md). Token lab can ingest short local CSVs and replay a 1,536-row public Azure excerpt. It preserves microsecond timestamps at every window seam. The twelve-window analysis is descriptive. It found two throughput reversals with better tail latency on two simulated workers.
- **04b complete for one CPU block.** [Methods](research/calibration/protocol.md) · [Measurements](data/calibration/README.md). Implemented a versioned service interface with measured and simulated drivers, legacy timing parity for matching allocations, nonlinear fits, domain checks, mixed launch validation and scheduler comparison. The best timing fit gave 2.64% average error and still missed 596 stalled requests when scoring its own guard.
- **04c complete.** [Prior timing errors](research/uncertainty/protocol.md) improved the point guard’s stall forecast by 3.49 requests per episode. Predictions for three comparison rules got worse. An extra 9 µs of headroom recovered many passes under measured times but lost to the upper guard.
- **04d complete.** [Interval experiment](research/uncertainty/interval.md) and [report](research/calibration/REPORT.md). Separate lower and upper corrections covered 60 of 64 fresh outcomes with an 11.81% better score than a constant interval. The paired interval for the gain narrowly excluded zero. Width remains large.
- **04e pilot.** [Same-day transfer](research/transfer/REPORT.md) tested two widths with separate calibration and test shapes. The original timing model met 5% average error only on the initial block. Scaling reduced the width-256 error from 28.52% to 6.16%. A small pilot left timing variability and hardware generalization open.
- **04e next.** Which rankings, timing errors and uncertainty intervals survive a new day? Keep the exact prior profile locked. Register separate matched repeats and unused workload seeds before measuring. First test without refitting, then calibrate on a disjoint block and test a second block configuration. Compare independent draws with a method preserving correlated timing errors. Evaluate held-out CPU time, coverage, interval score and rank reversals against the simple benchmarks. Retain raw outliers and separate kernel, policy and dispatch time. A different device or serving backend needs its own profile. Hardware availability does not block the synthetic studies.
- **Depends on** 02 for trace replay and 03 for residual diagnostics. Hold out contiguous time blocks, workload types and model configurations. Compare the additive law, interpolated tables and simple fitted regressors. Evaluate coverage, tail error, rank reversals and throughput residuals. Never infer public length caps from realized output at scheduling time.
- **Deliverable and gate.** Provenance manifest, replay adapter, calibration card and paired observed versus simulated plots. Test time ordering, unit conversion, censoring and leakage. Label each model by validated domain and withhold extrapolation claims. With no suitable timing source, ship trace replay separately.
- **Risk.** Arrival records cannot establish hardware speed. CPUs and local accelerators are distinct targets. **Compute low to high depending on measurements · engineering medium.**

## Medium term

### 05 · Memory as a scheduling decision — 05a and 05b complete

- **05a.** [Study](research/memory/REPORT.md) and [Memory replay](index.html#memory). Implemented an audited pool, block tables, eviction and recomputation, feedback admission, exact-prefix sharing, editable evictions and a pressure map. Fixed-capacity feedback improved passes by 20.88 points over reservation. Sharing added 14.05 points. Evictions and stalls remain observable. A selected 12-request example loses a pass at 41 pages versus 40.
- **05b.** [Registered comparison](research/memory/capacity.md) and [paired outcomes](results/memory/impact.csv). Shared feedback met three tolerances at half the baseline capacity under the standard mix. It failed all three on a long or changing mix. Long replies accounted for 40 of 56 interruptions on standard traffic. Python checked 674 schedules and 9,216 request pairs. Preserve these as exposed evidence.
- **Depends on** 02 and the step interface in 03. Allocation correctness can proceed alongside 04. Compare reservation, admission watermarks, eviction with recomputation and prefix-aware placement using the same capacity, declared bounds and recovery costs.
- **Experiment and gate.** Sweep pressure, shared-prefix locality and long tails. Report useful completions, stranded capacity, fragmentation, recompute, preemption and starvation. Verify page conservation at every transition, reference lifetimes, no allocation on hidden future tokens, deterministic tie order, forward progress and an explicit impossible-job result. Deliver an allocation replay and pressure crossover plot.
- **Risk.** Free eviction or silent dropping makes unsafe policies look fast. **Compute medium · engineering high.**

### 06 · Exact limits and fair service — recommended next

- **06a first.** Pre-register a fixed-capacity comparison at 64 pages with 80 and 96 as checks. Aim to halve stalled replies versus locked shared feedback on changing traffic, while keeping joint passes within two percentage points and output rate within 2%. Include reserve and fixed-cushion controls. Test protection after first emission, a growing reserve for surviving streams and a cap on forecast rebuild time. Keep control costs visible. Separate length shifts from locality changes, freeze on validation and run fresh paired inputs. Report long and short outcomes only after the runs finish. Record and replay the worst regressions.
- **06b.** Establish a tiny offline bound on admitted or deferred work, comparing eviction and recovery choices before expanding to tenant fairness. Prioritize proof and failure reproduction over search breadth.

- **Question and build.** Which deadline misses were genuinely avoidable? Build an offline finite-state solver on tiny instances with memoization, dominance pruning and an explicit action set. Compare with EDF, aging, minimum service shares and tenant-weighted rules. Generate paired indistinguishable prefixes leading to conflicting optimal actions.
- **Depends on** the 02 observation boundary. Start with a tiny fixed page budget. Extend to 05 only when tractable. Sweep class mixtures and overload on new seeds. Measure regret, wait tails, slowdown relative to isolated service, gap counts and worst-class attainment alongside total passes.
- **Deliverable and gate.** A certificate for a selected action or a bound with a visible gap. Cross-check all tiny schedules by enumeration, enforce a state cap, preserve ties and mark incomplete proofs. A feasible clairvoyant schedule and a proven optimum are different results.
- **Risk.** State explosion and implied fairness from hidden length. **Compute high · engineering medium to high.**

### 07 · Several workers and disaggregated service

- **Question and build.** When does avoiding a queue outweigh moving KV or losing a cached prefix? Replace independent local clocks with a deterministic global event queue. Model heterogeneous workers, shared and private queues, affinity, prefill/decode placement and finite-bandwidth transfer queues.
- **Depends on** 03 and 05. The old multi-GPU lab remains a reference. Use 04 for hardware claims. Compare a central queue, least outstanding work, two choices, affinity and split service at equal total accelerator capacity. Vary link speed and skew independently.
- **Deliverable and gate.** A routing and transfer timeline, worker imbalance, byte counts, queue delays and crossover maps. Verify one-worker equivalence, event tie ordering, no duplicated requests, transfer conservation and limiting cases for bandwidth. Separate matching hardware counts from matching cost.
- **Risk.** Unpriced communication or false overlap. **Compute high · engineering high.**

## Long term

### 08 · Throughput of the laboratory — trigger on profiles

- **Question and build.** Which extra experiments can the same machine afford? Profile by generator, policy, simulation, statistics, memory and rendering. Separate a compact summary path from demand-driven event logs. Compare typed arrays, a heap for many workers and bounded worker pools with deterministic seed partitioning. Use Python for independent checks and offline numerical fitting.
- **Depends on** representative workloads from 03–07. Move a hotspot to Rust or C++ and optionally WebAssembly only if measured JavaScript costs limit a named experiment after cheaper fixes. A native rewrite now would delay stronger evidence.
- **Deliverable and gate.** Reproducible throughput, peak resident memory, build size and interaction-latency report. Require bit-identical traces and deterministic reductions across worker counts. Adopt a new backend only for a material end-to-end improvement on held-out workloads with a maintained offline fallback.
- **Risk.** JIT noise, copies between workers, portability and parallel memory spikes. **Compute medium · engineering variable.**

### 09 · Autonomous policy discovery and falsification

- **Question and build.** Can a constrained search produce a policy that beats simple robust rules across objectives and explains its worst failure? Extend the 02 finite grid into a typed expression library over visible observations, a run ledger and a counterexample archive. Compare random search, evolution, Bayesian search for numeric knobs, imitation on exact small instances and interpretable cost-sensitive trees. Try reinforcement learning only if delayed credit remains a measured obstacle.
- **Depends on** 03, 04 and 06 for credible claims. Reuse 05–07 for domain-specific actions and 08 if measured cost requires it. Never execute arbitrary candidate source in the dashboard.
- **Experiment and gate.** Equalize simulation and controller budgets. Separate training, validation, adversarial development, untouched evaluation and a second replication. Freeze the selection objective and a safety veto before testing. Run several search seeds. Compare against the best simple rule, report the full Pareto set and failures by workload, and log all rejected candidates. Deliver a one-command search, an executable policy card with lineage and a replayable counterexample for each finalist. Require independent reproduction and leak tests even for a null result.
- **Risk.** Repeated exposure to the test set, reward gaming, spurious novelty and runtime overhead. **Compute high · engineering high.**

## Speculative opportunities and stopping decisions

Closed-loop agent traffic, speculative decoding, power budgets and real shadow comparisons with a serving stack are promising once the corresponding workload and calibration evidence exists. A three-dimensional cluster animation, a generic chatbot over metrics, a leaderboard with one blended score or a large RL training run would contribute little today. The valuable interface shows the exact action, affected users and costs that change a conclusion.

For each session, update this status and [README](README.md), append a study-specific protocol and report when appropriate, list the evidence location, and preserve the last verified build. Record the next falsifiable question and any unresolved owner decisions. Never silently replace a released suite or treat a previous evaluation as a fresh test.
