#!/usr/bin/env bash
# One full night of the loop on the Firebase RTDB emulator (demo-c-thug, offline): GM init → players forge
# (ID-token auth, rules enforced) → open (Reforge lock) → players act → plan → resolve → narrate → publish → verify.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$ROOT"
GM="node app/gm/gm.mjs"; T="--target emulator"
# Night date is always tomorrow (PT) so the players' real-time writes land before the 9 PM cutoff.
D=$(TZ=America/Los_Angeles date -d tomorrow +%F); P=$(TZ=America/Los_Angeles date -d today +%F); rm -rf app/gm/work/emulator
curl -sf -X DELETE -H "Authorization: Bearer owner" "http://127.0.0.1:9000/bog_laid.json?ns=c-thug-default-rtdb" >/dev/null
$GM init $T --now ${P}T20:00:00-08:00
node app/test/seed_heroes.mjs --target emulator
$GM open 1 $T --date $D --seed emu-night-1 --now ${D}T09:00:00-08:00
node app/test/emulator-actions.mjs
$GM status 1 $T --now ${D}T21:01:00-08:00
$GM plan 1 $T --now ${D}T21:02:00-08:00
$GM call 1 p3 Hard "a temple ledger audit is slow, careful work" --skill investigation $T --now ${D}T21:02:10-08:00
if $GM call 1 p3 "Very Hard" "too tough" $T 2>/dev/null; then echo "FAIL off-scale DC accepted"; exit 1; fi
$GM award 1 --coin 400 --items "potion_of_healing,ring_of_protection?" --why "Brother Pim's lost-and-found" $T --now ${D}T21:02:20-08:00
$GM resolve 1 $T --now ${D}T21:03:00-08:00
$GM draft 1 $T --now ${D}T21:04:00-08:00 > /tmp/bog5-emu-n1.txt
$GM narrate 1 $T --file /tmp/bog5-emu-n1.txt --now ${D}T21:05:00-08:00
$GM publish 1 $T --now ${D}T21:06:00-08:00
$GM verify 1 $T --now ${D}T21:07:00-08:00
# issue log: file → triage (Wes's queue) → build refused until Wes picks → pick → build → release
ID=$(node app/test/emulator-issues.mjs file)
$GM issues $T
if $GM build "$ID" $T 2>/dev/null; then echo "FAIL built before Wes picked"; exit 1; fi
$GM triage "$ID" $T --now ${D}T21:10:00-08:00
node app/test/emulator-issues.mjs decide "$ID" B
$GM build "$ID" $T --now ${D}T21:20:00-08:00
$GM release "$ID" $T --now ${D}T21:21:00-08:00
$GM issues $T --all
echo "EMULATOR LOOP OK"
