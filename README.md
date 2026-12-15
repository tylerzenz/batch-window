# Batch Window

An offline lab for studying how inference scheduling choices affect deadlines, latency and token throughput. The Calibration tab replays measurements of a small CPU transformer block. All queues, workloads in that tab and GPU timings are simulated. No model download, telemetry, cloud service or GPU is required.

**[Open Batch Window](https://batch-window.25tzenz.workers.dev/) · [Try the KV cache replay](https://batch-window.25tzenz.workers.dev/lab#memory)**

**Session 05 · December 15, 2026.** The eighth view, Memory, lets you follow the life of a KV cache page, change a single eviction and trace who gains or loses service. Studies 01–03, 04a–04d and 05a–05b are complete for their stated targets. The 04e pilot adds 72 CPU-driven schedules to the earlier 704. Independent-day validation remains open.

[Roadmap](ROADMAP.md) · [Memory study](research/memory/REPORT.md) · [CPU transfer](research/transfer/REPORT.md) · [CPU timing and uncertainty](research/calibration/REPORT.md) · [Service drift and Azure](research/drift/REPORT.md) · [Streaming studies](research/stream/REPORT.md) · [Session 01](research/REPORT.md)

[![Check Website](https://github.com/tylerzenz/batch-window/actions/workflows/check.yml/badge.svg)](https://github.com/tylerzenz/batch-window/actions/workflows/check.yml)

![Latency curves from the simulated burst example](publication/batch-window-preview.png)

## Launch

Download and extract the source or clone this repository. Open the top-level **index.html** in a modern browser. Double-clicking the file is enough. The app contains the JavaScript, CSS, font, trained trees and benchmark summaries. Keep the `original` folder next to it to use the archive link.

For a macOS checkout on the Desktop, the equivalent Terminal command is

```sh
open "$HOME/Desktop/batch-window/index.html"
```

### First demo · One page too many

Choose **Memory**. Both schedules run the same twelve requests. At 40 pages all twelve pass. The 41-page run starts request #12 earlier but then evicts it. Click **Previous launch** once to see its six shared pages. Click **Eviction → Rebuild → Late gap**. The scheduler reuses 96 tokens and rebuilds 40. The red interruption in **Follow one reply** lasts 11.11 ms against a 2 ms limit. The larger run finished faster overall.

In the example menu, choose **Choose the eviction**. At launch 114 click **#17** in **Evict in B**. Passes change from 20 to 22 of 32. Undo the intervention to see the original result. Each replay applies one legal change to an existing decision, with no future information passed to any online rule.

Below **How much cache is enough?**, compare the 64-page column at 100% and 0% eligible keys. Switch **Traffic mix** to **Long or changing**. Under **Who gained and who lost?**, click **Replay a loss** to open a real comparison from the simulated half-cache experiment. The table always uses frozen evidence. Changing live controls only affects the two replays.

### When a timing error changes the winner

Open **Calibration**. The featured case starts at launch 10. A predicted 94 µs step took 97 µs in the CPU replay including dispatch. The 95 µs limit was missed by five replies at once. Move **Rescore gap limit** from 95 to 97 and observe how the same launch now meets the limit. Click **Featured miss**, then compare **Point guard** with **Upper guard**. The demonstration was deliberately selected for an extreme reversal.

Scroll down to **What if timing varies?** and select the seventh workload. An identical workload generated 20 stalls and 11 stalls in two CPU replays. In **How wide should the forecast be?**, compare **Original**, **Fixed** and **Separate padding** on 64 more workloads. Adjust the two sliders to explore the cost of an excessively broad range. All four presets were frozen before evaluation.

### Watch a slowdown

Choose **Drift**. The opening shock train is a deliberately selected extreme case. Rate bound passes 28 of 64 requests. Limited risk passes 59. Inspect the red launch, then click **At first warning** to see when A could first measure the prediction error. Try **Jump to first late gap in B**. Move **Max late gaps per run** to zero. B now passes 60 with no late gaps. Change to **Beyond the cost limit** to see why that protection can fail. Select a point or row in the frozen comparison below to run it against the current workload.

### Real arrivals

In **Token lab**, change **Synthetic traffic** to **Azure · Code**. Leave the two GPUs at the sample defaults. The first 128 requests show lower p95 time to first token alongside lower throughput. Scroll to the twelve columns and click **Replay all 1,536 requests**. The joined run has identical throughput and very different tail latency. Each column restores the two-GPU settings and its own window. For a private example, use **Import CSV**. See [source credit and import limits](data/README.md).

### Change one scheduling decision

Choose **Decisions → One token, four stalls**. The chart pairs the same requests under two schedules. In step 3, purple uses 99 prompt tokens and green uses 98. Click **Match A**, then **−1**. The gap drops from 1.801 to 1.792 ms. Four streams now pass. Every first and final token is unchanged. **What took the time?** breaks down both launches. Press Play to follow the clock.

Click **Scan every budget → Try 78 tokens**, then **−1**. Now the *next* step breaks the gap target. The scan uses hindsight. It never supplies an online policy. Select a different launch in the strip or use the arrows. **Whole policy** compares complete runs. **Workload & targets** changes traffic, cost, capacity and service targets, including a sorted request editor. Use **Export** and **Open replay** to recompute and validate a saved pair offline. A fresh scan is required to explore other budgets.

Try **The score’s blind spot** and **A late admission**. Below the inspector, select a research row to compare that rule with Tuned 48 on the current workload. Further down, vary timer error under **How much can you trust one reading?**. The controls change the demonstration. The evidence tables remain frozen.

### Earlier experiments

1. Press **Play** on the default burst trace. Watch the different batches on the two workers. Hybrid cuts the late count from 24 to 12 with exactly 272 ms of busy time for each policy. Both finish at 511 ms. This example was selected for its unusually large gain.
2. Choose **Load example → The steady loss**. Turn on **Only costly decisions** in the decision log, then select **122 ms**. Four more misses become unavoidable at that instant. The late responses appear later.
3. Open **Findings → Six requests. Two futures.** Change the first decision. No online scheduler can save all seven requests in both futures. Below it, the heatmap shows where Hybrid loses to the previous winner.
4. In **Benchmarks**, choose a suite or run a new benchmark. Select a policy row, inspect the per-family counts and replay a win or a loss. The sandbox uses 128 traces and supports a custom fixed rule. New runs live in memory until the page is closed. Export CSV to keep a comparison.
5. In **Token lab**, switch to **KV pages**, vary the arrival gap and reduce the page budget. Compare closed and continuous admission as slots free up. This lab has its own workload and service equations.

In Replay, Space plays or pauses when focus is outside a control. Click the timeline to seek or click a latency point to jump to the corresponding completion for B. The full trace is shown before playback. During playback, the faint part is the rest of the recorded trace. The summary always covers the whole run. Select **Custom arrivals** to paste a sorted list of integer times or **Custom rule** under scheduler B to change its cap and wait. Exported JSON includes the arrivals, parameters, batches, decisions and retrospective opportunity costs.

## Studies 05a and 05b

At equal capacity of 64 simulated pages, rolling feedback with prefix reuse passed 5,176 of 6,144 requests versus 3,030 for private reservation. A separately registered test asked how far capacity could shrink while keeping service within set limits. The 64-page controller passed 5,297 versus 5,234 for private reservation at 128 pages, with 56 versus zero stalled replies. Of the same users, 172 gained a pass and 109 lost one. The half-capacity test failed on longer or changing workloads. Both memory and service costs are synthetic.

[05a selection and endpoints](research/memory/protocol.md) · [05b registration](research/memory/capacity.md) · [Analysis and limitations](research/memory/REPORT.md) · [Individual outcomes](results/memory/impact.csv)

## Study 04e pilot

We reused the frozen CPU timing model across two feed-forward widths. Doubling the hidden dimension raised mean absolute percentage error on 64 new shapes from 3.14% to 28.52%. A correction from a separate calibration set reduced the wider model’s error to 6.16%, outside the 5% goal. These measured single-block results appear at the end of **Calibration**. [Methods and negative results](research/transfer/REPORT.md).

## Studies 04b through 04d

The best timing model reduced mean absolute percentage error from 16.02% to 2.64% on 152 unseen shapes, yet predicted no stalls when evaluating the scheduler that relied on it. The CPU replay stalled 596 of 1,536 requests. Adding variation improved that scheduler’s forecast and worsened three others. A new test of separately adjusted prediction limits covered 60 of 64 outcomes. The ranges remained wide. These are measurements of a single random-weight CPU block inside synthetic scheduling experiments.

[Study report](research/calibration/REPORT.md) · [Measurement record](data/calibration/README.md) · [04b timing](research/calibration/protocol.md) · [04c uncertainty](research/uncertainty/protocol.md) · [04d intervals](research/uncertainty/interval.md)

## Studies 03c, 03d and 04a

Rate tracking gained 0.212 percentage points on gradual changes but fell short of a predeclared 0.25-point target. Abrupt changes reversed the ranking. On fresh jump episodes a one-gap cap cut stalled requests from 3,667 to 208 and recovered 17.60 points against tracking. **Full reserve still won**, with zero stalled requests. The cap depends on a valid service bound. A deliberately excessive delay broke it in 126 of 128 runs.

The separate real-workload study uses a short public prefix, with no device timings. The first 1,536 requests give a different throughput conclusion when replayed continuously versus restarting every 128 requests.

[03c protocol](research/drift/protocol.md) · [03d protocol](research/contain/protocol.md) · [Results and assumptions](research/drift/REPORT.md) · [Azure sample](data/README.md)

## Studies 02, 03a and 03b

One simulated GPU, 24 ms to first token and at most 1.8 ms between successive tokens. On 640 fresh paired traces the selected policy passed 11,966 of 20,480 requests against 9,425 for tuned continuous sharing. That is **+12.41 percentage points** (paired 95% interval +11.74 to +13.09). Protecting every reply instead cost just 11 passes and avoided 4,057 stalled streams. The strict rule is the better default for this model. A small timing error can reverse the ranking.

In separate experiments, using the previous workload’s timing lost 4.45 points against a constant reserve during switches. Measuring the first launch in the current workload added 0.52 points against a tighter reserve under bounded noise. A biased timer broke the protection. The experiments have different controls and datasets. These effects cannot be added together.

[Study 02 protocol](research/stream/protocol.md) · [Pre-evaluation addendum](research/stream/addendum.md) · [03a protocol](research/feedback/protocol.md) · [03b protocol](research/feedback/probe-protocol.md) · [Full results and caveats](research/stream/REPORT.md)

## Session 01

The old winner, Fixed 5, dispatched up to five requests without deliberately waiting. On the primary fresh test, **Hybrid reduced misses by 14.91%** (paired 95% bootstrap interval 14.00–15.78%). The primary set contained 2,048 independent seeds and 98,304 requests, with no arrival arrays in common with development or archive data.

| Fresh suite | Fixed 5 late | Hybrid late | Relative reduction | P95, ms | Exact offline minimum |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original traffic mix | 14,600 | 12,423 | 14.91% | 41 → 43 | 10,258 |
| Four additional families | 26,311 | 19,642 | 25.35% | 50 → 51 | 16,884 |
| Four families held out completely | 49,988 | 42,798 | 14.38% | 85 → 76 | 39,098 |
| Long traces | 23,243 | 18,697 | 19.56% | 50 → 51 | 15,666 |

Each row has 98,304 requests. The second row contains five previously seen arrival arrays generated from distinct seeds. Excluding overlaps and duplicates leaves 2,041 traces and a 25.37% reduction. Other rows had no such overlap. Only the first row is the primary comparison.

Most of the gain came from planning over the current queue. On the primary set the planner saved 2,034 misses. The learned component added 143. Hybrid increased mean latency from 21.47 to 21.98 ms and missed 74 more deadlines on steady traffic. A tighter 20 ms target reversed its advantage at all five setup costs in a separate sweep. The objectives matter.

[Read the research report](research/REPORT.md) · [Experiment protocol](research/protocol.md) · [Roadmap](ROADMAP.md) · [Preserved original](original/Batch_Window_Experiment.html)

## Reproduce locally

No package installation is required for the analysis. The reference environment used Node.js 24.22.3 and Python 3.11.1. The shell launcher also recognizes the local Codex Node runtime on this Mac. Run from the project directory.

| Command | What it does |
| --- | --- |
| `sh lab.sh test` | Run the numerical, causality, oracle, token and regression tests. |
| `sh lab.sh verify` | In an isolated `build/verify-*` directory, retrain the previous models, rerun all studies from stored inputs and independent checks, rebuild and test the app, then compare generated data, trees and HTML byte for byte. Allow several minutes. |
| `sh lab.sh streams` | Reproduce studies 02, 03a and 03b in isolation with the Python cross-check. Compare all 14 stream artifacts byte for byte. |
| `sh lab.sh drift` | Reproduce studies 03c, 03d and 04a from local inputs, independently check the step traces in Python, and compare 13 files in isolation. |
| `sh lab.sh calibration` | Refit and independently verify studies 04b–04d from recorded CPU timings in isolation. Compare seven artifacts byte for byte. |
| `sh lab.sh memory` | Recreate 05a, 05b, individual outcomes and 04e pilot results from stored data. Independently verify and compare 11 files under an isolated build directory. |
| `sh lab.sh transfer` | Optional new width comparison on the same seeds under `build/transfer-*`. Requires a C11 compiler and a POSIX clock. |
| `sh lab.sh collect` | Optional new 04b CPU measurement under `build/profile-*`. Requires a C11 compiler with a POSIX clock. No existing measurements or site files are replaced. |
| `sh lab.sh profile` | Measure local JavaScript time per simulated step and per mixed scheduling call. Wall-clock timings vary. |
| `sh lab.sh build` | Repack the current source and existing results into `index.html`. |
| `sh lab.sh audit` | Recreate `results/audit.json` independently with Python. |
| `sh lab.sh benchmark` | Refresh Session 01 evaluation, failure analysis, sensitivity sweep, token sweep and HTML using the existing models. Regenerates those files in place. |
| `sh lab.sh ui` | Optional offline browser smoke test. Requires Playwright and Chrome. Uses a temporary profile and writes screenshots under `build/`. |

Treat the existing suites as public after this session. Allocate unused seeds before evaluating new claims. The verifier checks deterministic reproduction. Replaying these seeds again does not make a new holdout.

## Project map

| Location | Responsibility |
| --- | --- |
| `src/engine.mjs` | Integer-time FIFO events, service costs, observation boundary, accounting |
| `src/workloads.mjs` | Seeded generators and trace construction |
| `src/policies.mjs`, `src/catalog.mjs` | Online algorithms, descriptions and frozen suite definitions |
| `src/trees.mjs`, `src/rollout.mjs` | Learned parameters generated by the trainers |
| `src/oracle.mjs`, `src/explain.mjs` | Independent retrospective solvers for exact lower bounds and per-action loss |
| `src/metrics.mjs` | Aggregation, nearest-rank quantiles and paired bootstrap |
| `src/tokens.mjs` | Separate token-iteration, GPU and memory simulation |
| `src/stream/` | Study 02 engine, causal policy snapshot, metrics, traffic, interventions, replay validation and the two feedback rules |
| `research/stream/`, `research/feedback/` | Protocols, selection, holdouts, counterexamples, reference implementation, profiling and follow-ups |
| `results/stream/` | Selection ranks, freeze, held-out trace and window CSVs, uncertainty, examples and source hashes |
| `ui/stream*.mjs` | Decision lab, paired timelines, policy comparison, evidence and first-launch measurement explorer |
| `src/drift/`, `ui/drift*.mjs` | Shared external service clock, causal forecasts, physical limits, gap allowances and paired launch replay |
| `research/drift/`, `research/contain/` | Protocols, selection, matched evaluation, reduction, Python reference and follow-up |
| `src/trace.mjs`, `src/windows.mjs`, `data/` | CSV validation, exact timestamp reconstruction, licensed Azure metadata and source notes |
| `results/drift/`, `results/contain/`, `results/trace/` | Frozen records for the service experiments and real-workload replays |
| `src/calibration/`, `ui/calibration*.mjs`, `ui/intervals.mjs` | Versioned launch shapes, service models, event replay, stochastic forecasts and interactive validation |
| `research/calibration/`, `research/uncertainty/` | Native block, independent Python scheduler, selection, holdouts, prediction ranges and reports |
| `data/calibration/`, `data/uncertainty/`, `data/interval/` | Recorded CPU durations and frozen forecast inputs |
| `src/memory/`, `ui/memory.mjs`, `ui/pressure.mjs` | Page ownership, policy logic, replay, intervention and archived capacity comparisons |
| `research/memory/`, `results/memory/` | Study designs, reference simulator, two locks, CSV rows and failure cases |
| `research/transfer/`, `data/transfer/`, `results/transfer/` | Paired native measurement driver, fixed predictions, raw timings and width comparison |
| `research/` | Python audit, parameter selection, training, evaluation, analysis and reproduction scripts |
| `results/` | Machine-readable outputs, per-trace CSV and benchmark source hashes |
| `ui/`, `build.mjs` | Dashboard components and a small bundler for offline launch |
| `tests/` | Automated invariants, numerical checks and browser smoke tests |

The supplied file is preserved byte for byte. The embedded Space Grotesk font and its SIL Open Font License come from that file. The builder copies the license into the new HTML.

## Website and release process

The interactive introduction links to the lab, including the decision replay. For a local preview, run `sh publication/ci.sh` and open `dist/index.html`. The preview embeds a test address for link metadata. It makes no requests to that address. Optionally run `sh publication/check.sh --release` with Chrome and Playwright Core installed. Regenerating the share image with `node publication/card.mjs` also requires Sharp.

[Check Website](https://github.com/tylerzenz/batch-window/actions/workflows/check.yml) runs on pushes and pull requests. It checks model results and release files, rebuilds the offline lab, exercises the website in Chrome and runs a Wrangler dry run. These checks receive no Cloudflare credentials.

### One-time setup for the maintainer

1. Confirm the account has a [workers.dev subdomain](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/). Use a dedicated [Cloudflare Workers API token](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) scoped to that account.
2. In [GitHub environment settings](https://github.com/tylerzenz/batch-window/settings/environments), select **production** and add the environment secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Keep the environment limited to the `main` branch. Keep credential values out of commits, issues and chat.
3. Open [Deploy Website](https://github.com/tylerzenz/batch-window/actions/workflows/deploy.yml) and run it on `main` with **Publish** unchecked. The workflow reads the destination, checks for a name collision, builds the site, runs the browser tests and reproduces the numerical study. This checks read access. Only an actual deployment can confirm write access.

### Releasing a version

Run **Deploy Website** on `main` and explicitly check **Publish** when ready to go live. The workflow refuses an outdated commit, sends the tested assets to Cloudflare Workers Static Assets, and compares live responses against the tested files. A failed live check happens after publication and requires investigation. To roll back, restore a known good revision on `main` and run the same release process.

The site contains the introduction, lab, preserved experiment, sharing image, error page and a site-wide `noindex` header. Visitors can inspect the simulation code, trained trees and embedded results. Search exclusion does not prevent public access. The source repository and its history have separate visibility from the website.

The earlier Pages preview script remains available for local comparison. The GitHub workflow needs no manual ZIP or folder uploads.
