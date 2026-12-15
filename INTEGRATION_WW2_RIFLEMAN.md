# WW2 rifleman as the player's body (Fogline)

## Plan (written before coding)

**Where Fogline shows the player's own body.** Only in the WW1 game (`src/game/game.ts`: Hold the Line, Last Stand,
Massive Swarm). It draws the body through `src/engine/third.ts` (`ThirdPerson`): the over-the-shoulder view, which is
the default (`settings.view === 'shoulder'`). First person (`?fp` or Settings > View) hides the body and draws
`public/models/fp_arms.glb` through the view model; no full body or shadow exists in first person, so that stays as is.
Blighthold (`?mode=blight`, medieval hero, `src/blight/hero.ts`) and Holdfast (`?mode=holdfast`, the modern survivor)
are separate games with their own era characters; they are left untouched and only checked for no regressions.
Squad men, Massive Swarm riflemen and zombies stay as they are.

**Approach: a skin over the existing body, not a second movement system.**
- New `src/engine/rifleman.ts` (`Rifleman`): loads `models/ww2_rifleman.glb` with GLTFLoader + MeshoptDecoder (the
  same decoder `engine/character.ts` uses), builds an `AnimationMixer` over its 14 clips and a small state machine
  ported from `SoldierController.js` (Idle / Walk / Sprint / JumpStart→JumpAir→JumpLand / CrouchIdle / CrouchWalk /
  ProneIdle / ProneCrawl + one-shot transitions StandToCrouch, CrouchToProne, StandToProne, ProneToStand). Its input
  is Fogline's own `FpsPlayer` each frame (ground speed from `move.vx/vz`, `grounded`, `jumped`, `landed`,
  `crouching`, `proning`, `sliding`, `sprinting`, `hits`), so `fps.ts` stays the only movement/physics. Locomotion
  playback rate = ground speed / authored clip speed (Walk 0.957, Run_Sprint 6.18, Crouch_Walk 0.954, Prone_Crawl
  0.352 m/s), clamped 0.5–2.2×. Expressions: blink loop, Combat_Shout while firing, Pain_Strain on a hit,
  Exhausted while sprinting long, otherwise Determined/Neutral.
- `third.ts` keeps everything it does (camera, aim, the old Forge body's skeleton for gun placement and hand IK).
  When the rifleman has loaded it: hides the old body's meshes (skeleton still runs, invisible, so nothing that reads
  its bones breaks), hides the Fogline third-person gun models (the rifleman carries his own M1 Garand, weighted to
  `RightHand_WeaponSocket`), places the rifleman at the body root with the body yaw, and takes the muzzle point
  for flash/smoke from the Garand's barrel tip (skinned vertex). The hand-made prone/slide tilts are not applied to
  the rifleman (it has real prone clips).
- Late loading: the rifleman is NOT in the start-up `loads` list. `third.load()` starts it in the background; the
  old body shows until it arrives. If it fails: `console.warn` and the old body stays (game unaffected).
- Culling / shadows / LOD: every rifleman mesh gets the same roomy bind-pose sphere (`roomySphere`, now exported
  from `character.ts`) and casts/receives shadows. LOD0 on desktop; LOD1 on phones (coarse pointer) or Low quality;
  LOD2 if the camera is ever more than 25 m away. First person / mounted gun hide it like the old body.
- Asset: `public/models/ww2_rifleman.glb` (copy of `ww2_rifleman.web.glb`), listed in `public/models/index.json`
  (kind `player`, late) and in `tools/forge/tri-budget.json`. The only step for a newer export is copying the glb
  over it (the loader reads clip and mesh names, not byte sizes).
- Debug hooks: `window.fogline.third.rifleman` exposes `state`, `clip`, `object`.

## Result (Dec 14)

### Files
| File | Change |
|---|---|
| `public/models/ww2_rifleman.glb` | new: copy of `GameCharacterStudio/04_Exports/ww2_rifleman/ww2_rifleman.web.glb` (6,270,888 B, sha256 d6a81b2d…664c) |
| `public/models/ww2_rifleman.json` | new: its manifest (late load, byte and triangle budgets, required clips and nodes). Not in `index.json`: that list is the lineup's Forge characters |
| `src/engine/rifleman.ts` | new: loads the glb (GLTFLoader + MeshoptDecoder), mixer, clip cross-fades, LOD switch, face (blink, Combat_Shout while firing, Pain_Strain when hit, Exhausted after a long sprint, else Determined), Garand muzzle point |
| `src/engine/riflemanstate.ts` (+ `.test.ts`) | new: pure state machine from Fogline's player state (no three; 7 test groups) |
| `src/engine/third.ts` | starts the late load in `load()`; `update()` = old body placement (`place`) + `skin()` (hides the Forge body's meshes and held guns, drives the rifleman); `showBody()` / `muzzle()` aware of him |
| `src/engine/character.ts` | `roomySphere` exported (same culling sphere for the rifleman) |
| `tools/rifleman-check.mjs` | new, run by `npm run size`: size, meshopt, 14 clips, nodes, triangles per LOD |
| `tools/shots/rifleman.cjs` | new: the headless check below |
| `reference/ww2_rifleman/` | `fogline_desktop.png`, `fogline_phone.png`, `fogline_closeup.png`, `verify.json` |
| `reference/perf.json` | rewritten by `npm run perf` |
| `CREDITS.md`, `HANDOFF.md`, `PROGRESS.md`, `package.json` | notes; `size` script also runs the rifleman check |

### Controls / player state → clips
| Fogline state (fps.ts, unchanged) | Clip | Rate |
|---|---|---|
| standing, speed ≤ 0.25 m/s | Idle_Combat | 1 |
| standing, 0.25–2.2 m/s | Walk_Forward | speed / 0.957 (0.5–2.2), negative when backing away |
| standing, > 2.2 m/s (Fogline's 3 m/s walk) or sprint (Shift / stick to the edge) | Run_Sprint | speed / 6.18 (0.5–2.2): 0.5 at 3 m/s, 0.91 at 5.6 |
| crouch (C / Ctrl / pad B / phone ▾ tap), still / moving | Stand_To_Crouch once, then Crouch_Idle / Crouch_Walk | Crouch_Walk speed / 0.954 |
| crouch → stand | cross-fade to Idle (no clip) | |
| prone (Z, or hold crouch) from standing / from crouch | Stand_To_Prone / Crouch_To_Prone once, then Prone_Idle / Prone_Crawl | crawl speed / 0.352 (up to 2.6: Fogline crawls at 0.9 m/s) |
| getting up from prone | Prone_To_Stand once, then Idle or Crouch_Idle | |
| jump (Space / pad A) | Jump_Start (×1.6) → Jump_Air_Loop while airborne → Jump_Land | |
| off a ledge > 0.25 s | Jump_Air_Loop → Jump_Land | |
| slide | Crouch_Idle (no slide clip) | |
| ladder | Idle_Combat (placed on the ladder by third.ts) | |
| posture change while moving > 0.6 m/s | cross-fade straight to the moving clip (the transition clips are in place) | |

### Verification (headless Chrome via Playwright 1.63, system Chrome, swiftshader)
- `npm ci` ok; `npm run check` ok; `npm test` 136/136 test files (incl. the new riflemanstate test); `npm run build` ok.
- `npm run size`: size check ok (WW1 entry chunk 1.495 MB, +123.5 KB over the old baseline; this change adds 7.8 KB:
  1,486,898 → 1,494,660 B); rifleman check ok: 6.27 MB, 14 clips, LOD0 21,970 / LOD1 10,879 / LOD2 4,250 triangles. No budget changed.
- `npm run perf` (phone Medium, 14 views): passed; worst along-left 426k tris / 244 draws, mid5 423k / 248 (budget 480k / 270).
- `node tools/shots/rifleman.cjs` (desktop 1280×720 and phone 390×844 touch): `?`, `?mode=hold`, `?mode=blight`: **0 console
  errors** in all 6. Warnings: desktop `?` "GL Driver Message … GPU stall due to ReadPixels" (swiftshader), phone
  `?mode=hold` "Failed to execute 'requestFullscreen' … user gesture" (existing, headless). Rifleman in the scene
  (Head_Mesh + Weapon_M1_Garand found by scene traversal) on `?` and `?mode=hold`, LOD0 desktop / LOD1 phone.
  Clips seen while driving input: Idle_Combat → Walk_Forward / Run_Sprint (D held, 3 m/s) → Run_Sprint (Shift) → Idle_Combat
  → Stand_To_Crouch → Crouch_Idle → Crouch_Walk → Crouch_To_Prone → Prone_Idle → Prone_Crawl → Prone_To_Stand → Idle_Combat
  → Stand_To_Prone, on both desktop and phone. Firing: 1 shotFired, ammo 10 → 9, muzzle point at the Garand's tip
  (no zombie was in the line of fire at wave start, so no hit was counted). Frame in the hold view: desktop 378k tris /
  188 draws, phone 322k / 186.
- Load timing (desktop, `?mode=hold`): boot (Play ready) 12.4 s with `?norifleman` vs 12.7 s with it (same bytes
  before boot, 23.9 MB: the glb is not fetched until after); the rifleman is in the scene ~3.3 s after boot. dist grows
  6.2 MB (230,652 → 236,868 KB), all of it the late-loaded glb.

### Known issues
- He always carries his M1 Garand: Fogline's other guns (shotgun, Lewis, pistols…) are hidden in third person while he is
  shown; ammo, sounds, flash and hits follow the gun you really hold. Aiming doesn't raise the rifle to the shoulder (the
  14 clips have no aim pose); the body still turns to the aim. Melee butt jab, ladder hands, hit stagger and the Step 86
  helmet covers / faces act on the hidden Forge body only.
- Jumping wasn't seen in the headless run (the test's jump input didn't make Fogline jump at the wave-1 spot); the
  jump path is covered by the unit test only. Phone touch layout and `genre:phone` were not re-run (no UI changed).
- First person has no visible body or body shadow (as before).

### Swapping in a newer glb
```bash
cp ~/GameCharacterStudio/04_Exports/ww2_rifleman/ww2_rifleman.web.glb ~/Projects/fogline/public/models/ww2_rifleman.glb
cd ~/Projects/fogline && npm run size     # checks size ≤ 8 MB, meshopt, 14 clips, nodes, LOD triangle budgets
```
No byte size is stored anywhere that needs updating; edit `budget` in `public/models/ww2_rifleman.json` only if a newer
export is deliberately bigger.
