#!/bin/bash
# One disposable simulator for the iOS practice fixture. Never touch a personal device.
set -euo pipefail
run=$1
role=$2
lang=$3
app="$run/ios-build/Build/Products/Debug-iphonesimulator/Handstand Quest.app"
media="$run/media/handstand"
test -f "$media/ios.json"
test -f "$app/Info.plist"
test -f "$run/ios-ready"
idfile="$run/ios-device"
if [ ! -s "$idfile" ];then
  xcrun simctl create 'Hangar • Mobile Tours' com.apple.CoreSimulator.SimDeviceType.iPhone-17 > "$idfile"
fi
device=$(cat "$idfile")
xcrun simctl list devices available |grep -F "Hangar • Mobile Tours ($device)" >/dev/null
xcrun simctl bootstatus "$device" -b
bundle=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")
if [ ! -s "$run/ios-installed" ] || [ "$app/Handstand Quest" -nt "$run/ios-installed" ] || ! xcrun simctl get_app_container "$device" "$bundle" >/dev/null 2>&1; then
  xcrun simctl install "$device" "$app"
  touch "$run/ios-installed"
fi
folder="$(xcrun simctl get_app_container "$device" "$bundle" data)/Documents/HangarGuide"
mkdir -p "$folder"
cp "$media"/ios.json "$media"/*.mp3 "$folder/"
if [ -f "$folder/current" ];then mv "$folder/current" "$folder/last";fi
if [ "${4:-show}" = show ];then bash "$(dirname "$0")/show.sh" "$device";fi
SIMCTL_CHILD_HQ_TOUR_RUN="$(uuidgen)" SIMCTL_CHILD_HQ_TOUR_ROLE="$role" SIMCTL_CHILD_HQ_TOUR_LANG="$lang" xcrun simctl launch --terminate-running-process "$device" "$bundle" -hq-ui-test-main -hq-ui-test-practice -hq-ui-test-progress -hq-ui-test-dark -hq-guided-tour
for _ in {1..90}; do
 if [ -s "$folder/current" ];then cat "$folder/current";exit 0;fi
 sleep 1
done
exit 1
