#!/bin/bash
set -eu
cd "$(dirname "$0")"
run=$1;shift
for id in "$@";do
 echo "$id"
 PLATFORMS=ios python3 pack.py "$run" "$id" >"$run/log/repack-$id" 2>&1
 PLATFORMS=android python3 pack.py "$run" "$id" >>"$run/log/repack-$id" 2>&1
done
