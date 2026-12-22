#!/bin/bash
# Build the ordinary app entrypoints, sequentially so dart2js has room.
# Usage: bash build-flutter.sh [stack early scribe inversion doit]
set -eo pipefail
native=$(cd "$(dirname "$0")" && pwd)
repos=$(cd "$native/../../../../.." && pwd)
if [ "$#" -eq 0 ]; then set -- stack early scribe inversion doit; fi
for slug in "$@"; do
  flags=()
  case "$slug" in
    stack) repo=stack_quest ;;
    scribe) repo=scribe_quest ;;
    inversion) repo=inversion-quest; flags+=(--dart-define=IQ_SILENT_VOICE=true) ;;
    early) repo=early_set ;;
    doit)
      repo=done_os
      flags+=(--dart-define=DONEOS_USE_FIREBASE_EMULATORS=true --dart-define=DONEOS_API_URL= --dart-define=DONEOS_MCP_DEMO_API_URL=)
      ;;
    *) echo "Unknown Flutter app $slug" >&2; exit 1 ;;
  esac
  cd "$repos/$repo"
  dest=$(node -p 'require(process.argv[1]).static' "$native/launches/$slug.json")
  if [ ! -e .dart_tool/package_config.json ]; then flutter pub get; fi
  if [ "$slug" = early ] && [ ! -f build/site/studio/athlete.bin ]; then
    bash scripts/build_web.sh
  fi
  flutter build web --optimization-level=1 --release --no-pub --no-web-resources-cdn --no-wasm-dry-run \
    --dart-define=HQ_LOCAL_TOURS=true --output "$dest" "${flags[@]}"
  if [ "$slug" = early ]; then
    cp -R build/site/{studio,studio.js,icon.png,manifest.webmanifest,feedback} "$dest/"
  fi
  if [ "$slug" = doit ]; then node "$native/doit-local.cjs"; fi
  node "$native/package.cjs" "$slug"
done
