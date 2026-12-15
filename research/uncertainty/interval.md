# 04d · Can we trust the range?

Local protocol dated December 15, 2026. In 04c the 90% stall-count range for the point guard contained 38/64 primary outcomes. In 23 of the 26 misses the CPU replay had fewer stalls. Reuse 04c primary episodes only as calibration. Freeze the 04b error library and the same point controller. No test observations enter the forecasts.

**Question.** Can the range regain coverage without becoming less informative than a fixed interval? Use the 64 point-guard workloads in 04c to compute three constants. For ordered values use nearest rank. For each 04c episode write [L,U] for its empirical 5th to 95th percentiles from 48 predictions, y for the CPU replay stall count. Form four forecasts for a new episode.

1. Raw [L,U] from its own 48 simulations using 04b errors.
2. Fixed interval, ranks 4 and 61 of the 64 previous y values (empirical central 90%). Same for every workload.
3. Symmetric expansion by rank ceil(.90 × 65) of max(L−y,y−U,0) across the calibration group.
4. Primary candidate. Separate expansions by rank ceil(.95 × 65) of max(0,L−y) and max(0,y−U). Honor the [0,24] range.

This adapts the residual-rank idea of [Romano, Patterson and Candès](https://arxiv.org/abs/1905.03222) to count intervals. The base forecasts come from simulations. Host speed, temporal dependence, stratification and having inspected calibration data preclude a distribution-free claim here. Score each interval by width plus 20 times distance outside it, following the unweighted central [interval score](https://sites.stat.washington.edu/raftery/Research/PDF/Gneiting2007jasa.pdf#page=13). Smaller is better. The primary gate requires at least 58/64 covered, at least 10% lower mean score than fixed, and a positive paired 95% lower bound on the absolute improvement. Use 4,000 paired draws within the four existing strata, seed 16200000. All other contrasts descriptive.

**Run.** Generate 64 new workload seeds 16100000 through 16100063. Require distinct hashes against 04b and 04c. Store all predictions and source hashes before reading responses. Same point rule, worker, CPU kernel, data interface, warmup, median of three, workloads, dispatch and targets as before. The Python controller independently drives the native binary for this challenge. Verify every resulting workload, step signature and outcome in JavaScript. Shuffle in a fixed order. No repeats, no re-selection, up to 3,200 prediction schedules and 64 measurement schedules, 120,000 timed schedule forwards, 120 seconds each phase. Keep the raw readings. No claim beyond the single host session.
