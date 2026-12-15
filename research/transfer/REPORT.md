# 04e pilot · A wider block changed the winning guard

December 15, 2026 · [Registration and budget correction](protocol.md) · [Prior profile](../calibration/REPORT.md) · [Measurements](../../data/transfer/) · [Results](../../results/transfer/study.json)

**The scope is one session on an Apple M1 Pro.** We timed a single random-weight FP32 C block, with width 64 and a feed-forward hidden dimension of 128 or 256. Each shape uses synthetic inputs. The only change to the C source was the hidden dimension. Random initialization consumes more numbers at the larger size and changes subsequent input values. Both versions passed the scalar Python check on 1,728 output values each with maximum absolute error below 0.000001. No GPU, trained serving model, transport or scheduler code was timed.

## Findings

The previous tile model and both controllers were frozen. The first 32 standalone shapes at each width supplied one optional scale factor. The 64 separate test shapes were evaluated only after forecasts were archived. The primary target was mean absolute percentage error of at most 5%. A new profile is warranted for the wider block.

| Hidden width | Unchanged error | Scale | Rescaled error | Original target | Rescaled target |
|---|---:|---:|---:|---|---|
| 128 | 3.14% | 1.0000 | 3.14% | Met | Met |
| 256 | 28.52% | 1.3522 | 6.16% | Missed | Missed |

The scheduler replay used eight fresh 24-request workloads and four matched repeats at each width. The same synthetic arrivals and outputs were used for all three rules. A joint pass requires a first token within 3,000 µs and every later gap within 95 µs. Predictions use the original service model, optionally rescaled. Observed replay uses actual per-launch medians, causing the queue to evolve differently. All runs add 3 µs simulated dispatch. Each cell below is **passes / stalled replies** out of 192 on the fresh workloads. A request can fail the first-token test without stalling.

| Policy | Original forecast | Width 128 replay | Width 256 scaled forecast | Width 256 replay |
|---|---:|---:|---:|---:|
| Point guard | 148 / 0 | 79 / 103 | 41 / 147 | 26 / 162 |
| Upper guard | 146 / 0 | 139 / 0 | 110 / 0 | 103 / 10 |
| Cap 4 | 133 / 0 | 133 / 1 | 110 / 0 | 110 / 1 |

The unmodified forecast put Point first and overestimated its wider-block passes by 122. The upper guard led on width 128 and Cap 4 on 256. In 24 within-workload policy pairs at width 128, the unmodified prediction strictly reversed five rankings and had 17 pairs tied on at least one side. At 256, it reversed six with 18 ties. Rescaling at 256 reduced strict reversals to zero with eight ties. This is a small descriptive pilot. A tie is not a correct ranking.

The four matched 128-wide repeats also changed. Point passed 30 then 39 out of 96 while stalls moved from 38 to 42. Upper passed 63 then 62 without stalls. Cap 4 passed 60 then 62 with one stall then zero. Even the matching source can give different timings on the same host. We have no independent-day evidence yet.

## Measurement and reproduction

The first attempt exceeded a 100,000-forward budget when checking at schedule boundaries. It ended before saving timings or computing a result. We archived a replacement forecast using half as many fresh workloads, new standalone shapes and a check before every measured scheduled launch. The original stale inputs are retired. The [protocol](protocol.md) retains the original prediction hash and design change.

The completed run measured 62,622 forwards after warmup. That is 96 shapes × two widths × seven samples plus 20,426 scheduler launches × three samples. Width order is shuffled within pairs. All nanosecond samples are retained. Median times are rounded to integer microseconds. Synthetic dispatch is charged separately. Raw metadata includes the compiler, flags, CPU, source and binary fingerprints. Forecasts include source hashes and workload digests.

- `sh lab.sh memory` rebuilds these results in isolation and checks the 72 schedules in both Python and JavaScript. The summary vectors are joint passes, stalled requests, total first latency in µs, duration in µs and late gaps.
- `sh lab.sh transfer` optionally compiles both blocks with a local C11 compiler and records a new run under `build/transfer-*`. It cannot overwrite the archived evidence. This convenience command uses the same workload seeds, so repeating it measures variability only.
- Next, lock an independent-day capture with both matched and unused workload blocks. Test whether the interval methods from 04d preserve coverage. Measure controller and dispatch time separately and check timing correlations across launches before using a device profile in the memory lab.
