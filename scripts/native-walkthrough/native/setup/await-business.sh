#!/bin/bash
# Cold starts can bring Next.js up before the Auth and Firestore emulators.
set -eu
for ((i=0; i<90; i++)); do
  if curl -sf --max-time 2 http://127.0.0.1:9497/emulators | grep -q '"auth"' &&
     curl -sf --max-time 2 -o /dev/null 'http://127.0.0.1:9498/v1/projects/demo-hangar/databases/(default)/documents/products/shore'; then
    exec "$@"
  fi
  sleep .5
done
echo "The demo-hangar Auth and Firestore emulators did not become ready." >&2
exit 1
