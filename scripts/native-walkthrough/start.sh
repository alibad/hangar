#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/native"
run="$(cat ../../../var/native-tour-root)"
if ! curl -fsS --max-time 2 http://127.0.0.1:3370/catalog.json >/dev/null 2>&1;then
  mkdir -p "$run/log"
  # Detach the broker from the short-lived Finder or terminal launcher.
  node - "$run" <<'NODE'
const fs = require("node:fs"), cp = require("node:child_process");
const root = process.argv[2];
const log = fs.openSync(root + "/log/launcher.log", "a");
const child = cp.spawn(process.execPath, ["server.cjs", root], {
  detached: true, stdio: ["ignore", log, log]
});
fs.closeSync(log);
child.unref();
NODE
fi
if [ "${1:-}" != "--service" ];then
 for n in {1..50};do
  if curl -fsS --max-time 2 http://127.0.0.1:3370/catalog.json >/dev/null 2>&1; then
    exec open -a 'Google Chrome' http://127.0.0.1:3370/
  fi
  sleep .3
 done
 exit 1
fi
