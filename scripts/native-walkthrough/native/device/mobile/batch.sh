#!/bin/bash
cd "$(dirname "$0")"
run=$1; platform=$2; shift 2
fail=0
for key in "$@";do
 echo "Checking $key"
 python3 smoke.py "$run" "$key" "$platform" 0 en >"$run/log/smoke-$key-$platform" 2>&1 && echo "Passed $key" || { echo "Failed $key"; fail=1; }
done
exit "$fail"
