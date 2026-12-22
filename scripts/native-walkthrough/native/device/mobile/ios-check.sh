#!/bin/bash
set -eu
cd "$(dirname "$0")"
run=$1;shift
suite=$(mktemp -d "$run/mobile/tests.XXXX")
echo "$suite"
for id in "$@";do
 if [[ $id = early || $id = handstand ]]; then python3 checkpoint.py "$run" "$id";continue;fi
 python3 open.py "$run" "$id" ios 0 en hidden check prepare-only
 package=$(cat "$run/mobile/$id/ios.id")
 marker=".*Pause.*"
 cat >"$suite/$id.yaml" <<YAML
appId: $package
---
- launchApp:
    stopApp: true
- extendedWaitUntil:
    visible: "$marker"
    timeout: 40000
- tapOn:
    point: "6%,52%"
- extendedWaitUntil:
    visible: ".*Resume.*"
    timeout: 5500
- takeScreenshot: "$run/log/$id-ios-manual"
- tapOn:
    point: "74%,83%"
- extendedWaitUntil:
    visible: ".*Tour complete.*"
    timeout: 59000
- takeScreenshot: "$run/log/$id-ios-complete"
YAML
done
if ! compgen -G "$suite/*.yaml" >/dev/null;then exit 0;fi
MAESTRO_CLI_NO_ANALYTICS=1 maestro --device "$(cat "$run/ios-device")" test "$suite"

for id in "$@";do
 test -f "$suite/$id.yaml" || continue
 package=$(cat "$run/mobile/$id/ios.id")
 folder="$(xcrun simctl get_app_container "$(cat "$run/ios-device")" "$package" data)/tmp/HangarGuide"
 python3 - "$folder" <<'PYTHON'
import json,sys
from pathlib import Path
folder=Path(sys.argv[1])
state=json.loads((folder/'state.json').read_text())
assert state['run']==json.loads((folder/'config.json').read_text())['run']
assert state['index']==3 and state['status']=='complete'
PYTHON
done
