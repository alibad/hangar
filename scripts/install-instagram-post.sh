#!/bin/bash
# Post approved Reels at their time, for accounts connected straight to Instagram.
# Run once, after an account has its access keys. It never approves anything.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p var "$HOME/Library/LaunchAgents"
label=com.hangar.instagram-post
domain="gui/$(id -u)"
plist="$HOME/Library/LaunchAgents/$label.plist"
if launchctl print "$domain/$label" >/dev/null 2>&1 || [[ -e "$plist" ]]; then
  echo "Already installed. Inspect $plist before replacing it." >&2
  exit 1
fi
node --input-type=module <<'NODE'
if (+process.versions.node.split('.')[0] < 22) throw Error('Use Node 22 or newer.');
const response = await fetch('http://127.0.0.1:8003/api/products/instagram', { redirect: 'error' });
const { review = [] } = await response.json();
if (!review.some(row => row.delivery === 'api')) {
  console.error('No account is connected straight to Instagram yet, so there is nothing for this to post.');
  process.exit(1);
}
NODE
node --input-type=module - "$plist" "$label" <<'NODE'
import fs from 'node:fs';
const [, , file, label] = process.argv;
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const dir = escape(process.cwd()), node = escape(process.execPath);
fs.writeFileSync(file, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array><string>${node}</string><string>--disable-warning=ExperimentalWarning</string><string>${dir}/scripts/instagram-post.mjs</string></array>
<key>WorkingDirectory</key><string>${dir}</string>
<key>StartInterval</key><integer>300</integer>
<key>StandardOutPath</key><string>${dir}/var/instagram-post.log</string>
<key>StandardErrorPath</key><string>${dir}/var/instagram-post.log</string>
</dict></plist>
`,{mode:0o600,flag:'wx'});
NODE
plutil -lint "$plist"
launchctl bootstrap "$domain" "$plist"
