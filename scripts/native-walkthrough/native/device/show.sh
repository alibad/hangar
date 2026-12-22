#!/bin/bash
set -eu
dev=$(xcode-select -p)
app="$(dirname "$dev")/Applications/DeviceHub.app"
if [ ! -d "$app" ];then app="$dev/Applications/Simulator.app";fi
open "$app" --args -CurrentDeviceUDID "$1"
