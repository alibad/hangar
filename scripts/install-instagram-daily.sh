#!/bin/bash
# Maintain the local draft calendar, never approve, schedule, or publish.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p var "$HOME/Library/LaunchAgents"
label=com.hangar.instagram
domain="gui/$(id -u)"
plist="$HOME/Library/LaunchAgents/$label.plist"
if launchctl print "$domain/$label" >/dev/null 2>&1 || [[ -e "$plist" ]]; then
  echo "Already installed. Inspect $plist before replacing it." >&2
  exit 1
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
<key>ProgramArguments</key><array><string>${node}</string><string>${dir}/scripts/instagram-daily.mjs</string></array>
<key>WorkingDirectory</key><string>${dir}</string>
<key>StartCalendarInterval</key><dict><key>Hour</key><integer>6</integer><key>Minute</key><integer>15</integer></dict>
<key>StandardOutPath</key><string>${dir}/var/instagram-daily.log</string>
<key>StandardErrorPath</key><string>${dir}/var/instagram-daily.log</string>
</dict></plist>
`,{mode:0o600,flag:'wx'});
NODE
plutil -lint "$plist"
launchctl bootstrap "$domain" "$plist"
launchctl kickstart "$domain/$label"
