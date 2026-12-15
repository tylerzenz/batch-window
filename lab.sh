#!/bin/sh
# Run from any directory. All generated files remain in the project.
set -eu
cd "$(dirname "$0")"
runtime="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node"
if ! command -v node >/dev/null 2>&1 && [ -x "$runtime/bin/node" ]; then
  PATH="$runtime/bin:$PATH"
  export PATH
fi
case "${1:-test}" in
  test) node --test tests/*.test.mjs ;;
  build) node build.mjs ;;
  audit) python3 -B research/audit.py ;;
  streams) node research/stream/reproduce.mjs ;;
  drift) node research/drift/reproduce.mjs ;;
  calibration) node research/calibration/reproduce.mjs ;;
  memory) node research/memory/reproduce.mjs ;;
  transfer) python3 -B research/transfer/capture.py ;;
  collect) node research/calibration/reproduce.mjs --collect ;;
  profile) node research/stream/profile.mjs ;;
  benchmark)
    node research/benchmark.mjs
    node research/failures.mjs
    node research/robustness.mjs
    node research/token-bench.mjs
    node build.mjs ;;
  verify) node research/verify.mjs ;;
  ui) sh tests/ui.sh ;;
  *) echo "Usage: sh lab.sh [test|build|audit|benchmark|streams|drift|calibration|memory|transfer|collect|profile|verify|ui]" >&2; exit 2 ;;
esac
