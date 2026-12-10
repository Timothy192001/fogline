# FOGLINE — Handoff

Phone-first WW1 trench zombie defence (Vite + TypeScript + Three.js 0.170), built from the Elemental
Bastions engine and the Character Forge kit. **Elemental Bastions is never modified** — Fogline only copies from it.

## How to run
```bash
npm install
npm run dev        # http://localhost:47330 (phone on same Wi-Fi: http://<computer-ip>:47330)
npm run check      # type-check
npm test           # node tests
npm run build      # static site in dist/ (upload dist/ to any host)
```
Screenshots for checking: `npm run build && npx vite preview --port 47330` then `node tools/shots/shot.cjs <name> [phone] [js]`.

## Status
- **Stage 0 — DONE.** `reference/STYLE_GUIDE.md`.
- **Stage 1 — DONE.** Engine extracted to `src/engine/` (see `src/engine/README.md`). Test field: walk, sprint, crouch, jump, step onto a 0.5 m ledge, blocked by a 1.4 m wall, phone stick + buttons, pause/settings menu.

- **Stage 2 — DONE.** 6 soldiers + 5 zombies (`recipes/*.json` -> `python3 tools/forge/forge.py recipes/*.json`
  -> `public/models/`). Test screen: open the game with `?lineup` (drag to turn; buttons: Walk/shamble, Run,
  Rifle ready, Detail high/low/far, Gore test).

### How characters are made (Stage 2)
- `tools/forge/` is a trimmed copy of Character Forge's builder (MakeHuman path only). It reads the big
  MakeHuman asset folder from Character Forge (not copied: ~800 MB) — set `FORGE_ASSETS=/path/to/character-forge/assets`
  or keep `character-forge` next to `fogline`.
- `tools/forge/trench.py` is new: repaints the clothes as wool uniform (folds from the garment's AO map, prints
  removed), puttees, mud, grime, stubble; zombies get grey-green dead skin, sunken eyes, milky eyes, wounds, blood,
  torn holes (skin shows only through the holes).
- Each character has 3 detail levels: full (~1 MB), `.lod.glb` (25% triangles, ~0.3 MB), `.far.glb` (8%, ~0.15 MB).
- Helmet / cap / scarf are made in code (`src/game/gear.ts`) and fixed to the head / neck bones.
- Gore groundwork (`src/game/limbs.ts`): 11 body parts on the one skeleton (head, torso, pelvis, upper arm,
  forearm, thigh, shin each side) with hit capsules; a limb comes off by shrinking its bone into the joint and
  showing a hidden stump cap (torn flesh + bone end). Chosen over separate meshes: no extra draw calls until a
  limb is actually lost, and it works on all three detail levels.
- Zombie poses are made in code on top of the shared clips (`src/game/poses.ts`): shamble (reaching arms, hunch,
  lolling head), crawl, and the soldier's rifle-ready stance.
- Known: the shared idle clip is a fighting stance (wide legs, fists); the soldiers will use the rifle pose in play.
  Instanced drawing for far zombies is planned in Stage 6 (the far LOD is already ~8% of the triangles).

## Stage 1 system inventory (Elemental Bastions)
| System | EB file(s) | Reusable? | In Fogline |
|---|---|---|---|
| Renderer setup, tone mapping, shadows, pixel ratio | game.ts, perf.ts | partly | `stage.ts` (new), `perf.ts` (copied) |
| Lighting, sky, fog | sky.ts, atmosphere.ts, backdrop.ts | partly | `sky.ts` (+trench preset), sky dome in `stage.ts` |
| Terrain / map building | terrain.ts, nature.ts, map-defs.ts, world.ts | partly (samurai maps) | new trench map in Stage 3 |
| Character loading (GLB, skeleton, mixer, LOD) | captain.ts, forge runtime character.ts | yes | `character.ts` |
| Movement | move.ts | yes | `move.ts` unchanged + `fps.ts` |
| Input (keys/mouse/touch/pad) | input.ts, gamepad.ts, touch-gesture.ts | partly | `input.ts` (rebuilt), `gamepad.ts` |
| Camera | camera.ts, feel.ts | partly (third-person) | `fps.ts` first-person camera |
| Audio | audio.ts, mix.ts, mixer.ts | partly | `mix.ts`/`mixer.ts` copied, `audio.ts` new |
| Settings / pause / quality presets | settings.ts, flow.ts, perf.ts | partly | `settings.ts`, `menu.ts`, `perf.ts` |
| Bot AI basics | brain.ts, sim.ts, squad.ts, bot-skill.ts | ideas only (samurai rules) | `steer.ts` |
| Elements, bending, combos, cores, bases, Conquest, towers, classes, storm, legion | many | no | not copied |
