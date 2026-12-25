#!/bin/bash
# Install the one Instagram schedule: prepare videos, send the review email, post what was approved.
# It replaces the older daily job of the same name. It never approves anything.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p var "$HOME/Library/LaunchAgents"
label=com.hangar.instagram
domain="gui/$(id -u)"
plist="$HOME/Library/LaunchAgents/$label.plist"
if [[ -e "$plist" ]]; then
  grep -q "scripts/instagram-daily.mjs\|scripts/instagram-schedule.mjs" "$plist" || { echo "Another job uses $plist. Inspect it first." >&2; exit 1; }
  cp -p "$plist" "var/$label.previous.plist"
fi
node --input-type=module - "$plist" "$label" <<'NODE'
import fs from 'node:fs';
const [, , file, label] = process.argv;
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const dir = escape(process.cwd()), node = escape(process.execPath);
if (+process.versions.node.split('.')[0] < 22) throw Error('Use Node 22 or newer.');
fs.writeFileSync(file, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array><string>${node}</string><string>--experimental-strip-types</string><string>--disable-warning=ExperimentalWarning</string><string>${dir}/scripts/instagram-schedule.mjs</string></array>
<key>WorkingDirectory</key><string>${dir}</string>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>${escape(process.env.PATH)}</string></dict>
<key>StartInterval</key><integer>300</integer>
<key>StandardOutPath</key><string>${dir}/var/instagram-daily.log</string>
<key>StandardErrorPath</key><string>${dir}/var/instagram-daily.log</string>
</dict></plist>
`,{mode:0o600});
NODE
plutil -lint "$plist"
launchctl bootout "$domain/$label" 2>/dev/null || true
launchctl bootstrap "$domain" "$plist"
