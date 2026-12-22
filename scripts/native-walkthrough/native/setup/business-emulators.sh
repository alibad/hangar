#!/bin/bash
set -eu
src="$(cd "$(dirname "$0")" && pwd)"
base="${TMPDIR:-/tmp}/hangar-firebase-$UID"
mkdir -m 700 -p "$base"
cd "$base"
if curl -sf http://127.0.0.1:9497/emulators | grep -q '"auth"'; then exit 0;fi
if ! mkdir launch-lock 2>/dev/null; then
  if [ -f launch-lock/pid ] && ! kill -0 "$(cat launch-lock/pid)" 2>/dev/null; then
    rm -f launch-lock/pid
    rmdir launch-lock
    mkdir launch-lock || exit 0
  else
    exit 0
  fi
fi
echo "$$" > launch-lock/pid
export PATH="/Library/Java/JavaVirtualMachines/temurin-23.jdk/Contents/Home/bin:/opt/homebrew/opt/openjdk@21/bin:$PATH"
cp "$src/firebase.json" "$src/firestore.rules" .
node "$src/material-seed.cjs" &
exec firebase emulators:start --only auth,firestore --project demo-hangar --non-interactive
