#!/bin/bash
set -euo pipefail
cd "$1/products"
repo=$2
mkdir -p "$repo"
gh api "repos/alibad/$repo/tarball" | tar -x -z --strip-components 1 --exclude '*/.github/workflows/*' -C "$repo" -f -
cd "$repo"
test ! -d .github/workflows || test -z "$(ls -A .github/workflows)"
if [[ $repo == quote-forge ]]; then cd studio; fi
node -e 'console.log(require("./package.json").scripts.dev)'
npm ci --ignore-scripts --no-fund --no-audit --prefer-offline
