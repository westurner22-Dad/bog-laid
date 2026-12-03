# BoG: L.A.I.D. — Lutes, Alibis & Illicit Dungeons

A standalone two-player side adventure for Biggus (Paladin of Waukeen) and Yäest (Bard), cloned from the BoG V engine and app.
Hosted at https://westurner22-dad.github.io/bog-laid/app/index.html?store=live

- Completely separate from BoG V: its own Firebase RTDB root (`bog_laid/`), its own repo and Pages site. Nothing here reads or writes `bog5/` or `bog4/`.
- Two seats (p1 Biggus, p2 Yäest). A night is ready when 2/2 are locked; nothing resolves automatically (`AUTO_RESOLVE = false`) and nights have no deadline (`NO_CUTOFF_MS`).
- Every current BoG V rule is on from Night 1: v3 enemy ACs, margin-of-success damage, v3 DCs (Easy 6 / Medium 11 / Hard 16), two-weapon fighting, spell riders and quest XP.
- The browser app is `app/`, the rules engine it imports is `engine/` (SRD 5.2.1, CC-BY-4.0, see `engine/srd/ATTRIBUTION.md`).
- GM tool: `node app/gm/gm.mjs <command> --target live` (GM machine only; work files under `app/gm/work/` are git-ignored).
