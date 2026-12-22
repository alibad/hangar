#!/bin/bash
set -eu
run=$1
device=$(cat "$run/ios-device")
end=$((SECONDS+120))
until folder=$(xcrun simctl get_app_container "$device" fitquest.handstand data 2>/dev/null);do if [[ $SECONDS -gt $end ]];then exit 1;fi;sleep 1;done
last=X
while [[ $SECONDS -lt $end ]];do
 current=$(cat "$folder/Documents/HangarGuide/current" 2>/dev/null || true)
 if [[ $current != "$last" && -n "$current" ]];then
   echo "Selected $current"
   last=$current
   sleep 1
   xcrun simctl io "$device" screenshot "$run/log/ios-$2-$current.png" 2>/dev/null
   if [[ "$last" = "${3:-3}" ]];then exit 0;fi
 fi
 sleep .35
done
exit 1
