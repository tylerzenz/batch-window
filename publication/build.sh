#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
runtime="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node"
if [ -x "$runtime/bin/node" ]; then
  export PATH="$runtime/bin:$PATH"
  export NODE_PATH="$runtime/node_modules"
fi
node publication/build.mjs
python3 -B - <<'PY'
from pathlib import Path
import hashlib,zipfile
root=Path('cloudflare-preview-v1')
names=('index.html','lab.html','batch-window-preview.png','404.html','_headers','original/Batch_Window_Experiment.html')
release=Path('batch-window.zip')
with zipfile.ZipFile(release,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as out:
 for name in names:
  entry=zipfile.ZipInfo(name,(2026,12,14,0,0,0))
  entry.external_attr=0o100644<<16
  out.writestr(entry,(root/name).read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
with zipfile.ZipFile(release) as z:
 assert z.testzip() is None
 assert z.namelist()==list(names)
 for name in names:
  assert z.read(name)==(root/name).read_bytes()
 assert z.read('_headers')==b'/*\n  X-Robots-Tag: noindex\n'
print('Verified',release,release.stat().st_size,'bytes',hashlib.sha256(release.read_bytes()).hexdigest())
PY
