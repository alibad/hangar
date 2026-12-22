#!/bin/bash
set -euo pipefail
cd "$HOME/Code/GitHub/handstand-timer-ios"
out=$1/ios-build
cmp Podfile.lock Pods/Manifest.lock
mkdir -p "$out/Build"
if [[ ! -d "$out/Build/Products" ]];then
  cp -cR build/walkthrough/Build/Products "$out/Build/"
  cp -cR build/walkthrough/SourcePackages "$out/"
  bash "$OLDPWD/device/swift-pods.sh" "$1" 
fi
# The checked local Pods match the lockfile and were built with Swift 6.4.4 and Thread Sanitizer.
xcodebuild -quiet -jobs 4 -project 'Handstand Quest.xcodeproj' -scheme 'Handstand Quest' -configuration Debug -destination 'generic/platform=iOS Simulator' -derivedDataPath "$out" CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Automatic IPHONEOS_DEPLOYMENT_TARGET=17.1 ARCHS=arm64 ONLY_ACTIVE_ARCH=YES SWIFT_ENABLE_EXPLICIT_MODULES=NO -enableThreadSanitizer YES -disableAutomaticPackageResolution -skipPackageUpdates build
touch "$1/ios-ready"
