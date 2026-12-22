#!/bin/bash
set -eu
if [ "${YALLA_PRIVATE_ROOT##*/}" != "yalla-school" ] ||
   [ "$YALLA_SOURCE_ROOT" != "$YALLA_PRIVATE_ROOT/sources" ] ||
   [ "$YALLA_OWNER_EMAIL" != "teacher@example.test" ]; then
  echo "Yalla tour requires its own local school." >&2
  exit 1
fi
if [ ! -f "$YALLA_PRIVATE_ROOT/course/learning-pack.json" ]; then
  python3 "$(dirname "$0")/yalla-fixture.py" "$(dirname "$YALLA_PRIVATE_ROOT")"
fi
exec "$@"
