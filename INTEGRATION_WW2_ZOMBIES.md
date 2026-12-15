# WW2 zombie variants in the WW1 modes (Fogline)

**Phase 2 (Dec 14): the assets are in and switched on.** This section is the current state; the phase 1 notes below are kept
for the contract and the BEFORE numbers (where they say "the roster lists nothing", it now lists all three).

## Phase 2: what was done
- `tools/ww-zombies/import.mjs` brings the exports in (`~/GameCharacterStudio/04_Exports/zombie_soldier/web`, the polished
  set of 20:34). They are **not** copied as they are: raw they cost 5-6 draws and 11.6k / 5.3k / 1.9k triangles a body
  (budget 3 draws, 8k / 2.2k / 0.95k), each mesh has its own quantized bind space (the game draws .lod/.far with LOD0's
  binds, and the mud / stain / fold shaders read bind positions as metres), and the textures come out near black under the
  game's own dead-skin and grime shading. The tool puts everything in one bind space, merges to `mh_skin` + `mh_outfit`
  (+ the helmet, LOD0 only), simplifies, lifts the colour (`LIFT`), and drops the constant animation tracks.
  **Dropped: the 8 face morphs** (nothing drives them; the LOD0 head is the export's LOD1 head).
- Result: LOD0 7.4-8.0k tris / 2-3 draws / 0.8 MB, lod 2.0-2.2k / 2 / 0.21 MB, far 0.87-0.93k / 2 / 0.09 MB; 3.3 MB for all three.
  `tools/ww-zombies/check.mjs` (third part of `npm run size`) holds them to the contract.
- Fixed on the way: `look-flesh.ts` found bones by the old names only (head / joint stains and folds missed the Mixamo rig);
  `WW_ZOMBIES.attackRate`: `Zombie_Attack` reached furthest at 0.72 s while the blow lands at 0.38 s, now they meet;
  `Horde.take` picks a free body at random (it took the first, so the same order of variants every time).
- Head capsule against the visible head (rays at the skinned head, from the front): 0.96-1.0 count as head on the new bodies,
  0.63-0.92 on the old ones. No change to the capsules.
- `tools/shots/ww-zombies.cjs`: the browser check (clips read from the mixers, attack, kills by the player's rifle, crawl,
  blocked glb, `?oldzombies`, Massive Swarm). `FOGLINE_CHROME` now also works for touch-layout, genre:perf, genre:phone.

## Phase 2: results
- `npm run check` ok; `npm test` 138/138 files; `npm run build` ok; `npm run size` ok; `npm run touch-layout` all clear;
  `genre:perf` and `genre:phone` (20 s a route) passed.
- `genre:models` **fails, as it did before this branch**: `mod_rb_surv_worker.glb` (modern era, 1.86 MB, cap 1.5). Not touched here.
- `npm run perf` passed (phone Medium, budget 480k / 270), triangles / draws:

| view | before | after |
|---|---|---|
| front | 388k / 190 | 391k / 194 |
| along-left | 432k / 247 | 421k / 241 |
| along-right | 413k / 244 | 418k / 247 |
| support | 287k / 187 | 287k / 186 |
| comm | 279k / 158 | 278k / 156 |
| hq | 205k / 127 | 205k / 127 |
| ruin | 325k / 192 | 325k / 192 |
| ruin-out | 234k / 128 | 235k / 130 |
| over-top | 322k / 163 | 322k / 160 |
| burn | 400k / 213 | 402k / 219 |
| coil | 401k / 217 | 398k / 212 |
| mid5 | 421k / 243 | 420k / 243 |
| stand | 424k / 231 | 419k / 225 |
| stand-field | 264k / 137 | 264k / 138 |

- Frame time, 20 full zombies in view, phone size, Medium, Apple M5, uncapped, two runs each: old dead 4.4 / 4.3 ms median,
  WW2 4.1 / 4.1 ms (p95 4.7 / 4.6 and 4.5 / 4.6). Not measured on a real phone.
- `tools/shots/ww-zombies.cjs` (desktop 1280x720, phone 844x390; `?`, `?mode=hold`, `?mode=blight`): 0 console errors in all six;
  Blighthold asks for no `zombie_ww` file. Seen playing in the live game: Idle, Shamble, Lunge, Attack, HitReact, Death, Crawl.
  `Zombie_Run` was only checked by playing it by hand (fast or burning shamblers use it). Body-shot and head-shot kills by
  the player's rifle, blocked glb -> `rb_zombie_2`, `?oldzombies` and Massive Swarm ok.
- If a browser run hangs on page load, check that the Mac didn't go to sleep (`pmset -g log`): that stopped two perf runs.

Not checked: ragdolls on High with this rig, `npm run memcheck`, a real phone.

---

# Phase 1 (prep)

Branch `ww2-zombies` (from `main` dee5ac2). Not pushed, not merged.

## What it does
In Hold the Line, Last Stand and Massive Swarm (`?mode=hold` etc., all run by `src/game/game.ts`), the **shambler** roster
(`Horde`, `src/game/waves.ts`) and the **Massive Swarm crowd cards** (`MassBattle.load`, `src/game/mass.ts`) become the WW2
variants `zombie_ww_a/_b/_c`, mixed at random, as soon as they are listed in `public/models/zombie_ww_roster.json`.
Runners, crawlers (born), tanks/Brutes, Howlers, Gasbags and Stalkers keep their own models. Blighthold (`?mode=blight`),
Holdfast and the modern era don't import any of this.

Nothing in the AI changes: the new bodies are given the **old clip names** (clip aliases) and the **old bone names**
(rig aliases), so every `body.play('Walk_Loop')`, hit capsule, headshot, sever, ragdoll bone, hand curl and gait layer
resolves to the new rig. The only behaviour switch is the crawl: a variant has a real `Zombie_Crawl` clip, so the code no
longer tips its body onto its front or adds the procedural arm-pull (`zombie.ts`, `crawlClip`).

**Switch:** `WW_ZOMBIES.on` in `src/game/rules/wwzombies.ts` (code), `?oldzombies` (per session), or an empty
`variants` list in the roster file (the shipped state). Off = exactly the old roster.

**Fallback:** the roster file lists nothing now, so no request is made for a missing file (no 404s in the console) and one
`console.info("[fogline] no WW2 zombie variants listed: using the Rocketbox dead")` is printed. If a listed variant's
`.json`/`.glb` is missing or fails to load, that slot loads its fallback (`_a → rb_zombie`, `_b → rb_zombie_2`,
`_c → rb_zombie_3`) and one `console.info` names it (the browser will still log the failing request itself). A broken
`.lod`/`.far` file is already tolerated by `loadCharacter` (falls back to LOD0).

## Files changed
| File | Change |
|---|---|
| `src/game/rules/wwzombies.ts` (+ `.test.ts`) | new, pure: switch, ids, fallbacks, the state→clip map, old clip → new clip, speed-matching factors, roster pick/parse |
| `src/engine/rigmap.ts` (+ `.test.ts`) | new, pure: Fogline (UE) bone names → Mixamo names (spine, limbs, toes, 30 finger joints), `aliasBones` (also strips `mixamorig:`) |
| `src/game/wwroster.ts` | new: reads the roster once (`?oldzombies` → none), `loadZombieBody(id)` with per-slot fallback and a single `console.info` |
| `src/engine/character.ts` | `meta.rig: 'mixamo'` (bone aliases), `meta.animations` optional (absent → the clips embedded in the model), `meta.rootSpeeds`, `opts.alias` (old clip name → model clip, shared per model file), `Character.rate` |
| `src/engine/body.ts` | `play`/`playOnce` multiply the rate by `c.rate[name]` (1 for every existing character) |
| `src/game/zombie.ts` | loads through `loadZombieBody`; `crawlClip`: plays `Zombie_Crawl` speed-matched, no code tip / procedural crawl |
| `src/game/waves.ts` | `MODELS.shambler` = `rosterFor(OLD_SHAMBLERS, available)` in `preload()` / `warm()`; pool growth picks at random |
| `src/game/mass.ts` | crowd card bodies = `rosterFor(MASS_LOOK.dead, available)` loaded with fallback |
| `public/models/zombie_ww_roster.json` | new: `{"variants": [], "candidates": [...]}` |
| `tools/perf-check.cjs` | optional `FOGLINE_CHROME` env (system Chrome when Playwright's browser isn't downloaded) |

## State → clip map
| AI state | Clip names the AI plays (unchanged code) | WW2 clip | Rate |
|---|---|---|---|
| idle | `Idle_Loop`, `Zombie_Idle_Loop` | `Zombie_Idle` | as before |
| shamble / walk | `Walk_Loop` (v/1.45), `Zombie_Walk_Fwd_Loop` (v/1.5, the 65% "lurchers") | `Zombie_Shamble` | × oldSpeed / `rootSpeeds.Zombie_Shamble` → v / rootSpeed |
| run (fast shamblers via `walkGait` > 2.4 m/s, burning panic) | `Jog_Fwd_Loop` (v/3.4), `Sprint_Loop` (v/5.6) | `Zombie_Run` | × oldSpeed / `rootSpeeds.Zombie_Run` |
| lunge | `Zombie_Scratch` (lurcher's swing, 55%) | `Zombie_Lunge` | 1.85 as before (blow lands 0.38 s into the swing) |
| attack | `Punch_Cross`, `Melee_Hook` | `Zombie_Attack` | 1.1 as before |
| hit | `Hit_Chest` | `Zombie_HitReact` | as before |
| death | `Death01`, `Hit_Knockback` | `Zombie_Death` | as before; ragdoll takes over on High as before |
| crawl (born crawler / lost a leg) | (old: `Idle_Loop` + body tipped + procedural pull) | `Zombie_Crawl` | `ZOMBIES.crawl.* / rootSpeeds.Zombie_Crawl`, clamped 0.3–2.5 |
| get-up (club knock-down), Brute roar | `LayToIdle` | — (not mapped) | the code's own tip-up, as for any model without the clip |

## Asset contract (what the asset side must ship)
Per variant `X` ∈ `zombie_ww_a`, `zombie_ww_b`, `zombie_ww_c`, all in `public/models/`:

**`X.glb` (LOD0)** — meshopt-compressed (`EXT_meshopt_compression`; `KHR_mesh_quantization` / `EXT_texture_webp` OK).
- One skin, 62 joints, the rifleman's Mixamo names (single `Hips` root; `mixamorig:` prefix tolerated). Every skinned mesh
  bound to that one skin. Must include: Hips, Spine, Spine1, Spine2, Neck, Head, Left/Right Shoulder, Arm, ForeArm, Hand,
  UpLeg, Leg, Foot, ToeBase (+ the 15 finger joints per hand for clawing hands).
- Clips embedded, exact names: `Zombie_Idle, Zombie_Shamble, Zombie_Run, Zombie_Lunge, Zombie_Attack, Zombie_HitReact,
  Zombie_Death, Zombie_Crawl`. In place (no root travel on Hips XZ). `Zombie_Death` ends lying still (it is held on its last
  frame). `Zombie_Crawl` is authored lying face-down (the game no longer tips the body). Loops loop seamlessly.
- 8 face morphs on the head mesh (kept; not driven in phase 1).
- Faces +Z, feet on y = 0, metres (an armature scale of 0.01 is fine: only world positions are read).
- Materials: names containing `outfit` get the dark cloth-inside shader; names matching `eyes|brows|lashes` are hidden at
  LOD1/2 and `hair` at LOD2 (each is a draw call). Skin material name should contain `skin` (flesh look).
- Budget: **≤ 8k triangles, ≤ 3 skinned primitives (draw calls), ≤ 1.3 MB** (the rb_zombie it replaces: 7.3–7.8k tris,
  3 materials, 0.96–1.2 MB).

**`X.lod.glb` / `X.far.glb`** — geometry + materials only, **no animations, no morphs**. Each must carry a skin with the
**identical 62-joint list in the same order** and the same inverse bind matrices as LOD0 (the game binds their meshes to
LOD0's skeleton with LOD0's bind matrix and reuses each vertex's joint indices as-is). Budget: lod ≤ 2.2k tris / ≤ 250 KB,
far ≤ 950 tris / ≤ 100 KB (rb_zombie: 2.0–2.2k / 757–950 tris).

**`X.json`** — same schema as `rb_zombie.json`, with `rig`/`animations` changed and `rootSpeeds` added:
```json
{
  "name": "Rifleman (dead)", "id": "zombie_ww_a",
  "model": "zombie_ww_a.glb", "lod": "zombie_ww_a.lod.glb", "far": "zombie_ww_a.far.glb",
  "height": 1.78, "builtHeight": 1.78,
  "rig": "mixamo",
  "kind": "zombie", "gear": {},
  "rootSpeeds": { "Zombie_Idle": 0, "Zombie_Shamble": 0.8, "Zombie_Run": 3.5, "Zombie_Lunge": 0, "Zombie_Attack": 0,
                  "Zombie_HitReact": 0, "Zombie_Death": 0, "Zombie_Crawl": 0.3 },
  "source": "..."
}
```
- No `animations` field (clips are embedded); no `hipScale` (that's for the makehuman rig).
- `builtHeight` = the model's real standing height in metres; `height` = wanted height (scale = height / builtHeight).
- `rootSpeeds`: metres per second each clip *would* travel at rate 1 (the in-place stride speed). 0 / absent = not speed-matched.
- `gear: {}`: no Fogline helmet/cap added (the model wears its own). `{"type": "shambler"}` would add the old torn-cloth kit.

**Turning them on:** set `"variants": ["zombie_ww_a", "zombie_ww_b", "zombie_ww_c"]` in `public/models/zombie_ww_roster.json`.
The unit test then fails unless all four files of each listed variant exist.

## Perf budget for a horde
`reference/perf-budget.json`: phone Medium, every view ≤ **480k triangles / 270 draws**. Live zombies: `maxAlive` 22
(fewer on phones); Massive Swarm's crowd is baked cards (one draw), so variant triangles only matter for the full zombies.
Headroom over the BEFORE worst view (along-left): **48k triangles, 23 draws**. A variant must therefore cost no more than the
rb_zombie it replaces per figure: ≤ 8k / 2.2k / 0.95k triangles per LOD and ≤ 3 draws at LOD0 (eyes/lashes extra only near).
Lighter LOD0 also lets `detailReach` (sqrt(28k / tris), max 2.5) keep full detail further out at the same cost. A 12k LOD0
would add ~4.5k × the near zombies (~6–8 in mid5/stand) ≈ 30–36k triangles: inside the headroom, but with little left.

## BEFORE baseline (Dec 14, branch with the roster empty = the old roster; same frame as main)
`npm run perf` (phone Medium 844×390, headless system Chrome via `FOGLINE_CHROME`, swiftshader, Playwright 1.63 borrowed
read-only from pickleball-motion): **passed**.

| view | tris | draws | | view | tris | draws |
|---|---|---|---|---|---|---|
| front | 388k | 190 | | ruin-out | 234k | 128 |
| along-left | 432k | 247 | | over-top | 322k | 163 |
| along-right | 413k | 244 | | burn | 400k | 213 |
| support | 287k | 187 | | coil | 401k | 217 |
| comm | 279k | 158 | | mid5 | 421k | 243 |
| hq | 205k | 127 | | stand | 424k | 231 |
| ruin | 325k | 192 | | stand-field | 264k | 137 |

`genre:perf` (Holdfast) not run: Holdfast doesn't load these. `reference/perf.json` was left as committed (the run
rewrote it; restored so this branch's diff stays code-only).

## Verification (phase 1)
- `npm run check`: ok. `npm test`: **138/138** test files (new: `rules/wwzombies.test.ts`, `engine/rigmap.test.ts`), with the
  assets missing (fallback path).
- Not run in a browser in phase 1 (no assets yet); the fallback path loads exactly the old ids through the same `loadCharacter`.

## Phase 2 test plan (when the assets land)
1. Asset check: four files per variant present; LOD0 has 1 skin × 62 joints, the 8 clips, 8 morphs; lod/far skins have the same
   joint order (compare `skins[0].joints` names) and no animations; triangles/sizes inside the budget above; json has `rig: "mixamo"`,
   `rootSpeeds` for Shamble/Run/Crawl.
2. List the variants in the roster; `npm run check && npm test` (the roster test checks the files exist).
3. Headless (`tools/shots/rifleman.cjs` pattern, system Chrome, desktop + phone): `?mode=hold`, Last Stand, Massive Swarm,
   `?mode=blight`, `?` → 0 console errors; scene traversal finds `zombie_ww_*` roots; all three variants seen in one wave.
4. Clip check per state with `?debug` spawns: idle, shamble at 0.55/0.85 m/s (feet don't slide: compare root travel vs stride),
   fast/burning → Run, attack/lunge timing (blow 0.38 s into the swing; tune `LURCH.scratchSpeed` if `Zombie_Lunge`'s slam is
   elsewhere), hit react, death held, leg shot → `Zombie_Crawl` lying on the ground (not tipped twice).
5. Hits: headshot kills via the Neck→Head capsule; arm/leg capsules line up with the mesh (debug capsule draw), severing and
   stump caps, gore Off/Reduced, corpses sink, ragdoll on High (Mixamo bone axes: check the limp pose isn't twisted).
6. Massive Swarm cards baked from the variants look right (the card bake samples `Walk_Loop` → `Zombie_Shamble`).
7. `?oldzombies` and an emptied roster restore the old dead; delete one variant's glb → that slot is rb_zombie, one info line.
8. `npm run perf` AFTER vs the table above (no view over budget; worst-view delta noted); `npm run memcheck`; `npm run size`.

## Known gaps / risks
- Procedural layers (gait breathing on `spine_03`, flinch, hands, head loll, ragdoll) were written for the UE rig; most work in
  world space (`Body.aim/twist`), but local-axis tweaks (breathing `rotation.x`) may bend a Mixamo bone about a different axis.
  Check in phase 2; small amplitudes.
- Face morphs aren't driven yet. `LayToIdle` get-up isn't mapped (code tip-up is used).
