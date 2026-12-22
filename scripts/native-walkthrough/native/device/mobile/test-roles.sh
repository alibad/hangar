#!/bin/bash
# Launch the real, installed tours on Hangar's two dedicated devices.
set -euo pipefail
cd "$(dirname "$0")"
RUN=${1:?Pass the mobile runtime directory and ios or android}
platform=${2:?Pass ios or android}
shift 2
if (( $# == 0 )); then set -- stack early handstand scribe yoga doit leela inversion; fi
if [[ $platform == ios ]]; then
  sim=$(cat "$RUN/ios-device")
  xcrun simctl list devices available | grep -F "Hangar • Mobile Tours ($sim)" >/dev/null
  dir="$RUN/personas/driver"
  mkdir -p "$dir"
  cp xcuitest/{Trips.swift,make.rb} "$dir"
  (
    cd "$dir"
    rm -f command result ready
    ruby make.rb
    xcodebuild -quiet -project Trips.xcodeproj -scheme Trips -destination "platform=iOS Simulator,id=$sim" -derivedDataPath build build-for-testing
  )
  xcodebuild -quiet -xctestrun "$dir"/build/Build/Products/Trips*.xctestrun -destination "platform=iOS Simulator,id=$sim" test-without-building >"$dir/driver.log" 2>&1 &
  runner=$!
  trap 'printf stop > "$dir/command"' EXIT
  for _ in {1..300}; do
    if [[ -f "$dir/ready" ]]; then break; fi
    kill -0 "$runner" || { tail "$dir/driver.log"; exit 1; }
    sleep .2
  done
  [[ -f "$dir/ready" ]] || { echo "XCTest never became ready"; exit 1; }
fi
python3 personas.py "$RUN" "$platform" "$@"
if [[ $platform == ios ]]; then
  printf stop > "$dir/command"
  wait "$runner"
fi
