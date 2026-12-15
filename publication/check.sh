#!/bin/sh
set -eu
runtime="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node"
if [ -x "$runtime/bin/node" ]; then
  export PATH="$runtime/bin:$PATH"
  export NODE_PATH="$runtime/node_modules"
fi
node publication/check.cjs "$@"
