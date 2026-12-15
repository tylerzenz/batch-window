#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
runtime="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node"
if ! command -v node >/dev/null 2>&1 && [ -x "$runtime/bin/node" ]; then
  PATH="$runtime/bin:$PATH"
  export PATH
fi
export SITE_ORIGIN="${SITE_ORIGIN:-https://batch-window.test.workers.dev}"
sh lab.sh test
node --test publication/target.test.mjs
node build.mjs
node publication/build.mjs --release
node publication/verify.mjs
