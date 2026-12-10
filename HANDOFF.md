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
