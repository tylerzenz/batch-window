# Evaluation protocol, session 01

Chosen before evaluating the fresh suites. These test sets are reserved for this
release. Subsequent work must use new seeds for confirmatory comparisons.

* Primary comparison is Hybrid against Fixed 5 on the fresh original mix.
  Primary endpoint is number of responses over 32 ms. Secondary outcomes are
  p95/p99, mean, busy time, throughput, and trace-level wins, ties and losses.
  Also compare Hybrid with Queue plan to isolate the learned intervention.
* One FIFO server, integer milliseconds, all requests served, cap eight for
  everyone, batch service 8 + 3n. Fixed rules can choose smaller batches.
  Include immediate full-cap and validation-tuned fixed controls. Separately
  measure the consequences of restricting Queue plan to five.
* Train on seeds 100000–102047, tune on 200000–201023. All development
  generators are equally weighted. Hybrid was selected on validation misses.
  The rollout experiment tried two miss penalties, three rounds, three leaf
  sizes and two fallback modes. The imitation experiment tried 27 settings.
  No weights or hyperparameters change during evaluation.
* Suites from src/catalog.mjs rotate through the specified families. Evaluate
  2,048 new 48-request traces each for original, extended and shift families,
  plus 512 fresh 192-request long traces. The historical set is descriptive.
  Use 2,000 stratified paired bootstrap draws of whole traces (seed 771927)
  and percentile intervals for relative miss reduction. Other comparisons
  and individual examples are exploratory. No adjustment for multiplicity.
* Report the exact offline FIFO optimum separately. It can inspect all
  arrivals and never participates in an online dispatch.
