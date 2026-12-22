#!/bin/bash
set -eu
cd "$HOME/Code/GitHub/handstand-timer-ios"
nice -n 12 xcodebuild -quiet -jobs 8 -workspace 'Handstand Quest.xcworkspace' -scheme 'Handstand Quest' -configuration Debug -destination 'generic/platform=iOS Simulator' -derivedDataPath "$1/ios-build" CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Automatic IPHONEOS_DEPLOYMENT_TARGET=17.1 ARCHS=arm64 ONLY_ACTIVE_ARCH=YES ENABLE_THREAD_SANITIZER=NO SWIFT_ENABLE_EXPLICIT_MODULES=NO -disableAutomaticPackageResolution build
touch "$1/ios-ready"
