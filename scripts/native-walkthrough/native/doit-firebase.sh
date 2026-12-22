#!/bin/bash
set -eu
cd "$HOME/Code/GitHub/done_os"
export PATH="/opt/homebrew/opt/openjdk@21/bin:$PATH"
if curl -sf http://127.0.0.1:14402/emulators | grep -q '"auth"';then exit 0;fi
exec firebase emulators:start --only auth,firestore --project demo-doit-hangar --config firebase.walkthrough.json
