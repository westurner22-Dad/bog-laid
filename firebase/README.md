> **BoG: L.A.I.D. note:** this fork uses its own root `bog_laid/` (rules in `firebase/bog_laid.rules.json`, merged live as one additive key; `bog4/`, `bog5/` and every other key were left byte-for-byte unchanged). The rest of this file is the original BoG V plan, kept for reference.

# BoG V · Firebase plan (project `c-thug`, path `bog_laid/`) · NOT LIVE

Status: the adapter, the proposed rules, Google sign-in and the GM service-account auth are **built and tested
offline only**, on the dev server and the Firebase emulators (project `demo-c-thug`). Nothing has been written to live
Firebase, the live rules are unchanged, no service account or Auth provider was created, and `bog4/` was not read or touched.

## What exists
| Piece | Where | Tested on |
|---|---|---|
| RTDB REST adapter, `bog_laid/` prefix fixed in code | `app/storage.js` (`RtdbRest`, `Bog5Store`) | dev server, emulator |
| Live guard: throws `LiveWriteBlocked` before any network call to a non-local host | `RtdbRest` (needs `allowLive: 'wes-signed-off'` **and** `BOG5_ALLOW_LIVE=1`) | `storage.test.mjs` |
| Proposed rules for `bog_laid/` only | `firebase/bog_laid.rules.json` | emulator **55/55**, dev evaluator agrees on all 55, full GM loop |
| Google sign-in (P3-4) | `app/auth.js` (emulator + live `?store=live`), sign-in card in `app/app.js` | Auth + RTDB emulators, `emulator-google.mjs` 14/14; live path unit-tested with a mocked SDK (`auth-live.test.mjs`). Live RTDB switch still off. |
| GM auth from **BoG V's own** service account (P3-2) | `app/gm/sa-auth.mjs` reads `BOG5_SA_JSON` and refuses `BOG4_SA_JSON` | unit test with a throwaway key |
| Issue log rules (Phase 4) | `bog_laid/issues` in `bog_laid.rules.json` | emulator matrix + the loop (file → triage → Wes picks → build → release) |

Run everything offline: `bash app/test/run-emulator.sh` (rules matrix, Google sign-in, one full night, the issue flow).

## Who can do what (proposed rules)
Seats are mapped from sign-in: `bog_laid/members/{firebase uid} = {pid}` (written only by the GM tool: `gm link <uid> <pid>`).
Every player rule checks `root.child('bog_laid/members/' + auth.uid + '/pid').val()`, so a Google account acts only as its seat.
- **Players** (signed in, linked to a seat) can:
  - read the campaign, game, heroes, stances, scenes, locks, results and the issue log;
  - write their own hero only until the adventure starts (Reforge lock, P2-3), plus their own draft;
  - set their own stance (cautious, support or aggressive);
  - write their own action and lock only while the scene is `open` and the server time is before `cutoffMs` (9 PM PT).
    The action carries the shop cart, Need/Greed picks and short-rest focus; the GM batch applies them as engine events;
  - read only their own action, so nobody sees another player's move before resolution;
  - **file an issue** as themselves (status `filed`, no options, no decision; category bug/rules/ui/story; 3–2,000 chars).
- **Host seat (Wes, `campaign/host`)**: writes the `decision` on an issue once, only while it is in `options`.
- **GM tool** (service account): every other write: members, campaign, game, scene, result, issue triage, build, release.
  Admin credentials bypass the rules, so the GM tool's code-level `bog_laid/` prefix is the guard.
- An unlinked Google account can read nothing and cannot link itself. Everything else under `bog_laid/` is denied.

## Merging the rules (needs sign-off)
1. Wes exports the current live rules (Console → Realtime Database → Rules) and saves the file as `firebase/live-rules.backup.json`.
2. **Check the root first.** RTDB rules cascade: if the live root has `.read` or `.write` true (or `auth != null`),
   that grant also covers `bog_laid/`, and child rules cannot take it back. If so, closing `bog_laid/` would mean changing the
   root rule, which puts `bog4/` at risk. Stop and decide with Wes before going further.
3. If the root does not grant access, add the `bog5` key from `bog_laid.rules.json` next to the existing keys.
   Leave the `bog4` block byte-for-byte unchanged and check with `diff` that the only change is the added key.
4. Run the merged file on the emulator (`run-emulator.sh` with the merged rules) plus a smoke test of the bog4 paths.
5. Deploy only that file: paste it in the Console, or run `firebase deploy --only database`. Rollback means re-pasting the backup.

## BoG V service account (P3-2) · steps for Wes, not done
The GM CLI reads `BOG5_SA_JSON` only (raw JSON or base64), never prints it, and refuses `BOG4_SA_JSON` by name.
1. Google Cloud console → project `c-thug` → IAM & Admin → Service Accounts → **Create service account**.
   Name `bog5-gm`, description "BoG V GM tool (nightly batch)".
2. Grant it **Firebase Realtime Database Admin** (`roles/firebasedatabase.admin`) only. Nothing else.
   Note: RTDB IAM cannot limit a key to `bog_laid/`; the tool's fixed prefix is the guard. A separate key means it can be
   revoked without touching BoG IV.
3. Keys → Add key → JSON. Store the file outside any repo. On the GM machine only:
   `export BOG5_SA_JSON="$(base64 -w0 /secure/path/service-account.json)"` (shell profile or a password manager CLI).
4. Smoke test (read-only, after the rules merge): `node app/gm/gm.mjs status 1 --target live` once the live target is
   turned on (checklist item 6). Expect a 200 on `bog_laid/` reads; nothing under `bog4/` is requested.
5. Rotation: delete the key in the console and create a new one; nothing else changes.

## Google sign-in (P3-4) · live branch built (RTDB switch still off)
1. Firebase console → Authentication → Sign-in method → enable **Google**. Support email: Wes's. **Done** (Google provider returns an accounts.google.com auth URI).
2. Authentication → Settings → Authorized domains: add the hosting domain. **Done** (`westurner22-dad.github.io` is listed).
3. Project settings → Your apps → add a **Web app** and copy its config (apiKey, authDomain, projectId, databaseURL).
   The apiKey is public by design; access is controlled by the rules above. **Done** (app "bog5"; `LIVE_CONFIG` in `app/auth.js`; no Analytics / measurementId).
4. Wire the live branch in `app/auth.js` with the Firebase JS SDK (`signInWithPopup(GoogleAuthProvider)`), config passed
   in at deploy time. **Done.** Open `?store=live`. The emulator path is unchanged.
5. Each player signs in once and sees "Almost in" with their uid; the GM runs `gm link <uid> <pid>` for each seat.

## Sign-off needed to go live
1. The rules merge, after the root check in step 2 above.
2. The BoG V service account (steps above).
3. Google sign-in enabled + the live branch of `app/auth.js` (steps above).
4. Hosting for the static app (Firebase Hosting on `c-thug` or any static host) and its authorized domain.
5. A `--dry-run` for every GM write command (prints the paths it would write). Recommended, not built.
6. Turning on the live path: `allowLive: 'wes-signed-off'` in the GM/app live target, plus `BOG5_ALLOW_LIVE=1` where the GM CLI runs. **Done** (Wes signed off Nov 17 2026, 6:20 PM PT). `BOG5_ALLOW_LIVE` is not set in the repo or the hosted app.
