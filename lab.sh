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
  benchmark)
    node research/benchmark.mjs
    node research/failures.mjs
    node research/robustness.mjs
    node research/token-bench.mjs
    node build.mjs ;;
  verify) node research/verify.mjs ;;
  ui) sh tests/ui.sh ;;
  *) echo "Usage: sh lab.sh [test|build|audit|benchmark|verify|ui]" >&2; exit 2 ;;
esac
