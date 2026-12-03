#!/usr/bin/env bash
# Offline rules test on the Firebase RTDB emulator. Uses a demo- project id, so it cannot reach any real project.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; E="$ROOT/firebase/emulator"
export PATH="$ROOT/tools-local/jdk-21.0.13+9-jre/bin:$ROOT/tools-local/node_modules/.bin:$PATH"
node -e '
const fs=require("fs"); const b5=JSON.parse(fs.readFileSync(process.argv[1]));
fs.writeFileSync(process.argv[2], JSON.stringify({ rules: { ".read": false, ".write": false, bog4: { ".read": false, ".write": false, "_note": { ".validate": "false" } }, ...b5 } }, null, 1));
' "$ROOT/firebase/bog_laid.rules.json" "$E/test.rules.json"
cd "$E" && firebase emulators:exec --project demo-c-thug --only database,auth "node $ROOT/app/test/emulator.check.mjs && node $ROOT/app/test/emulator-google.mjs && bash $ROOT/app/test/emulator-loop.sh"
