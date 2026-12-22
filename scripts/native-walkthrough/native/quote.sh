#!/bin/bash
set -eu
cd ..
if nc -z 127.0.0.1 4477; then exit 0; fi
test -f var/STOP_DRIP || exit 1
exec node node_modules/tsx/dist/cli.mjs src/server.ts
