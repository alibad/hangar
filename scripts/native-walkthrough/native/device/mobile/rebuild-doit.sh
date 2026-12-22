#!/bin/bash
set -eu
here=$(cd "$(dirname "$0")" && pwd)
run=$1
cd "$run/mobile/host/done_os"
debug=android/app/src/debug
mkdir -p "$debug/res/xml"
cat > "$debug/res/xml/hangar_network.xml" <<'XML'
<network-security-config>
  <domain-config cleartextTrafficPermitted="true">
    <domain>10.0.2.2</domain>
  </domain-config>
</network-security-config>
XML
if ! grep -q 'hangar_network' "$debug/AndroidManifest.xml"; then
 sed -i '' 's@</manifest>@<application android:networkSecurityConfig="\@xml/hangar_network" /></manifest>@' "$debug/AndroidManifest.xml"
fi
flutter build apk --debug --no-pub --target-platform android-arm64
cd "$here"
PLATFORMS=android python3 pack.py "$run" doit
