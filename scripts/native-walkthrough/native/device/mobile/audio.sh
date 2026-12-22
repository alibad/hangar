#!/bin/bash
set -eu
cd "$(dirname "$0")"
out=$1
xcrun --sdk iphonesimulator clang -fobjc-arc -O2 -dynamiclib -target arm64-apple-ios16.0-simulator -framework AVFoundation -framework Foundation audio.m -o "$out/libHQAudio.dylib" -install_name @rpath/libHQAudio.dylib
codesign --force -s - "$out/libHQAudio.dylib"
"$HOME/Library/Android/sdk/ndk/28.2.13676358/toolchains/llvm/prebuilt/darwin-x86_64/bin/aarch64-linux-android26-clang" -shared -fPIC -Wl,-z,max-page-size=16384 -O2 audio.c -laaudio -o "$out/libHQAudio.so"
