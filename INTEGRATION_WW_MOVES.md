# WW upgrade in Blighthold and Holdfast (Dec 15)

Fogline's character and map upgrade (the WW2 rifleman player, the WW2 dead, the terrain and map passes) carried over to
Blighthold (`?mode=blight`) and Holdfast (`?mode=holdfast`), each in its own era: the knight and the modern survivor keep
their bodies, the dead keep their clothes; what changes is how they all move, and the land round each map.

## Movement (`src/engine/wwmoves.ts`)
- **Retargeted clips:** `node tools/ww-moves/bake.mjs` turns the rifleman's 14 clips and the WW2 dead's 8 clips (Mixamo rig,
  in `ww2_rifleman.glb` / `zombie_ww_a.glb`) into clips for the UE / makehuman rig every Blighthold and Holdfast body uses:
  `public/models/ww_moves.glb` (skeleton + 22 clips, no mesh, 822 KB, loaded once per mode). Per bone: the source's
  rotation away from its own rest, applied after turning the target bone's rest direction onto the source's (so a T-pose
  and an A-pose rig agree); hip travel scaled by hip height. `Jump_Start` / `Jump_Land` are baked as `WW_Jump_*` (the old
  shared clips have those names). Re-run it whenever either source glb is re-exported.
- **Players** (`blight/hero.ts`, `eras/modern/survivor.ts`): `WwMover` runs the rifleman's own state machine
  (`riflemanstate.ts`, unchanged): speed-matched walk / jog / sprint, Stand/Crouch/Prone transition clips, crouch walk,
  prone crawl, get-up, jump start / air / land. Replaces the old strides and the hand-tipped `LowPose` (kept for the slide).
  Legs, hips and torso always come from the rifleman. Arms (`armLayer`): the survivor carrying a long gun uses the
  rifleman's carry (the gun IK still aims it); the knight keeps his sword guard standing and crouched, and his own arm
  swing walking; an unarmed or pistol survivor swings their arms as before. The arm swing is phase-locked to the new legs
  (offset found once per clip pair from the thigh tracks). Melee swings still play the old full-body clips.
- **The dead** (`blight/dead.ts`, `eras/modern/deadui.ts`): `deadAlias()` maps the old clip names to the WW2 dead's
  (`Walk_Loop` → `Zombie_Shamble`, `Death01` → `Zombie_Death`, ... the same table and speed matching as
  `game/rules/wwzombies.ts`, with `override` so the makehuman bodies' own clips are replaced). Crawlers and legless dead play
  the real `Zombie_Crawl` instead of being tipped over by code. Holdfast's far crowd cards bake from the new shamble.
- Engine: `loadCharacter({ moves })` adds the file's clips to a makehuman body; `ClipAlias.override`; `Body.setLocal`
  (a per-frame bone rotation, undone like aim / twist); gait phase sync knows the new clip names; `fitClips` caches per
  clip file (it keyed on the clip count before).
- **Switch:** `WW_MOVES.on`, or `?oldmoves` in the address: exactly the old motion (and the file isn't fetched).

## Map (`src/engine/fieldkit.ts`)
Fogline's terrain-pass kit (`fl_field.glb`, baked in Blender: shattered tall trees, broken fences, ruined brick farmhouses)
is now one shared loader; `game/terrain.ts` uses it (same props, same places). Merged per material: 4 draw calls a mode.
- Blighthold (`thornwick.ts`, `THORN.field`): blighted dead trees and broken fences across the fields outside the palisade
  (off the gate road, the marsh, the plague pit), five ruined farmsteads up on the hills. Shadows on High / Ultra.
- Holdfast (`eras/modern/fieldkit.ts`): dead trees and fences on the open edge between the town and the wood, six ruined
  farmhouses at the wood's edge facing the town (deeper in, the wood hides them). Off the roads out of town.
- Not carried over: the map pass 2 trench kit (wire coils, pickets, sandbag slumps, braces: WW1 only), and its haze,
  mist and puddle shaders (Blighthold already has its own height fog, mist and puddles from Steps 19-20; Holdfast its
  own mist and wet ground).

## Checks (this branch)
- `npm run check` ok; `npm test` 138/138; `npm run build` ok; `npm run size` ok.
- `node tools/ww-moves/check.cjs` (dev server on 47331, desktop, headless swiftshader): 0 errors in both modes. Clips seen
  on the knight: Idle_Combat, Walk_Forward, Run_Sprint, Stand_To_Crouch, Crouch_Idle, Crouch_Walk, Stand_To_Prone,
  Prone_Idle, Prone_Crawl, Prone_To_Stand, WW_Jump_Start, Jump_Air_Loop, WW_Jump_Land; the survivor the same set. The dead
  walk and crawl on the WW2 clips. With `&oldmoves`: the old clips only, 0 errors. Pictures: `reference/ww_moves/`.
- `tools/ww-moves/view.html` (dev): a body playing a retargeted clip beside the source character, for eyeballing a re-bake.
- Holdfast `genre:perf`: passed, every view (worst medium 333k / 121, low 161k / 95).
- Blighthold `tools/blight/playtest.cjs 40 phone medium`: 470k tris / 261 draws max, 0 errors (main: 454k / 257).
- Fogline `npm run perf`: along-left is over the 480k budget (489k), but `main` measures 507k there in the same run, so
  it is not from this branch (the refactor keeps the same props). `reference/perf.json` left as committed.
- Not checked: a real phone; the knight's arm layer during a mid-swing posture change; Blighthold's Close-up Bench.
