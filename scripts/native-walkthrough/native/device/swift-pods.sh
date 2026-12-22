#!/bin/bash
# The full Pod cache already contains compiled C/C++ libraries. Rebuild the Swift
# modules for the installed simulator SDK in a private copy of the Pod project.
set -eu
cd "$HOME/Code/GitHub/handstand-timer-ios"
cmp Podfile.lock Pods/Manifest.lock
out=$1/ios-build
if ! test -e "$out/Pods/Pods.xcodeproj";then cp -cR Pods "$out/";fi
cd "$out/Pods"
ruby -rxcodeproj -e '
p=Xcodeproj::Project.open("Pods.xcodeproj")
swift=p.native_targets.select{|t|t.source_build_phase.files_references.compact.any?{|f|f.path.to_s.end_with?(".swift")}}
swift.each{|t| t.dependencies.reject{|ref|swift.include?(ref.target)}.each{|ref|t.dependencies.delete(ref)}}
p.save
File.write("swift-targets.txt",swift.map(&:name).join("\n")+"\n")
'
# Keep one canonical header identity in the cached framework and the copied Pod source.
python3 - "$out" <<'HEADERS'
import sys,pathlib,hashlib
root=pathlib.Path(sys.argv[1]);hdr={}
for f in (root/'Pods').glob('**/*.h'):
 if f.is_file() and not f.is_symlink():hdr[(f.name,hashlib.sha256(f.read_bytes()).digest())]=f
for f in (root/'Build/Products/Debug-iphonesimulator').glob('*/*.framework/Headers/*.h'):
 if f.is_file() and not f.is_symlink():
  same=hdr.get((f.name,hashlib.sha256(f.read_bytes()).digest()))
  if same:f.unlink();f.symlink_to(same)
HEADERS
targets=()
while read -r name;do targets+=(-target "$name");done < swift-targets.txt
exec xcodebuild -quiet -jobs 6 -project Pods.xcodeproj "${targets[@]}" -configuration Debug -sdk iphonesimulator SYMROOT="$out/Build/Products" OBJROOT="$out/PodsTemp" BUILD_DIR="$out/Build/Products" PODS_BUILD_DIR="$out/Build/Products" IPHONEOS_DEPLOYMENT_TARGET=17.1 ARCHS=arm64 ONLY_ACTIVE_ARCH=YES SWIFT_ENABLE_EXPLICIT_MODULES=NO COMPILER_INDEX_STORE_ENABLE=NO build
