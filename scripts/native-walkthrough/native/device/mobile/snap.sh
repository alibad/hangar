#!/bin/bash
set -eu
run=$1
if [ "$2" = android ];then adb -s emulator-5580 exec-out screencap -p > "$run/log/$3.png"
else xcrun simctl io "$(cat "$run/ios-device")" screenshot "$run/log/$3.png" 2>/dev/null;fi
magick "$run/log/$3.png" -resize 285x "/tmp/$3.jpg"
