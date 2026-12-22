#!/bin/bash
set -eu
cd "$(dirname "$0")"
run=$1;shift
home=$PWD
for id in "$@";do
 cd "$home"
 repo=$(python3 -c 'from mobile import *;print(repos[sys.argv[2]])' "$run" "$id")
 cd "$HOME/Code/GitHub/$repo"
 platform=${PLATFORM:-ios}
 defines=$(python3 - "$platform" <<'PY'
from base64 import b64encode
import sys
flags=['HQ_MOBILE_TOUR=true','HQ_LOCAL_TOURS=true','IQ_SILENT_VOICE=true','DONEOS_USE_FIREBASE_EMULATORS=true','DONEOS_API_URL=','DONEOS_MCP_DEMO_API_URL=','HQ_ANDROID='+str(sys.argv[1]!='ios').lower()]
print(','.join(b64encode(x.encode()).decode() for x in flags))
PY
 )
 out="$run/mobile/$id/$platform"
 mkdir -p "$out"
 log="$run/log/compile-$id-$platform"
 if flutter assemble --output="$out" -dTargetPlatform="$platform" -dBuildMode=debug -dTargetFile=tool/hangar/main.dart --dart-define="$defines" -dSdkRoot="$(xcrun --sdk iphonesimulator --show-sdk-path)" -dIosArchs=arm64 -dTrackWidgetCreation=true kernel_snapshot_program >"$log" 2>&1;then
   cp -c ".dart_tool/flutter_build/$(cat "$out/.last_build_id")/app.dill" "$out/kernel_blob.bin"
   echo "$id $platform compiled"
 else echo "$id failed";head -c 440 "$log";exit 1;fi
done
