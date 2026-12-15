# Batch Window

An interactive lab for studying how inference scheduling choices affect deadlines, latency, worker time and token throughput. Every performance number comes from a simulation. The lab runs offline without model downloads, telemetry, cloud services or a GPU.

[![Check Website](https://github.com/tylerzenz/batch-window/actions/workflows/check.yml/badge.svg)](https://github.com/tylerzenz/batch-window/actions/workflows/check.yml)

![Latency curves from the simulated burst example](publication/batch-window-preview.png)

## Launch

Download and extract the source or clone this repository. Open the top-level **index.html** in a modern browser. Double-clicking the file is enough. The app contains the JavaScript, CSS, font, trained trees and benchmark summaries. Keep the `original` folder next to it to use the archive link.

For a macOS checkout on the Desktop, the equivalent Terminal command is

```sh
open "$HOME/Desktop/batch-window/index.html"
```

### First things to try

1. Press **Play** on the default burst trace. Watch the different batches on the two workers. Hybrid cuts the late count from 24 to 12 with exactly 272 ms of busy time for each policy. Both finish at 511 ms. This example was selected for its unusually large gain.
2. Choose **Load example → The steady loss**. Turn on **Only costly decisions** in the decision log, then select **122 ms**. Four more misses become unavoidable at that instant. The late responses appear later.
3. Open **Findings → Six requests. Two futures.** Change the first decision. No online scheduler can save all seven requests in both futures. Below it, the heatmap shows where Hybrid loses to the previous winner.
4. In **Benchmarks**, choose a suite or run a new benchmark. Select a policy row, inspect the per-family counts and replay a win or a loss. The sandbox uses 128 traces and supports a custom fixed rule. New runs live in memory until the page is closed. Export CSV to keep a comparison.
5. In **Token lab**, switch to **KV pages**, vary the arrival gap and reduce the page budget. Compare closed and continuous admission as slots free up. This lab has its own workload and service equations.

In Replay, Space plays or pauses when focus is outside a control. Click the timeline to seek or click a latency point to jump to the corresponding completion for B. The full trace is shown before playback. During playback, the faint part is the rest of the recorded trace. The summary always covers the whole run. Select **Custom arrivals** to paste a sorted list of integer times or **Custom rule** under scheduler B to change its cap and wait. Exported JSON includes the arrivals, parameters, batches, decisions and retrospective opportunity costs.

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
| `sh lab.sh verify` | Rebuild the study from source in a new `build/verify-*` folder, retrain both models, rerun the tests and compare all generated data, trees and HTML byte for byte. Allow several minutes. |
| `sh lab.sh build` | Repack the current source and existing results into `index.html`. |
| `sh lab.sh audit` | Recreate `results/audit.json` independently with Python. |
| `sh lab.sh benchmark` | Refresh evaluation, failure analysis, sensitivity sweep, token sweep and HTML using the existing models. Regenerates the corresponding files in place. |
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
| `research/` | Python audit, parameter selection, training, evaluation, analysis and reproduction scripts |
| `results/` | Machine-readable outputs, per-trace CSV and benchmark source hashes |
| `ui/`, `build.mjs` | Dashboard components and a small bundler for offline launch |
| `tests/` | Automated invariants, numerical checks and browser smoke tests |

The supplied file is preserved byte for byte. The embedded Space Grotesk font and its SIL Open Font License come from that file. The builder copies the license into the new HTML.

## Website and release process

The interactive introduction leads into five views of the lab. For a local preview, run `sh publication/ci.sh` and open `dist/index.html`. The preview embeds a test address for link metadata. It makes no requests to that address. Optionally run `sh publication/check.sh --release` with Chrome and Playwright Core installed. Regenerating the share image with `node publication/card.mjs` also requires Sharp.

[Check Website](https://github.com/tylerzenz/batch-window/actions/workflows/check.yml) runs on pushes and pull requests. It checks model results and release files, rebuilds the offline lab, exercises the website in Chrome and runs a Wrangler dry run. These checks receive no Cloudflare credentials.

### One-time setup for the maintainer

1. Confirm the account has a [workers.dev subdomain](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/). Use a dedicated [Cloudflare Workers API token](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) scoped to that account.
2. In [GitHub environment settings](https://github.com/tylerzenz/batch-window/settings/environments), select **production** and add the environment secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Keep the environment limited to the `main` branch. Keep credential values out of commits, issues and chat.
3. Open [Deploy Website](https://github.com/tylerzenz/batch-window/actions/workflows/deploy.yml) and run it on `main` with **Publish** unchecked. The workflow reads the destination, checks for a name collision, builds the site, runs the browser tests and reproduces the numerical study. This checks read access. Only an actual deployment can confirm write access.

### Releasing a version

Run **Deploy Website** on `main` and explicitly check **Publish** when ready to go live. The workflow refuses an outdated commit, sends the tested assets to Cloudflare Workers Static Assets, and compares live responses against the tested files. A failed live check happens after publication and requires investigation. To roll back, restore a known good revision on `main` and run the same release process.

The site contains the introduction, lab, preserved experiment, sharing image, error page and a site-wide `noindex` header. Visitors can inspect the simulation code, trained trees and embedded results. Search exclusion does not prevent public access. The source repository and its history have separate visibility from the website.

The earlier Pages preview script remains available for local comparison. The GitHub workflow needs no manual ZIP or folder uploads.
