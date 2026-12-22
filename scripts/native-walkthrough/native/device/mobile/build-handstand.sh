#!/bin/bash
set -eu
out=$1/mobile
cd "$out/host/handstand-timer-android"
export JAVA_TOOL_OPTIONS="--add-opens=java.base/java.util=ALL-UNNAMED --add-opens=java.base/java.io=ALL-UNNAMED --add-opens=java.base/java.lang=ALL-UNNAMED --add-opens=java.base/java.util.concurrent=ALL-UNNAMED --add-opens=java.base/sun.nio.ch=ALL-UNNAMED"
export ANDROID_HOME=$HOME/Library/Android/sdk
bash gradlew --no-daemon --max-workers=2 -Dkotlin.compiler.execution.strategy=in-process :app:assembleDebug
cp app/build/outputs/apk/debug/app-debug.apk "$out/handstand/tour.apk"
echo com.quest.handstand > "$out/handstand/android.id"
