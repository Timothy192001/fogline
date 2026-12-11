# BLIGHTHOLD: Medieval Zombie Mode for Fogline, Master Plan for Claude Code (130 steps + /goal)

Owner: Timothy Campbell. Written Dec 10, 2026 by Jarvis.
Repo: `Timothy192001/fogline` (private), branch `main`. Blighthold is a **new game mode inside Fogline**, picked from Fogline's title screen. It should feel almost like a different game: medieval, walled village at night, swords, axes, spears, bows and crossbows, the plague dead, and realistic close-up detail down to the fingernails.
Reference games: Kingdom Come: Deliverance II, The Witcher 3: Wild Hunt, Mount & Blade II: Bannerlord, Chivalry 2, A Plague Tale (Innocence / Requiem).
Plan files: this plan is `BLIGHTHOLD_MASTER_PLAN.md`; its tracker is `BLIGHTHOLD_PROGRESS.md` (not `PROGRESS.md`, which belongs to the Fogline plan).

Copy everything from here down to the end of the file into Claude Code, or put this file in the Fogline repo root as `BLIGHTHOLD_MASTER_PLAN.md` and tell Claude Code to read it.

---

## 0. How Timothy uses this plan

1. Open Claude Code in your **Fogline** folder on the Mac (the one with `HANDOFF.md`). Run `git pull` first so it has the newest code.
2. Paste this whole plan, then send this as the first message:
   > Save everything above as BLIGHTHOLD_MASTER_PLAN.md in this folder. Read it and HANDOFF.md, do Step 1 only, then stop and tell me what you did in 3 lines.
3. Check Step 1 looks right. Then switch Claude Code to **auto mode** (so it doesn't ask before every command) and paste the `/goal` line from **section 7** at the very end of this file. Claude Code will keep doing the next unfinished step, updating `BLIGHTHOLD_PROGRESS.md`, committing, and moving on until all 130 steps are done.
4. To check on it at any time, type `/goal` with nothing after it. To stop it, type `/goal clear`.
5. If you'd rather go one step at a time, skip `/goal` and just type **continue** after each step.
6. **Don't run this plan's `/goal` and the Fogline plan's `/goal` in the same chat.** If both run at once, use two separate Claude Code chats; this plan keeps its work in its own folders (rule 6) so they rarely collide. If you can, finish or pause one before starting the other.
7. When `BLIGHTHOLD_PROGRESS.md` says **NEEDS PHONE TEST**, try it on your phone: run `npm run dev`, open `http://<your-Mac's-IP>:47330/?mode=blight` on the phone (same Wi-Fi), and do what the line says.
8. Don't send Claude Code pictures from other games. This plan already says in words what to take from each one.

### 0b. Review notes (Dec 11, 2026; Claude Code, before Step 1)

The plan was checked against the real repo before work started. What changed and why:

- **Where it runs.** This plan is being worked in a Claude Code **cloud session** (a Linux container), not on the Mac. Character Forge is cloned read-only next to it (`FORGE_ASSETS=<clone>/assets`), so the forge steps can run. There is no real phone, and the headless browser draws with a software GPU: frame times there are only useful *compared with each other* (WW1 baseline vs Blighthold), never as real phone speed. Every feel/heat/readability judgement is a NEEDS PHONE TEST line. Pushes go to the `blighthold` branch (from Step 29, Tim's choice on Dec 11): a push to `main` deploys the live site through `pages.yml`, and Blighthold never deploys. `tools/blight/ship.sh` merges `origin/main` in before each push.
- **Facts corrected in section 1.** `FOGLINE_MASTER_PLAN.md` / `PROGRESS.md` do **not** exist in the repo, so none of its pieces (mode screen, save system, test runner, debug overlay, `npm run perf`) exist; this plan builds the small version of each it needs. `tools/shots/shot.cjs` named in HANDOFF is **not in the repo** either; Blighthold adds its own `tools/blight/shot.cjs`.
- **How the mode is loaded (Steps 4, 5, 7).** `Game` builds the whole trench and starts every WW1 download in its constructor at page load, so "stop the WW1 preload when Blighthold is chosen" can't be done cleanly. Instead `main.ts` reads `?mode=blight` **before** creating `Game` and, if set, never creates it: it does `import('./blight/mode')` instead. Choosing Blighthold on the title screen goes to `?mode=blight` (one page load), and leaving Blighthold always goes back to `?` (page load), on phone and desktop. That gives a clean WW1 game with zero Blighthold cost and a clean Blighthold with zero WW1 downloads. The in-place dispose path (`leaveBlight()`) is still built and is what `npm run memcheck` tests: entering and leaving Thornwick from Blighthold's own title card 5 times.
- **Step 10 stand-in weapon.** A revolver in a medieval mode reads wrong for 70 steps. Step 10 now gives a placeholder sword with one simple swing (hits the body-part capsules); Phase F replaces it with the real fighting system.
- **Step 17 probes.** Baking needs a WebGL renderer; it is done in the browser (at first entry, cached per tier), with an optional Playwright bake script, not by a plain Node script.
- **Steps 47, 121–123 assets.** ambientCG is not reachable from here; Poly Haven, opengameart.org and freesound.org are. Use those (CC0 only, credited) or make textures/sounds in code.
- **Step 116 / 107.** "Convert Fogline's squad / waves" means **copy** the logic into `src/blight/` (`watch.ts`, `rounds.ts`); `squad.ts` and `waves.ts` are never changed for Blighthold.
- **Honesty rule for looks.** Where a look target (4K hero textures, TAA, volumetric fog, Verlet cloth) can't be met within budget or in this browser, do the closest version, show the picture, and mark **DONE (PARTIAL)** with the reason; never claim a look that the picture doesn't show.
- **The player is a knight, the Watch are his or her company (added Dec 11 at Tim's request).** The player looks like a knight in armour and the Watch look like that knight's armed company, kitted to match. Steps 52, 55, 60 and 116 gain sub-steps for it (52.5, 55.3, 60.3, 116.4). Step 28's cast recipes are the bodies and faces underneath; the armour goes on through the Layered Kit in Phase D.
- **The `/goal` (section 7)** is for running on the Mac. In this cloud session the same loop is followed by hand: one step at a time, tracker updated, commit, push.

---

## 1. What Fogline is right now (Dec 10, 2026)

Read `HANDOFF.md` first. It is the source of truth and is far more detailed than this summary.

- **Game:** phone-first WW1 trench zombie wave defence. A 200 m British-style trench at night in grey-green fog, waves of dead soldiers out of no-man's-land, 24 AI riflemen, over-the-shoulder view (first person in Settings > View or `?fp`).
- **Tech:** Vite 6 + TypeScript 5.7 + Three.js 0.170, no physics engine, no framework, **no service worker / PWA today**. Engine in `src/engine/` (copied from Elemental Bastions, which must **never** be edited). Game code in `src/game/`. Characters come from `tools/forge/` (trimmed Character Forge, MakeHuman path; reads assets via `FORGE_ASSETS` or a `character-forge` folder next to `fogline`) using `recipes/*.json` into `public/models/`, 3 detail levels each (full ~1 MB, `.lod.glb` 25%, `.far.glb` 8%). Triangle budget per model in `tools/forge/tri-budget.json`, checked by `node tools/forge/tricount.mjs`.
- **Close-up detail already started:** `tools/forge/anatomy.py` paints fingers (nail plate, half-moon, cuticle, side folds, free edge, dirt under nails, joint creases), hands (tendons, veins, chapped knuckles, palm lines, calluses), wrists and neck into the baked skin texture and a height map that feeds the skin normal map; zombies get torn nails, split fingertips, flayed knuckles, slipping skin and a bite wound. `trench.py` and `kit.py` paint cloth, wool weave, linen, leather grain, mud and grime. Blighthold reuses and extends all of this.
- **Commands:** `npm run dev` (port 47330), `npm run check`, `npm test` (today only `src/engine/move.test.ts`), `npm run build`, `npm run package`. Screenshots: `npm run build && npx vite preview --port 47330`, then `node tools/shots/shot.cjs <name> [phone] [js]`. Character close-ups: `tools/forge/lineup-shot.cjs`.
- **Systems Blighthold can reuse:** movement (`fps.ts`, ladders, step-ups, foot planting), third-person camera (`third.ts`), first-person arms (`viewmodel.ts` FpArms), per-limb health and severing (`limbs.ts`), gore and blood, zombie poses (`poses.ts`), waves (`waves.ts`), squad AI (`squad.ts`), pick-ups and use prompts (`pickups.ts`), impacts and debris, corpses baking (`corpses.ts`), fires and lantern light (`fires.ts`), fog, rain and flares (`atmosphere.ts`), post effects (`post.ts`), sky presets (`sky.ts`), sound (`audio.ts`, `sfx.ts`, `soundscape.ts`), merged and LOD'd props (`field.ts`, `weathered()` shader).
- **Size today:** first load before Play is about 19–21 MB (models ~18 MB, audio ~2 MB), everything loaded up front by `game.ts` (`loads`). Phone Medium busiest view about 450–490k triangles and 230–265 draw calls.
- **Push rule (HANDOFF "Three chats working at once"):** small commits; before every push `git pull --rebase origin main`, then `npm run check && npm test && npm run build`, then `git push origin main`. Each chat stays in its own files.
- **The Fogline master plan** (`FOGLINE_MASTER_PLAN.md` + `PROGRESS.md`) may also be running. It adds a mode screen, a save system, a test runner, a debug overlay and `npm run perf` in its Steps 3–8. This plan **reuses those if they exist** and builds the smallest version of each if they don't.

## 2. Target look and feel (what we take from each reference game)

Blighthold keeps its own identity: **a walled English-style village in a late-medieval winter, at night, in river fog, lit by torches, braziers and a beacon; the plague dead come out of the fields and the marsh.** We borrow **systems and look only**. Never copy names, logos, characters, maps, art, sounds, music, UI layouts, heraldry or text from any game. Every asset stays original or CC0 and goes in `CREDITS.md`.

| From | Take this | Blighthold version |
|---|---|---|
| **Kingdom Come: Deliverance II** (6M+ sold by June 2026; the realism benchmark) | Grounded, historically real look; natural, soft bounce light (it uses voxel cone-traced global illumination, so interiors and under-roof spots darken and pick up colour from nearby surfaces); very little post-processing; dense, real-feeling villages and forest edges; layered clothing and armour (linen under gambeson under mail under plate, each its own piece); dirt, blood and wet that build up on you and your clothes and stay until washed; weapons that dull and need a grindstone; heavy, deliberate directional melee with stamina; true-to-period weapons and materials. | Baked light probes + AO + a bounce colour trick for "GI-looking" light on all tiers; restrained grade; the village of **Thornwick**; the **Layered Kit** system; dirt / blood / wet layers on characters and weapons; edge wear and the **Grindstone**; directional strikes with stamina. |
| **The Witcher 3: Wild Hunt** (best-selling medieval game on Steam) | Moody, painterly-but-real night lighting with strong moonlight and warm fire pools; weather that changes the whole mood (rain, mist, wind in trees); swamp and plague-village atmosphere; different monster types needing different answers (oils, signs); readable close-up faces in talk scenes. | Moon + fire light design, wind and rain that move cloth and foliage, the marsh edge, **Blade Oils** (anti-rot, anti-armour, fire) that change how weapons hurt each zombie type, close-up "Speak" shots with the survivors. |
| **Mount & Blade II: Bannerlord** (~6.6M sold) | Castle sieges: walls with a wall-walk, gatehouse, ladders and siege towers, boiling oil, archers on the walls; formations and troop orders; shields that block arrows and break; mounted fighting feel (optional); troop upgrade trees. | Defence of Thornwick's palisade and the Old Keep's curtain wall; the dead raise **corpse ramps** and bring ladders' worth of bodies to the walls; the **Watch** (militia archers, spearmen, crossbowmen) with simple orders (Hold, Follow, Fall Back to the Keep); boiling pitch; breakable shields; Watch upgrades. |
| **Chivalry 2** (~3M sold) | Big, loud, chaotic melee with clear weapon arcs; slash / overhead / stab directions; weapons with real reach and weight; kicks and shoves; throwing anything you hold; limbs and heads coming off; objective-driven castle defence with stages (outer wall → inner gate → keep). | Slash / overhead / thrust on all weapons, kick, throw-weapon, fast dismemberment through the existing `limbs.ts`, and **staged defence**: palisade → village → Old Keep, with stages unlocked by the dead, not by you. |
| **A Plague Tale: Innocence / Requiem** | Plague-era France made beautiful and horrible at once; huge seas of creatures that respond to light; light and fire as your main defence; detailed mud, straw, cloth and skin up close; quiet tension between swarms. | **Light matters**: torches, braziers and the beacon push the dead back or slow them; fire-pots and burning pitch; drifting hordes that pour through gaps; close-up mud, straw and cloth. |

Also looked at and used only for small ideas: Mordhau and Half Sword (physics-heavy medieval melee: weight and edge alignment), Elden Ring / Dark Souls (stamina-based melee readability), For Honor (stance readability on screen).

**Realism target (honest):** a browser on WebGL2 can't do ray tracing, true subsurface scattering, strand hair or film-quality cloth simulation. What it can do well: physically based materials with high-resolution colour / normal / roughness / AO maps, detail normal maps for close-ups, baked lighting with light probes, good shadows, careful tone mapping, hair cards, and a few simulated cloth pieces. Target: **on desktop Ultra, at arm's length, the player can see skin pores and fine wrinkles, the shine and half-moon of a fingernail, dirt under the nails, stubble, eyelashes, wet eyes, fabric weave, stitching, individual mail rings at 1 m, hammer marks and rust pitting on plate, and wood grain.** On phone, the same detail is baked into textures so it reads at gameplay distance, inside the phone budget.

## 3. Rules for Claude Code (read every time)

1. **One step at a time, in order.** Find the first step in `BLIGHTHOLD_PROGRESS.md` that isn't finished. Do all of its sub-steps. Run its checks. Then update `BLIGHTHOLD_PROGRESS.md` and move on (or stop, if Timothy isn't using `/goal`).
2. **Never break Fogline.** After every step, Fogline's WW1 game (and any mode the Fogline plan has added, such as Hold the Line and Last Stand) must load, play and look exactly as before. Blighthold must also stay playable once Step 10 is done.
3. **Checks before marking a step finished:** `npm run check` exits 0, `npm test` exits 0, `npm run build` exits 0, `npm run size` exits 0 (from Step 6), and the step's **Done when** items are true. Paste the last lines of each command's output in your reply so they're in the transcript.
4. **Budgets:**
   - **Phone Medium** (both modes): at or under about **480k triangles and 270 draw calls** in the busiest view, game code under about **13 ms per frame** on the test machine, estimated GPU memory (textures + geometry + render targets) under **350 MB** in Blighthold.
   - **Desktop High:** under about **1.5M triangles, 600 draw calls**, GPU memory under **900 MB**. **Ultra:** under about **3M triangles, 900 draw calls**, GPU memory under **1.6 GB**. Ultra is opt-in, never the default on a phone.
   - **Download:** the WW1 game's first load must not grow by more than 0.3 MB because of Blighthold. Blighthold's own first play on phone tiers stays under **35 MB**; High/Ultra texture sets stream in after the player can already play.
   - **Texture size caps:** phone tiers 1024 px max (2048 only for the player's hands and face), High 2048, Ultra 4096 only for the "hero" set (player hands, player face, the weapon in hand). Everything else 2048 max on Ultra.
5. **Size and crash safety (the most important rule for this mode):**
   - All Blighthold code lives in `src/blight/` and is loaded only through one dynamic `import('./blight/mode')` call, so it builds into its own chunk and the WW1 game's startup bundle doesn't grow.
   - All Blighthold assets live under `public/blight/` (`models/`, `textures/`, `audio/`) and load only when Blighthold is chosen.
   - Leaving Blighthold disposes every geometry, material, texture, render target, audio buffer and event listener it made. On phones, leaving Blighthold reloads the page into the title screen (the surest way to free memory); on desktop it uses the dispose path. Entering and leaving 5 times must return memory to within 10% of where it started.
   - Detail comes from textures, normal maps and LOD, not huge meshes. Compressed GPU textures (KTX2 / Basis) where they work; WebP / JPEG fallback otherwise.
   - If a service worker or offline cache is ever added (by the Fogline plan or later), Blighthold assets are **not** precached in the install; they are cached on first play of the mode only.
6. **Lanes:** Blighthold's own files are `src/blight/**`, `public/blight/**`, `tools/blight/**`, `recipes/blight/**`, `BLIGHTHOLD_*.md` and `reference/blight/**`. Changes to shared Fogline files (`game.ts`, `title`/mode screen, `src/engine/*`, `tools/forge/*`) are kept as small as possible, keep WW1 behaviour identical (default parameters, opt-in flags), are flagged in the commit message, and are noted in HANDOFF. If another Claude Code chat is working in this repo, stay inside these lanes and follow HANDOFF's "Three chats working at once".
7. **Commit after each step** with the message `Blighthold Step N: <title>`. Then follow the repo's push rule: `git pull --rebase origin main`, then `npm run check && npm test && npm run build`, then `git push origin main`. If a rebase conflicts in a file another chat owns, keep their version and redo your change on top.
8. **Never touch** the Elemental Bastions or Character Forge repos (copy from them only). **Never deploy** (no Netlify, itch.io or CrazyGames uploads). No ads, no analytics.
9. **New tuning numbers** go in a table at the top of the file that uses them (`BLADES`, `BOWS`, `STAMINA`, `DEAD`, `TIERS`, ...), listed in HANDOFF's "Things Tim can change easily".
10. **New logic that has no picture** (damage types, stamina, silver, loot, wear, memory accounting, save data) gets a small `*.test.ts` next to it, run by `npm test`.
11. **Pictures prove looks.** Every look step saves before / after screenshots to `reference/blight/<step>/` with the same camera spot, and the close-up steps also save a macro shot from the **Close-up Bench** (Step 9). Describe what changed in one line per picture.
12. **Phone-only checks:** if something can only be judged on a real phone or by playing (feel, readability, fun, heat, memory crash), mark the step **NEEDS PHONE TEST** with one line telling Timothy exactly what to try. That counts as finished for the goal, as long as all automated checks passed.
13. **If a step is impossible as written** (a website it needs is blocked, a browser feature is missing), do the closest honest version, write what was skipped and why, mark it **DONE (PARTIAL)**, and continue. Don't loop on the same failure more than 3 times.
14. **Plain English in reports.** After each step, 3 lines for Timothy: what changed, how to try it, anything he should decide.
15. **Keep HANDOFF.md current:** a "Blighthold" section with each new system (file, what it does, tuning table, hooks).

### BLIGHTHOLD_PROGRESS.md format (create it in Step 1)

```
# Blighthold progress
Plan: BLIGHTHOLD_MASTER_PLAN.md
| Step | Title | Status | Commit | Note |
|---|---|---|---|---|
| 1 | Groundwork and baseline | DONE | abc1234 | WW1 baseline 471k tris / 258 draws / 20.4 MB |
| 2 | ... | TODO | | |
...
| 130 | Release candidate | TODO | | |
Done: 1/130
```

Status is one of: `TODO`, `IN PROGRESS`, `DONE`, `DONE (PARTIAL)`, `NEEDS PHONE TEST`. Keep the `Done: N/130` line correct (count everything that isn't TODO or IN PROGRESS).

### Decisions Tim can change

- **Mode name:** "Blighthold" (village: Thornwick). Rename by search-and-replace in `src/blight/` strings and the mode card; file names can stay.
- **Same repo, `main` branch**, following Fogline's push rule. If Tim prefers, everything can run on a `blighthold` branch instead and merge at the end; tell Claude Code before Step 1.
- **Phones leave the mode by page reload** (safest for memory). Desktop uses in-place dispose.
- **Ultra tier** is desktop-only and off by default.
- **Gore** follows Fogline's Full / Reduced / Off setting.

## 4. Names used in this plan (all original)

- **Blighthold**: the mode. **Thornwick**: the walled village. **The Old Keep**: the stone tower and curtain wall at the village's heart. **The Beacon**: the fire tower that powers the night (the "power switch").
- **The Watch**: your AI militia (archers, crossbowmen, spearmen). **Survivors**: named villagers in the campaign.
- **Silver**: points earned for hits, kills, head blows, repairs, rescues. Spent on everything in Hold the Gate.
- **The Pedlar's Cart**: random weapon box. **Weapon racks**: fixed weapons on walls. **The Master Forge**: weapon upgrade. **The Grindstone**: sharpen and repair.
- **Hedge Brews** (perk drinks): Oxblood (more health), Quickhand (faster draw, reload and recovery), Second Breath (get up once), Hare's Foot (faster run), Mule's Back (carry more), Steady Eye (bow and crossbow sway).
- **Boons** (drops): Full Quiver, Double Silver, Keen Edge (one-hit kills), Fire Rain, Carpenter's Grace (repair all), Fury (no stamina cost).
- **Blade Oils**: Rot-bane (vs plague dead), Mail-biter (vs armoured dead), Pitch-oil (sets on fire).
- **The dead:** Shambler (peasant dead), Fevered (runner), Crawler, Shrieker (screams, calls others), Bloater (bursts into plague mist), Leaper (fast pouncer), Dead Knight (in rusted mail and plate, needs blunt or a thrust to the gaps), **The Barrow Lord** (boss).
- **The Grey Rot**: the infection. **Layered Kit**: the clothing / armour layer system. **Close-up Bench**: the macro inspection screen.
- **Hold the Gate**: round-based endless defence. **The Long Night**: a 7-night campaign.

## 5. Phases at a glance

| Phase | Steps | What it does |
|---|---|---|
| A. Mode shell, size and crash safety | 1–12 | Groundwork, mode card, lazy-loaded chunk, asset folders, size and memory checks, dispose on exit, quality tiers, Close-up Bench, first playable shell |
| B. Realistic light and image | 13–26 | Light units, tone mapping, moon and fire light, probes and baked GI look, shadows, fog, reflections, AA, post, texture pipeline |
| C. People up close: skin, hands, fingernails, faces | 27–46 | Forge for medieval bodies, skin shader, pores, hands and nails, first-person arms, eyes, teeth, hair, beards, expressions, sweat, dirt and blood layers |
| D. Clothes, armour and weapons as materials | 47–60 | Linen, wool, gambeson, leather, mail, plate, rust, cloth sheen and motion, Layered Kit, heraldry, weapon and shield materials |
| E. Thornwick: the world | 61–78 | Terrain, mud, walls, gatehouse, houses, thatch, church, smithy, Old Keep, fields and marsh, props, plants, weather, light sources |
| F. Movement and medieval fighting | 79–94 | Stamina, directional strikes, weight, damage types, block and shields, kick, stuck blades, grabs, bows, crossbows, spears, fire-pots, phone controls |
| G. The dead | 95–106 | Medieval zombie bodies, wounds by damage type, decay, the Dead Knight, specials, boss, hordes, light and noise, wall climbing |
| H. Hold the Gate and the Long Night | 107–120 | Waves, Silver, barricades, racks, Cart, Forge, Grindstone, Beacon, Brews, Boons, traps, the Watch, staged defence, campaign |
| I. Sound | 121–123 | Medieval soundscape, weapons, voices |
| J. Screens and HUD | 124–126 | Mode screens, HUD, photo mode |
| K. Speed, balance and release | 127–130 | Memory and perf pass, balance, docs, release candidate |

---

## 6. The 130 steps

Each step has sub-steps (N.1, N.2, ...) and a **Done when** list. Do the sub-steps in order.

### Phase A: Mode shell, size and crash safety (Steps 1–12)

**Step 1: Groundwork and baseline**
- 1.1 Read `HANDOFF.md` (all of it), `package.json`, `vite.config.ts`, `src/game/game.ts`, `src/game/waves.ts`, `src/game/hud.ts`, `src/game/combat.ts`, `src/engine/post.ts`, `src/engine/sky.ts`, `tools/forge/forge.py`, `tools/forge/anatomy.py` and `tools/forge/trench.py`, so you know how loading, the frame loop, waves, shooting, light and the character builder fit together.
- 1.2 Check whether the Fogline plan is running (`FOGLINE_MASTER_PLAN.md`, `PROGRESS.md`). Note in the Step 1 note which of its pieces exist already: mode screen / state machine (its Step 4), save system (Step 5), events (Step 6), debug overlay (Step 7), `npm run perf` (Step 8), test runner (Step 3).
- 1.3 Commit this plan as `BLIGHTHOLD_MASTER_PLAN.md` in the repo root if it isn't there yet, and create `BLIGHTHOLD_PROGRESS.md` (section 3 format) with all 130 steps as TODO.
- 1.4 Run `npm install`, `npm run check`, `npm test`, `npm run build`. Record the results.
- 1.5 Record the WW1 baseline (headless browser, phone-sized landscape view, Medium; software GPU, so ms are for comparison only): triangles, draw calls and ms per frame in the busiest view, the size of the JS entry chunk(s) in `dist/assets/`, and the total first-load download before Play. Save them in `reference/blight/baseline.json`.
- 1.6 Add the "Blighthold" section to HANDOFF with the lanes from rule 6.
- **Done when:** both tracker and plan are committed; the baseline numbers are saved; all commands exit 0; nothing in Fogline changed.

**Step 2: Test runner (reuse or add)**
- 2.1 If the Fogline plan's runner (`tools/run-tests.mjs`) exists, use it. If not, add it: it finds every `*.test.ts` under `src/` and runs each with `node --experimental-strip-types`, and `npm test` calls it. Keep `src/engine/move.test.ts` passing.
- 2.2 Add `src/blight/smoke.test.ts` (a trivial test) so the folder exists and is covered.
- **Done when:** `npm test` runs every test file, including the new one, and exits 0.

**Step 3: The mode card**
- 3.1 If a mode screen exists, add a **Blighthold** card to it (medieval title lettering made in CSS, a one-line pitch: "Hold Thornwick through the plague night"). If there's no mode screen yet, add the smallest one: Play opens a screen with **Fogline** (today's game, unchanged) and **Blighthold**.
- 3.2 Add `?mode=blight` to jump straight into Blighthold (for tests and screenshots). Whatever `?mode=` values exist stay working.
- 3.3 For now, choosing Blighthold shows a "Coming soon" panel and a Back button.
- **Done when:** the WW1 game starts exactly as before from the mode screen; the Blighthold card shows on phone portrait, phone landscape and desktop.

**Step 4: The lazy-loaded Blighthold chunk**
- 4.1 Create `src/blight/mode.ts` exporting `enterBlight(ctx)` and `leaveBlight()`. `ctx` carries what the mode may share from Fogline: the renderer, the canvas, audio context, settings and input.
- 4.2 The mode card sends the page to `?mode=blight`; `main.ts` sees it before `new Game` and calls `const m = await import('./blight/mode')` instead of building the WW1 game (see 0b). Nothing in the WW1 code imports from `src/blight/` statically (add a check: `tools/blight/no-static-import.mjs` fails if any file outside `src/blight/` has a static import of it).
- 4.3 Show a loading panel with a progress bar while the chunk and its first assets load; a Back button cancels.
- 4.4 Build and confirm `dist/assets/` has a separate `mode-*.js` (or similar) chunk and the WW1 entry chunk size is within 0.3 MB of the baseline.
- **Done when:** entering Blighthold loads a separate chunk (visible in the browser network tab and in the build output); the WW1 entry chunk didn't grow.

**Step 5: Split loading so each mode only downloads its own things**
- 5.1 Today `game.ts` loads the WW1 soldier, zombies, squad, audio and textures before Play (`loads`), from its constructor. With `?mode=blight`, `main.ts` never creates `Game`, so none of that starts (0b). The WW1 path is untouched, so its time-to-Play can't change.
- 5.2 Add `src/blight/assets.ts`: a manifest of every Blighthold file by tier (`low`, `medium`, `high`, `ultra`), with sizes, loaded through one loader that reports progress, retries a failed file twice, and can be cancelled.
- 5.3 Create the folders `public/blight/models/`, `public/blight/textures/`, `public/blight/audio/` with a `README.md` each (what goes there, size caps from rule 4).
- **Done when:** with `?mode=blight`, the network log shows no WW1 model or audio downloads; the WW1 game's time-to-Play is the same as the baseline (±10%).

**Step 6: Size check (`npm run size`)**
- 6.1 Add `tools/blight/size-check.mjs`: after a build, it measures the WW1 entry chunk(s), the Blighthold chunk, and the totals of `public/blight/**` per tier from the manifest, and compares them with rule 4's download caps and the baseline.
- 6.2 It also scans every texture in `public/blight/textures/` and fails if any is over its tier's pixel cap, and every model against a per-model triangle budget in `tools/blight/budget.json`.
- 6.3 Add `npm run size` (exit 1 on any breach) and print a short table.
- **Done when:** `npm run size` passes and prints sizes per tier.

**Step 7: Memory accounting and the dispose path**
- 7.1 Add `src/blight/memory.ts`: tracks everything Blighthold creates (geometries, materials, textures, render targets, audio buffers, DOM nodes, listeners, timers) through small helpers (`track(obj)`), and estimates GPU memory (texture width × height × bytes per pixel × 1.33 for mips, plus geometry buffers and render targets).
- 7.2 `leaveBlight()` disposes everything tracked, removes listeners and timers, stops audio, and clears the scene. `renderer.info.memory` must return to the values before entering (±10%).
- 7.3 Back to Fogline's title (on every device) saves and does `location.replace('?')`, so the page reloads clean. Inside Blighthold, leaving Thornwick for Blighthold's own title card uses the in-place dispose path.
- 7.4 `memory.test.ts`: the estimate math for a few texture formats.
- 7.5 Add `tools/blight/memory-cycle.cjs` (Playwright, like `tools/shots/`): enter Blighthold, play 20 s, leave; repeat 5 times; read `renderer.info.memory` and the estimate each time; write `reference/blight/memory.json`; fail if memory grows more than 10% from cycle 1 to cycle 5. Add `npm run memcheck`.
- **Done when:** `npm run memcheck` passes; the numbers are in the progress note.

**Step 8: Quality tiers for Blighthold**
- 8.1 Add `src/blight/tiers.ts` with a `TIERS` table: Low, Medium (phones), High (laptops), Ultra (desktop GPUs, opt-in). Each sets texture set, shadow map size and cascade count, number of shadow-casting lights, post passes, pixel ratio cap, LOD distances, max dead alive at once, particle counts, cloth simulation on/off and hair-card density.
- 8.2 Pick the starting tier from Fogline's existing graphics setting plus a quick GPU check (`WEBGL_debug_renderer_info` where allowed, max texture size, device memory). Phones never start above Medium; Ultra only appears on desktop.
- 8.3 A safety net: if frame time stays above 40 ms for 5 s, or a WebGL context loss happens, drop one tier, free the bigger textures, and show a small "Lowered graphics to keep the game smooth" note. Handle `webglcontextlost` / `webglcontextrestored` without a crash.
- **Done when:** every tier can be forced with `?tier=low|medium|high|ultra`; a forced context loss (`WEBGL_lose_context`) recovers to the title or the current tier without a blank screen.

**Step 9: The Close-up Bench**
- 9.1 Add `?bench` inside Blighthold: a dark studio with a neutral grey backdrop, a three-point light rig, a moonlight preset and a torch preset, and an orbit camera that can go as close as 3 cm.
- 9.2 It shows one item at a time: a person, a zombie, a hand (close on the fingernails), a face (close on one eye), a weapon, a shield, a piece of cloth or armour. Buttons step through them and through tiers.
- 9.3 `tools/blight/bench-shot.cjs <item> <view> <tier>` saves a picture; preset views: `full`, `bust`, `hand`, `nails`, `eye`, `mouth`, `fabric`, `edge`.
- **Done when:** bench pictures save for every view; used from now on by every look step.

**Step 10: First playable shell**
- 10.1 `enterBlight()` builds a placeholder village square (flat ground, a stone wall segment, a wooden gate, two torches, fog, night sky) using Fogline's engine pieces (`sky.ts` preset `blight`, `atmosphere.ts` fog, `fps.ts` movement, the third-person camera).
- 10.2 The player spawns as a placeholder villager with a placeholder sword (Fogline's player model is fine for now), can walk, run, crouch and jump, and pause, and go Back to title.
- 10.3 Five Fogline zombies shamble in; the placeholder sword has one simple swing (a short arc tested against the zombies' body-part capsules from `limbs.ts`, enough damage to kill in 3–4 hits). Phase F replaces it with the real fighting system.
- **Done when:** Blighthold is playable for 60 s on phone and desktop; Back to title then Fogline still works; `npm run memcheck` passes.

**Step 11: Look bible and reference spots**
- 11.1 Write `reference/blight/LOOK_BIBLE.md`: palette (cold blue-grey moonlight, warm orange fire, desaturated greens and browns, deep reds only for blood and a few dyed cloths), materials list, the realism target from section 2 in measurable terms (texels per cm at the Close-up Bench for hands, face, cloth, weapon), and what is out of scope (no ray tracing, no strand hair).
- 11.2 Add a list of camera spots (`src/blight/spots.ts`): gate view, wall-walk view, village square, smithy interior, church yard, marsh edge, Old Keep top. Screenshot tools can jump to any spot with `?spot=`.
- **Done when:** the bible exists; every spot can be shot by script.

**Step 12: Phase A check**
- 12.1 Run the full set: `npm run check`, `npm test`, `npm run build`, `npm run size`, `npm run memcheck`, and Fogline's `npm run perf` if it exists.
- 12.2 Play the WW1 game for one full wave and confirm nothing changed; take the same screenshots as Step 1 and compare.
- 12.3 Mark NEEDS PHONE TEST: "On your phone, open the mode screen, enter Blighthold, play 1 minute, go back, start Fogline, play 1 minute, then enter Blighthold again. It should never reload by itself or crash."
- **Done when:** all checks pass; WW1 pictures match the baseline.

### Phase B: Realistic light and image (Steps 13–26)

**Step 13: Physically based light units and colour pipeline**
- 13.1 In Blighthold's renderer setup, confirm sRGB output and a linear workflow, and set light intensities (Three 0.170 always uses physically based light units) in real-world-like units: moonlight ~0.1–0.3 lux-equivalent scaled by exposure, torch ~100–200 lm, brazier ~600 lm, beacon ~3000 lm.
- 13.2 All colour textures load as sRGB, all data maps (normal, roughness, AO, height) as linear. Add a check in `assets.ts` that sets this by the file name suffix (`_col`, `_nrm`, `_rgh`, `_ao`, `_h`, `_orm`).
- 13.3 Put the numbers in `LIGHTS` at the top of `src/blight/light.ts`.
- **Done when:** bench pictures of a grey card, skin and steel look correct (no washed-out normal maps, no over-dark colour).

**Step 14: Tone mapping and exposure (PICK)**
- 14.1 Render the gate spot and the bench face with ACES Filmic, AgX and Neutral (all in Three 0.170). Save the three pictures side by side in `reference/blight/14/`.
- 14.2 Pick the one that keeps fire highlights from going flat orange and keeps moonlit skin believable (likely AgX); write why in the note.
- 14.3 Add slow eye adaptation: exposure eases between the dark field and the firelit square over about 1.5 s (High/Ultra), fixed per spot on Low/Medium.
- **Done when:** one tone mapper is chosen with pictures as proof.

**Step 15: Moonlight, sky and stars**
- 15.1 `sky.ts` preset `blight`: a low winter moon behind the village so the dead walking toward the walls are rim-lit, a dark blue-black sky with a faint gradient, stars that fade in fog, slow cloud cover that dims the moon now and then.
- 15.2 Cool moon colour (about 4100 K tinted blue), very soft sky light, a darker ground bounce.
- **Done when:** the gate spot reads as night but the shapes of the field and the dead are readable on phone Medium.

**Step 16: Fire light that feels real**
- 16.1 Torches, braziers and the beacon get flicker from layered noise (slow sway + fast flicker), warm colour around 1900 K, and a tiny position wobble so shadows dance.
- 16.2 Only the 2–4 nearest fire lights (by tier) are real lights; the rest bake their glow into vertex colour or a light texture on nearby walls and ground (reuse the Fogline `fires.ts` approach).
- 16.3 Fire lights that are real cast shadows on High/Ultra only (one at a time on High, two on Ultra, cube or spot shadows).
- **Done when:** the village square shows warm moving light pools and dark gaps between them; phone Medium stays in budget.

**Step 17: Baked "GI look" with light probes (KCD II idea)**
- 17.1 Bake a grid of light probes (Three `LightProbeGenerator` from cube cameras) over the village at night with all fires on. Baking needs WebGL, so it runs in the browser (at first entry, cached per tier in `localStorage`); `tools/blight/bake-probes.cjs` (Playwright) can save the same data to `public/blight/light/probes.json` so phones skip the bake.
- 17.2 At runtime, characters and moving props take their ambient light from the nearest probes (blended), so a man under a thatched eave darkens and picks up warm bounce from a brazier.
- 17.3 Static buildings get baked AO in their textures (or vertex AO), darker under eaves, inside doorways and in corners.
- **Done when:** bench and square pictures show people darker under roofs and warmer near fires; cost under 0.3 ms per frame.

**Step 18: Shadows**
- 18.1 Moon shadows with cascaded shadow maps (Three `CSM` addon) on High/Ultra (3–4 cascades), one cascade on Medium, off on Low (blob shadows under characters instead).
- 18.2 Soft shadows (PCF soft on Medium/High, a wider filter on Ultra), bias tuned so no "peter-panning" under feet and no acne on walls.
- 18.3 Contact shadows for fingers on weapon grips and feet on the ground on Ultra (a short screen-space ray march or baked hand-grip AO on lower tiers).
- **Done when:** bench `hand` shot on Ultra shows the shadow of the fingers on the sword grip; no acne on the walls at any tier.

**Step 19: Fog you can feel**
- 19.1 Height fog (thick in the fields and marsh, thin on the wall-walk) plus distance fog, tuned per spot.
- 19.2 On High/Ultra, light shafts in fog: low-resolution ray-marched volumetric fog around the 2–4 real lights and the moon (half or quarter resolution, blurred, then upscaled); Medium uses cheap camera-facing glow sprites around fires (Fogline's fog sprite approach).
- 19.3 Fog thickens each wave, like Fogline.
- **Done when:** torch glow halos and moon shafts show on High; Medium has glow sprites; budgets hold.

**Step 20: Reflections and wet surfaces**
- 20.1 Local reflection probes (cube maps baked once) for the square, the smithy and the Old Keep, so steel and wet stone reflect fire, not the sky.
- 20.2 Puddles and wet mud use a lower roughness and a planar-ish trick (reflection probe + screen-space reflection on Ultra only).
- 20.3 Rain makes surfaces darker and shinier over 30 s; drying takes longer.
- **Done when:** a sword held near a brazier shows a warm streak; puddles shine in torchlight.

**Step 21: Anti-aliasing and sharpness**
- 21.1 Low: none (lower pixel ratio). Medium: SMAA or FXAA. High: MSAA 4x on the world target. Ultra: TAA (Three `TAARenderPass`) with a gentle sharpen so fine hair, mail rings and grass don't shimmer.
- 21.2 Mail, hair cards and grass get alpha-to-coverage (MSAA tiers) or hashed alpha (TAA) so they don't flicker.
- **Done when:** a slow camera pan across mail and hair shows no crawling on High and Ultra (record a 5 s clip or 10 frames).

**Step 22: Ambient occlusion and contact detail**
- 22.1 GTAO / SAO on High and Ultra, tuned small for contact detail (where fingers meet, under straps, between planks); off on phones (baked AO only).
- 22.2 AO only darkens ambient light, never direct fire light.
- **Done when:** bench `hand` and `fabric` show soft contact darkening on High; phone budget unchanged.

**Step 23: Post-processing discipline**
- 23.1 Keep post minimal (KCD II style): mild bloom only for fire and the beacon, a light vignette, fine film grain on High/Ultra, no lens flare, no heavy chromatic aberration.
- 23.2 Depth of field only in the Close-up Bench, "Speak" scenes and photo mode, never in play.
- 23.3 A colour grade per moment: night defence, dawn, inside the Keep.
- **Done when:** gameplay pictures look natural, not filtered; bloom never hides a zombie's silhouette.

**Step 24: Texture pipeline: compression and streaming**
- 24.1 Add `tools/blight/textures.mjs`: takes source maps from `tools/blight/src-textures/` (kept out of `public/`), resizes per tier, packs occlusion / roughness / metal into one `_orm` map, and writes KTX2 (Basis UASTC for normal maps, ETC1S for colour) using the `basisu` / `toktx` CLI if installed, or WebP/JPEG fallback if not (note which in HANDOFF).
- 24.2 Runtime uses `KTX2Loader` with the transcoder files copied into `public/blight/basis/`; if KTX2 isn't supported or fails, loads the fallback.
- 24.3 Higher-tier texture sets load after the player can already play (start Low/Medium, swap to High/Ultra sets in the background, freeing the smaller ones).
- **Done when:** `npm run size` shows the per-tier totals; GPU memory on phone Medium is at least 3x lower than with uncompressed textures (estimate in `memory.ts`).

**Step 25: Model pipeline: meshopt and LOD**
- 25.1 Compress Blighthold GLBs with meshopt (already a dev dependency) and load with `MeshoptDecoder`.
- 25.2 Every Blighthold model has at least 3 LODs (like Fogline's full / `.lod` / `.far`) plus a far impostor or baked crowd mesh for crowds; LOD distances per tier in `TIERS`.
- 25.3 Shared materials and atlases so props merge into few draw calls (reuse `field.ts` merging and `weathered()` ideas).
- **Done when:** a test model loads compressed, switches LOD without visible pops (dither fade on High/Ultra), and counts are within `budget.json`.

**Step 26: Light phase check**
- 26.1 Shoot every spot at every tier and the bench views; put them in `reference/blight/26/` with a contact sheet.
- 26.2 Run all checks plus `npm run memcheck`. Fix anything over budget.
- 26.3 Mark NEEDS PHONE TEST: "Enter Blighthold on your phone and walk from the gate to the square. Does the night look dark but readable, and do the torches flicker nicely?"
- **Done when:** all checks pass; pictures saved.

### Phase C: People up close: skin, hands, fingernails, faces (Steps 27–46)

All character work goes through Fogline's forge, extended for Blighthold. Blighthold recipes live in `recipes/blight/*.json` and output to `public/blight/models/`. Changes to shared forge files (`forge.py`, `anatomy.py`, `mh_body.py`, `trench.py`) must leave WW1 output byte-identical when rebuilt (check with a hash of each WW1 GLB before and after).

**Step 27: Forge setup for Blighthold**
- 27.1 Add `tools/forge/blight.py` (new file) with the medieval painters, and one opt-in flag in `forge.py` (`"style": "blight"` in a recipe) that routes to it. WW1 recipes don't set it, so they build as before.
- 27.2 Output folders and file names by tier: `<name>.glb` (full), `.lod.glb`, `.far.glb`, plus texture sets per tier (`_1k`, `_2k`, `_4k` for the hero).
- 27.3 Rebuild one WW1 recipe and confirm its GLB hash didn't change.
- **Done when:** a test Blighthold recipe builds; WW1 outputs are unchanged.

**Step 28: The cast list (recipes)**
- 28.1 Write recipes for the player (two looks: a man and a woman, picked in Settings), 8 Watch members (archers, crossbowmen, spearmen, varied ages, builds and faces), 6 survivors for the Long Night (smith, healer, village elder, farmer, carpenter, tanner; all adults), and 8 dead (Shambler ×3 body types, Fevered, Crawler, Shrieker, Bloater, Leaper; Dead Knight and Barrow Lord come in Phase G).
- 28.2 Each recipe sets age, build, skin tone, hair, beard, scars and missing teeth, so no two people look alike.
- 28.3 Triangle budgets in `tools/blight/budget.json`: player full 45k, Watch 30k, dead 30k; `.lod` 25%, `.far` 8% (same rule as Fogline).
- **Done when:** all recipes build within budget; a lineup picture shows 22 distinct people.

**Step 29: Skin texture density and the hero set**
- 29.1 The player gets a hero skin set: body 2048 px on High, face 4096 and hands 4096 on Ultra (separate texture regions or separate materials for face and hands so the rest of the body stays small).
- 29.2 Everyone else: 1024 px on Medium, 2048 on High/Ultra.
- 29.3 Measure texels per cm on the bench for face, hands and forearm and write them in the look bible (target Ultra: about 40+ texels per cm on the player's hands and face).
- **Done when:** the numbers are recorded; `npm run size` still passes.

**Step 30: Skin shader**
- 30.1 Add `src/blight/skin.ts`: a `MeshPhysicalMaterial` extended with `onBeforeCompile` for a cheap subsurface look: wrap diffuse, a red-shifted soft shadow edge (pre-integrated style lookup texture), and a thickness map so ears, nostrils and fingers glow red against a torch.
- 30.2 Two specular lobes (a broad soft one and a tight oily one) driven by a roughness map that is lower on the nose, forehead, lips and knuckles.
- 30.3 Phone tiers use a simplified version (wrap diffuse + one lobe) of the same material.
- **Done when:** bench `face` with a torch behind shows red-lit ear rims; the skin doesn't look like plastic or chalk.

**Step 31: Pores and micro detail**
- 31.1 Add tiling detail normal maps (`skin_detail_nrm`, 512 px, procedurally generated by `tools/blight/micro.py` or CC0): pores (tighter on the nose and cheeks, larger on the forehead), fine cross-hatch skin lines on the back of the hand, knuckle wrinkles.
- 31.2 Blend them over the baked normal map in `skin.ts` with a mask (pore map regions) and fade them out with distance so they cost nothing far away.
- 31.3 Medium uses a weaker detail map; Low skips it.
- **Done when:** bench `face` and `hand` on Ultra at 10 cm show pores and fine lines; at 2 m it looks the same as before.

**Step 32: Hands and fingernails, part 1: geometry and texture**
- 32.1 Check the MakeHuman hand mesh around the nails. If the nail plate is flat with the finger, add a thin raised nail plate in the forge (a few extra triangles per finger on the full model only, ~300 triangles per hand), shaped with a slight curve and a free edge that overhangs the fingertip.
- 32.2 Extend `anatomy.py` painting for Blighthold people: nail plate with lengthwise ridges, a half-moon, cuticle and side folds, white free edge, dirt packed under the nails (thicker on workers and the smith), chipped and uneven edges, hangnails on the Watch, a blackened nail on one or two people.
- 32.3 Knuckle creases, palm lines, calluses where a sword grip or bowstring sits (palm base, finger pads of the draw hand), small healed scars, rope burns.
- **Done when:** bench `nails` at 3 cm on Ultra shows a curved, raised nail with ridges, a half-moon, cuticle and dirt under the free edge.

**Step 33: Hands and fingernails, part 2: material**
- 33.1 Nails get their own material region: lower roughness than skin (a soft keratin shine), a slight translucent pink where the nail sits on skin and an opaque off-white free edge, a separate roughness map so dirt under the nail is matte.
- 33.2 Wet hands (rain, blood, water) lower roughness on hands and nails for 30 s.
- 33.3 Zombie nails: torn off to the raw bed, black and split, long and cracked (dead nail beds shrink back), with dried blood in the folds (from Fogline's zombie anatomy, made medieval: more soil, older rot).
- **Done when:** bench `nails` shows clear living vs dead difference, and shine changes with light angle.

**Step 34: First-person arms (the most-seen close-up)**
- 34.1 In first person, the player's arms and hands are on screen all the time. Give them their own high-detail view model: the hero hand texture, full nail geometry, forearm hair cards (Ultra), sleeves with the Layered Kit (Phase D).
- 34.2 Correct grips for each weapon family: sword (hammer grip, thumb along the guard optional), axe, spear (two hands), bow (draw hand three fingers under, bow hand loose), crossbow, shield (fist through the straps), torch.
- 34.3 Finger poses solve to the grip with small IK so fingers touch the grip, not float or sink (bench `hand` with each weapon).
- 34.4 Third person uses the same hand poses on the body.
- **Done when:** first person with each weapon shows fingers wrapped on the grip with no gaps or clipping.

**Step 35: Hands that live**
- 35.1 Small idle finger motion (tightening on the grip, a thumb shift), breath in the forearms, a slight tremble when stamina is low or health is low.
- 35.2 Blood, mud and soot build up on the hands as you fight (Step 44 layers), shown first on knuckles and nail folds.
- **Done when:** idle in first person looks alive; dirt builds up in a long fight.

**Step 36: Eyes**
- 36.1 Replace the forge eyes on Blighthold people with a layered eye: sclera with fine veins and a slightly warm edge, an iris with depth (parallax offset under the cornea), a dark limbal ring, a pupil that shrinks near fires and grows in dark, and a separate clear cornea layer with a sharp highlight.
- 36.2 A wet tear line along the lower lid, slight redness in the inner corner, and soft shadow from the upper lid onto the eyeball (a shadow mask).
- 36.3 Zombies: milky, clouded corneas, burst vessels, sunken lids, no pupil response.
- **Done when:** bench `eye` at 5 cm on Ultra shows iris depth, the highlight and the wet line; zombies read as dead at 10 m.

**Step 37: Eyelashes, brows and fine hair**
- 37.1 Eyelashes and eyebrows as small hair cards with alpha-to-coverage / hashed alpha, curved to the lid.
- 37.2 Peach fuzz on faces via a faint rim term (no geometry); forearm and hand hair cards on the hero hands (Ultra).
- **Done when:** lashes show at bench `eye`; no shimmering in a pan (Step 21 rule).

**Step 38: Teeth, tongue and mouth**
- 38.1 Teeth with varied yellowing, chips, gaps and plaque lines (period-true: no white teeth); gums and a tongue with a wet material; mouth interior darkened so open mouths don't glow.
- 38.2 Zombies: missing teeth, receded gums, black-red mouth, torn lips.
- **Done when:** bench `mouth` shows believable teeth; shouting zombies look right in play.

**Step 39: Hair, part 1: head hair cards**
- 39.1 Build hair as layered cards (base cap painted into the scalp, 3 layers of cards over it) for 8 hair styles: cropped, long tied back, braided, shaved with stubble, balding, coif-covered, wind-blown long, and women's styles under linen caps and veils.
- 39.2 Hair shader: anisotropic highlight along strands (Kajiya-Kay-style two shifted highlights), a darker root, depth sorting tricks (opaque inner cards, alpha-tested outer cards) so it renders in one pass on phones.
- 39.3 Phone tiers use fewer, thicker cards; far LOD uses the painted cap only.
- **Done when:** bench `bust` shows hair with strand highlights; phone counts stay inside the model budgets.

**Step 40: Hair, part 2: beards and stubble**
- 40.1 Stubble as a painted layer plus a short-hair detail normal; full beards as cards following the jaw.
- 40.2 Wet hair in rain: darker, clumped, shinier.
- 40.3 Zombies: patchy, matted hair with dirt and bald patches.
- **Done when:** beards and stubble look right at bench `bust`; rain makes hair wet.

**Step 41: Faces that move**
- 41.1 Reuse Fogline / Elemental Bastions face rig ideas (blinks, expressions) for Blighthold people: blink every 2–6 s, brows and jaw for effort when swinging, pain when hit, fear near the Barrow Lord.
- 41.2 Breathing: chest rise, nostrils, steam breath in the cold (a tiny particle puff from the mouth every breath on High/Ultra).
- **Done when:** idle faces blink and breathe; the steam breath shows in moonlight.

**Step 42: Scars, wounds and bruises (living)**
- 42.1 Painted healed scars per recipe; fresh wounds as decals or texture layers on the body when the player or Watch get hurt (cuts, scrapes, bruises turning darker over minutes).
- 42.2 Bandages appear on the wound spot after bandaging (Phase H).
- **Done when:** getting hurt on the left arm shows a wound on the left arm in third person.

**Step 43: Skin tone, age and weather realism**
- 43.1 Faces show winter: red-chapped cheeks and nose tip, cracked lips, wind-burn on the workers, paler skin on the elder; age lines that match each recipe's age.
- 43.2 Sweat sheen when stamina is low (roughness down on the forehead and upper lip).
- **Done when:** lineup shows clear age and weather differences; sweat appears after sprinting.

**Step 44: Dirt, blood, wet and soot layers (KCD II idea)**
- 44.1 Add `src/blight/grime.ts`: per-character layer masks (a small 256 px mask per character, stored in a texture atlas) for dirt, blood, wet and soot. Hits paint blood where they land; rolling and kneeling add mud on knees and back; fire adds soot on hands and face; rain adds wet everywhere.
- 44.2 The skin and clothing materials read the masks and change colour and roughness (wet blood shiny, dried blood dark and matte).
- 44.3 Layers fade only by washing at the well or a water trough (Phase H) or slowly at dawn in the campaign.
- 44.4 `grime.test.ts` for the mask paint math.
- **Done when:** after a fight the player is visibly bloody and muddy where hits and kneeling happened; washing clears it.

**Step 45: The crowd and far people**
- 45.1 Far Watch members and far dead use the `.far` model with a single atlas material and no hair cards; very far crowds (30+ dead at the field edge) use a baked vertex-animation crowd like Elemental Bastions' `crowd.ts` approach (copied, never edited) or Fogline's corpses baking.
- 45.2 Make sure the LOD swap never pops on the player's own body or anyone within 8 m.
- **Done when:** 60 dead on screen stays inside the phone budget.

**Step 46: People phase check**
- 46.1 Bench pictures of every person at `full`, `bust`, `hand`, `nails`, `eye`, `mouth` on Medium and Ultra; contact sheet in `reference/blight/46/`.
- 46.2 Run all checks, `npm run size`, `npm run memcheck`, `node tools/forge/tricount.mjs`; confirm WW1 model hashes are unchanged.
- 46.3 Mark NEEDS PHONE TEST: "Open `?mode=blight&bench` on your phone, step to the hand and nails views. Do the nails look real? Does the phone stay cool after 2 minutes?"
- **Done when:** all checks pass; pictures saved.

### Phase D: Clothes, armour and weapons as materials (Steps 47–60)

**Step 47: Fabric library**
- 47.1 Build tiling material sets (colour, normal, roughness, AO; 512–1024 px tiles) for: coarse undyed linen, bleached linen, wool broadcloth, felted wool, quilted gambeson (diamond and vertical quilting), hessian/sacking, and a dyed wool in madder red, woad blue and walnut brown (period dyes).
- 47.2 Use Poly Haven CC0 scans (ambientCG is not reachable from the cloud session); otherwise generate with `tools/textures.py`-style code. Credit every file.
- **Done when:** bench `fabric` shows each fabric's weave at 10 cm on Ultra.

**Step 48: Cloth shading**
- 48.1 Cloth uses `MeshPhysicalMaterial` sheen (sheen colour and roughness per fabric) so wool has a soft fuzzy edge in moonlight and linen doesn't.
- 48.2 A fabric detail normal on top of the forge's baked folds; fade with distance.
- **Done when:** wool and linen look different under the same light.

**Step 49: Leather**
- 49.1 Leather set: vegetable-tanned (warm brown, polished where it rubs), rawhide (stiff, translucent edges), worn black leather; stitching as a normal + colour line along seams; edges darker and burnished; cracks where it bends.
- 49.2 Belts, boots (turnshoes and ankle boots), gloves, straps, scabbards, quivers and pouches all use it.
- **Done when:** bench `fabric` with leather shows stitching and worn shine.

**Step 50: Mail (chainmail)**
- 50.1 Mail is drawn with textures, not ring geometry: a riveted-ring normal map, an alpha/opacity mask so cloth shows through the rings, a ring-scale roughness map (bright ring tops, dark gaps), using alpha-to-coverage or hashed alpha.
- 50.2 Ring size about 8–10 mm real scale; the ring pattern must not stretch (use a mesh UV set made for mail, or tri-planar on the torso).
- 50.3 Rust in the gaps, polish on the rings' tops; on Ultra the rings read individually at 1 m.
- **Done when:** bench `fabric` mail at 1 m on Ultra shows individual rings; at 10 m no shimmer.

**Step 51: Plate and steel**
- 51.1 Plate set: forged steel with faint hammer marks (normal), uneven polish (roughness), file marks on edges, rivets with domed heads, leather strap pieces.
- 51.2 Rust stages (light orange bloom, deep pitting, flaking) as masks; the Dead Knight gets heavy rust, the Watch gets light rust.
- **Done when:** bench `edge` on a breastplate shows hammer marks and pitting; it reflects the torch probe.

**Step 52: The Layered Kit (KCD II idea)**
- 52.1 Add `src/blight/kit.ts`: clothing and armour slots in layers: under (linen shirt, braies), body (tunic, gambeson), armour (mail shirt, coat of plates, breastplate), over (surcoat, cloak), head (coif, hood, kettle hat, bascinet), hands (gloves, gauntlets), legs (hose, chausses), feet.
- 52.2 Each piece is a separate skinned mesh built for the forge body (shrink-wrapped with a small offset per layer so layers never poke through), hiding body triangles under it.
- 52.3 Each piece has a protection value per damage type (cut, blunt, pierce) and a noise and stamina cost (feeds Phase F).
- 52.4 `kit.test.ts`: protection sums and slot rules.
- 52.5 Loadouts in `kit.ts`: **Knight** for the player: linen → gambeson → mail shirt → coat of plates (or breastplate) → surcoat in the Thornwick livery, with a bascinet (visor up so the face shows over the shoulder), mail coif, gauntlets, chausses and sabatons. Both player looks (man and woman) wear it. **Watch** for the teammates, lighter and varied by role: archers in gambeson, kettle hat and livery tabard; crossbowmen in gambeson with a mail shirt and kettle hat; spearmen in mail, a coat of plates and a bascinet or kettle hat; the captain closest to the knight. Every loadout has the same livery colours, so the company reads as one group at a glance.
- **Done when:** the player can wear linen → gambeson → mail → surcoat with no clipping in walk, run and swing, and the Knight and Watch loadouts go on the Step 28 cast with no clipping.

**Step 53: Cloth motion**
- 53.1 Cloaks, surcoat skirts, hoods and banners get a small Verlet cloth on High/Ultra (≤ 3 cloth pieces near the camera), wind from the weather, collision with legs as capsules.
- 53.2 Medium: bone-driven sway (spring bones on 2–3 bones per piece). Low: none.
- **Done when:** a cloak flows when running and in wind on High with under 1 ms cost.

**Step 54: Wear, tear and damage on kit**
- 54.1 Hits cut visible tears in cloth (mask), dent and scratch plate (decal), and break mail rings (alpha mask hole), saved per piece for the night.
- 54.2 Kit has durability; the Grindstone / healer repairs it (Phase H).
- **Done when:** a fight leaves visible damage where hits landed.

**Step 55: Heraldry and dyes (original only)**
- 55.1 Make an original Thornwick device (for example a black thorn branch on undyed linen with a red border) and 3 original Watch colours; no real-world or game heraldry.
- 55.2 Painted on shields, surcoats and the gate banner with wear and fading.
- 55.3 The knight's own arms: an original device of the player's choosing on the surcoat and shield (a few original charges and colours in Settings). The Watch wear the Thornwick livery with the knight's device as a small badge.
- **Done when:** the device appears on shields and banners and is credited as original; the knight and the Watch read as one company in a lineup.

**Step 56: Sword and blade materials**
- 56.1 Model the medieval weapon set at real sizes: arming sword (~90 cm), falchion, longsword (~120 cm), messer-style long knife, dagger (rondel-style).
- 56.2 Blade material: a polished bevel / edge band (lower roughness, brighter), a satin flat, a fuller with darker polish, small nicks along the edge (normal), fingerprints and grease smudges (roughness) near the guard on Ultra.
- 56.3 Grip: leather or cord wrap with stitching, a steel pommel with wear on its high points.
- **Done when:** bench `edge` shows the bevel line and nicks; the blade reflects fire.

**Step 57: Axes, maces and polearms**
- 57.1 Bearded axe, woodsman's axe, flanged mace, war hammer, spear (ash shaft, leaf head), bill/halberd-like polearm, a pitchfork and a flail-less threshing tool for peasants.
- 57.2 Wood material: real grain following the shaft, darker where hands hold it, cracks, iron bands, oiled shine.
- **Done when:** bench `edge` shows grain direction correct on every haft.

**Step 58: Bows, crossbows and arrows**
- 58.1 Self bow (yew-look with sapwood belly), longbow, hunting bow; a windlass/goat's-foot style crossbow with a wooden tiller and steel prod; arrows with fletching cards, nocks, bodkin and broadhead points; quivers.
- 58.2 Bowstrings are thin lines that bend correctly at full draw (bones on the bow limbs).
- **Done when:** a drawn bow bends and the string follows the nock.

**Step 59: Shields, torches and tools**
- 59.1 Round shield, heater shield, a pavise for the walls; painted wood with rawhide edges, iron boss, straps; damage states (cracked, split, arrows stuck in it).
- 59.2 Torches with pitch-soaked rag heads (flames from Fogline's fire system), lanterns, a hammer and nails for repairs, buckets.
- **Done when:** a shield shows arrows stuck and cracks after hits.

**Step 60: Materials phase check**
- 60.1 Bench every material and weapon on Medium and Ultra; contact sheet in `reference/blight/60/`.
- 60.2 All checks, size and memory; texture caps hold.
- 60.3 A company lineup: the knight (both looks) and all 8 Watch members in their loadouts, front and back, Medium and Ultra, in `reference/blight/60/company.jpg`. A full armour set stays within its model budget (player 45k triangles, Watch 30k), and phone Medium stays within its scene budget with the knight and the Watch on screen.
- **Done when:** all checks pass; pictures saved.

### Phase E: Thornwick: the world (Steps 61–78)

The village sits on a low rise above a river marsh. Layout from outside in: open fields with stubble and frost → a ditch with sharpened stakes → a timber **palisade** with a gate → the village (houses, square, well, smithy, church yard) → the stone **Old Keep** (curtain wall, gatehouse, tower with **the Beacon** on top). The marsh and a plague pit lie to the north, a forest edge to the west. About 220 m × 180 m playable, far hills and fog beyond.

**Step 61: Layout and blockout**
- 61.1 Write `reference/blight/THORNWICK.md` with a top-down plan picture (made in code or SVG): every building, wall, gate, path, spawn field and defence point, with sizes in metres.
- 61.2 Block it out in `src/blight/map/blockout.ts` with grey boxes at real scale (door 1.9 m, wall-walk 1.2 m wide, palisade 3.5 m, curtain wall 8 m, keep tower 18 m).
- 61.3 Walk it in third and first person: all paths, ladders and stairs reachable; jump-up spots match Fogline movement limits.
- **Done when:** the whole blockout is walkable and the plan picture matches.

**Step 62: Terrain and ground**
- 62.1 Height-mapped terrain (rise, ditch, marsh dip, road ruts) in chunks with LOD (reuse Fogline's near/far ground approach).
- 62.2 Ground materials blended by a splat map: frozen mud, wet mud, trampled straw, cobbles in the square, grass stubble, frost, marsh water edges; tri-planar on steep bits.
- 62.3 A detail normal for mud at close range; height-blend so stones sit up out of mud, not flat over it.
- **Done when:** ground at 1 m on Ultra shows mud ridges and stones; budgets hold.

**Step 63: Mud, puddles, footprints and ruts**
- 63.1 Reuse Fogline's mud and footprint ideas: footprints and drag marks from the player, the Watch and the dead; cart ruts with standing water.
- 63.2 Puddles with ripples in rain and reflections from Step 20.
- **Done when:** walking leaves prints that fade after 60 s; puddles ripple in rain.

**Step 64: The palisade, ditch and stakes**
- 64.1 Split logs with bark, axe-cut points, lashing rope, a walkway on the inside, gaps patched with planks; stakes in the ditch angled out.
- 64.2 Breakable sections (Phase H) built as segments with intact / damaged / broken states.
- **Done when:** the palisade reads as rough timber at 1 m; broken states swap in.

**Step 65: The gate and gatehouse**
- 65.1 Outer gate: heavy plank doors with iron straps and a bar; the Old Keep gatehouse: stone with a portcullis (oak grid with iron points), murder holes, and a winch.
- 65.2 Gates and portcullis can open, close and be broken (states).
- **Done when:** gates open and close smoothly and block movement when closed.

**Step 66: Stone: curtain wall and Old Keep**
- 66.1 Stone set: coursed rubble and dressed limestone quoins, lime mortar recessed between stones (height-blended), damp dark lower courses, moss and lichen on the north faces, soot above torch brackets.
- 66.2 Wall-walk with crenellations, arrow slits, stairs, a tower door, a roof hoard (timber gallery) on one wall section.
- 66.3 Modular pieces merged per chunk (few draw calls), LOD to simpler shapes past 40 m.
- **Done when:** the wall at 1 m shows recessed mortar and stone texture; draw calls within budget.

**Step 67: Houses: timber frame and wattle**
- 67.1 Six house types: timber-framed with wattle-and-daub panels (lime-washed, cracked, showing wattle where daub fell), a longhouse, a cruck barn, a two-storey merchant house, a mean cottage, a tannery shed.
- 67.2 Wooden beams with adze marks, pegs, weathering at the bottom; doors and shutters that open.
- 67.3 Kit-bashed from shared parts with one atlas so the village is a handful of draw calls per chunk.
- **Done when:** the square looks like a lived village; budget holds.

**Step 68: Roofs: thatch, shingle and slate**
- 68.1 Thick thatch with a ridge and overhanging eaves (shell geometry + a straw normal + alpha-clipped edge fringe), moss and rot patches; wooden shingles on the church; stone slate on the Keep.
- 68.2 Frost and snow dusting on roofs (a top-facing mask) in the winter preset.
- **Done when:** thatch edges look like straw, not a flat slab.

**Step 69: Interiors you can see into**
- 69.1 Four enterable interiors: the smithy (forge glow, anvil, bellows, tools), the healer's house (herbs drying, pots), the church (simple nave, candles, benches), the Keep hall (table, hearth, weapons).
- 69.2 Interior lighting: a warm fire light + baked probes from Step 17; doors frame warm light spilling onto the street.
- **Done when:** each interior is lit and walkable; leaving it costs nothing (culled).

**Step 70: The smithy (an important place)**
- 70.1 A detailed forge: charcoal with glowing embers (emissive with flicker), a bellows that pumps, an anvil with a worn polished face, quench trough, hammers and tongs on racks, half-made blades.
- 70.2 This is where the Master Forge and Grindstone live (Phase H).
- **Done when:** bench-style picture of the smithy at night looks warm and detailed.

**Step 71: Church yard, graves and the plague pit**
- 71.1 Church yard with leaning wooden grave markers and a few stone ones, fresh graves with opened soil.
- 71.2 North of the wall: the plague pit (a trench with lime-whitened earth, shrouded bodies), a cart of the dead. This is a spawn area.
- **Done when:** both read clearly at night in moon and torchlight.

**Step 72: Fields, hedges and the forest edge**
- 72.1 Winter fields: stubble, frost, furrows, a scarecrow, haystacks, hedgerows with bare branches.
- 72.2 Forest edge: bare oaks and dark firs (new tree models, not the Fogline dead trees), with impostors past 60 m.
- 72.3 Grass and weeds as instanced cards near the player only, with wind.
- **Done when:** fields and forest read well from the wall-walk; far trees are impostors.

**Step 73: The marsh and river**
- 73.1 Dark water with a slow flow, reeds, mist pooling low, a broken jetty, a drowned cart.
- 73.2 Water uses Fogline / Elemental Bastions water ideas (copied): fresnel, reflection probe, ripples; cheap version on phones.
- **Done when:** the marsh is a mood spot with mist over the water.

**Step 74: Props and lived-in dressing**
- 74.1 Barrels, crates, sacks, carts, fences, wells, water troughs, firewood stacks, tools, baskets, hanging laundry, drying fish, chickens' coops (no animals needed), market stalls; all from shared atlases.
- 74.2 Signs of the plague: chalk marks on doors, boarded windows, abandoned bundles, candles in windows.
- **Done when:** the square and lanes look lived-in; props merged within budget.

**Step 75: Plants and frost**
- 75.1 Ivy on walls, nettles, brambles by fences, moss on stones, winter weeds.
- 75.2 Frost on surfaces facing the sky (a world-space up mask) that melts near fires.
- **Done when:** frost is visible on fences and fields but not near braziers.

**Step 76: Weather presets**
- 76.1 Three night presets: clear frost (sharp moon, stars), river fog (thick, low), sleet (rain + wet + wind). Dawn preset for the end of a night.
- 76.2 Wind moves cloth, flags, trees, grass, fire and fog together from one wind value.
- **Done when:** each preset can be forced with `?weather=` and looks distinct.

**Step 77: Light sources in the world**
- 77.1 Torch brackets along the walls, braziers at the gate and square, lanterns at doors, candles in windows and the church, the Beacon on the Keep.
- 77.2 Fire lights follow Step 16's real-vs-baked rule. Lights can be put out (by Bloaters' mist, rain on braziers) and relit (Phase G and H use this).
- **Done when:** lights can be turned off/on and the village looks right both ways.

**Step 78: World phase check**
- 78.1 Every spot, every tier, every weather; contact sheet in `reference/blight/78/`.
- 78.2 All checks, size, memory; phone Medium budget in the busiest view.
- 78.3 Mark NEEDS PHONE TEST: "Walk from the gate to the Keep top on your phone. Any stutter, any place that looks broken or too dark?"
- **Done when:** all checks pass; pictures saved.

### Phase F: Movement and medieval fighting (Steps 79–94)

**Step 79: Stamina**
- 79.1 `src/blight/stamina.ts`: stamina 0–100 drained by sprinting, swings (by weapon weight), blocking hits, drawing and holding a bow, shoving; refills after 1 s of rest; armour weight lowers max stamina and refill speed (from the Layered Kit).
- 79.2 Low stamina: slower swings, weaker blocks (they break), bow shake, heavy breathing and steam breath.
- 79.3 Thin stamina bar under health that only shows when not full; `stamina.test.ts`.
- **Done when:** a full-armour player tires faster than a gambeson-only one.

**Step 80: Directional strikes (Chivalry 2 + KCD II idea)**
- 80.1 Three attack types for every melee weapon: slash (side to side), overhead, thrust; desktop: left click = slash (alternating sides), right click = overhead (or hold-drag direction), `Q` = thrust; controller: shoulder buttons; phone: tap = slash, swipe up = overhead, swipe forward/hold = thrust.
- 80.2 Each weapon has a windup, release, recovery and a combo window per attack in a `BLADES` table.
- 80.3 Third-person swings with arcs that follow the weapon's real reach; first person with the hero arms.
- **Done when:** all three attacks play for sword, axe, mace and spear in both views.

**Step 81: Weight and momentum**
- 81.1 Heavier weapons are slower to start and recover but carry through; light ones are quick but stop on bone.
- 81.2 Turning while swinging is limited (turn cap during release) so swings feel committed, but phone players get a gentle turn assist toward the target.
- 81.3 A short hit-stop (30–60 ms) and camera nudge on solid hits, scaled by weapon weight.
- **Done when:** sword vs axe vs mace feel clearly different (NEEDS PHONE TEST line).

**Step 82: Melee hit detection**
- 82.1 Trace the weapon's edge each frame (several points along the blade, swept between frames) against the dead's body-part capsules from `limbs.ts`.
- 82.2 Which part of the weapon hits matters: the edge cuts, the flat or haft bludgeons, the tip thrusts.
- 82.3 No double hits per swing on one body; can hit two bodies with a wide slash (falloff on the second).
- **Done when:** debug shows the swept traces and the hit parts; no misses through bodies at 30 fps.

**Step 83: Damage types and armour**
- 83.1 `src/blight/damage.ts`: cut, blunt, pierce, fire. Each body part has armour by damage type (from what the dead wear: rags, gambeson, mail, plate).
- 83.2 Cuts sever limbs easily on unarmoured dead, glance off mail; blunt breaks bones (a limb goes limp, the dead stumbles) and works through mail and plate; thrusts find gaps (face, armpit) and pierce mail.
- 83.3 `damage.test.ts` with a table of expected outcomes.
- **Done when:** tests pass; in play an axe takes arms off a Shambler but a mace is needed for a Dead Knight.

**Step 84: Wounds by damage type (looks)**
- 84.1 Extend Fogline gore for Blighthold: cuts leave clean deep gashes (decals and stump caps showing bone and muscle layers), blunt hits leave caved-in dents and splits, thrusts leave small deep holes; heads can be split, caved or taken off by damage type.
- 84.2 Blood on the weapon builds up along the edge and runs toward the guard; drips while held (KCD II idea).
- 84.3 All of it obeys Fogline's Gore setting (Full / Reduced / Off).
- **Done when:** each damage type leaves a different wound; Gore Off shows none.

**Step 85: Blocking and shields**
- 85.1 Block with a weapon (directional on desktop/controller, automatic toward the nearest attacker on phone) or with a shield (wider cover, stops arrows from the Watch's misses and thrown things).
- 85.2 Shields take damage and break (Step 59 states); a raised shield costs stamina per hit.
- 85.3 Shield bash pushes a zombie back.
- **Done when:** blocking stops a zombie swing; a shield breaks after enough hits.

**Step 86: Kick, shove and throw**
- 86.1 Kick (desktop `F`, phone a small KICK button): knocks a zombie back off a ladder or wall edge.
- 86.2 Throw the held weapon (hold Q / long-press): spins, can kill, must be picked up again.
- **Done when:** kicking a zombie off the wall-walk drops it outside; thrown axes stick in bodies.

**Step 87: Blades that get stuck**
- 87.1 Heavy cuts into a big body (Bloater, Dead Knight torso) can stick: a short yank animation frees it (tap attack again); mashing frees faster.
- 87.2 Stuck chance in `BLADES`; never sticks when stamina is full and the hit kills.
- **Done when:** an axe sticks in a Bloater now and then and pulls free.

**Step 88: Grabs and struggles**
- 88.1 Dead that reach you can grab (an arm, a shoulder): screen shakes, a struggle prompt (mash or swipe), a dagger finish if you have one.
- 88.2 Failing a struggle means a bite (big damage + Grey Rot chance, Phase H).
- **Done when:** grabs happen and can be broken on phone and desktop.

**Step 89: Dodge and footwork**
- 89.1 Short side-step / back-step dodge (double-tap direction on desktop, swipe on phone), costs stamina, brief invulnerability only to swings (not to grabs from behind).
- 89.2 Armour weight shortens the dodge.
- **Done when:** dodge works and feels lighter in less armour.

**Step 90: Bows**
- 90.1 Draw (hold), aim, release; holding full draw drains stamina and shakes the aim after 2 s; arrows have speed and drop (ballistic), and a short tracer only on Low for readability.
- 90.2 Arrows stick in bodies, walls and shields; they can be picked back up from the ground and from bodies (KCD II / Bannerlord feel).
- 90.3 Arrow types: bodkin (pierce, good vs mail), broadhead (cut, bleeding), fire arrow (lit from a brazier).
- **Done when:** a drawn bow hits a moving zombie at 30 m with a little lead; arrows can be gathered.

**Step 91: Crossbows**
- 91.1 Slow reload with a windlass or lever (animation in both views, can be interrupted), strong pierce, flat shot; the Watch's crossbowmen use them too.
- 91.2 Bolts pierce mail at under 20 m and stick deep (harder to pull back out than arrows); a spanned crossbow can be carried loaded but costs no stamina to hold, unlike a bow.
- **Done when:** reload takes 4–6 s and the bolt goes through a mailed Dead Knight at close range.

**Step 92: Spears, polearms and reach**
- 92.1 Spears thrust far and keep dead back from the wall's edge; polearms hook and pull dead off ladders.
- 92.2 Two-handed weapons block shields from being used.
- **Done when:** a spear holds a gap in the palisade against 3 Shamblers.

**Step 93: Fire-pots, pitch and torches as weapons**
- 93.1 Fire-pots (clay pots of pitch) thrown with an arc preview; break into a burning pool (Fogline fire system).
- 93.2 A torch can be held in the off hand (light + weak fire damage); the dead flinch from it (Phase G light rule).
- **Done when:** a fire-pot sets a group alight and lights the area.

**Step 94: Controls and fighting phase check**
- 94.1 Phone: no overlapping buttons at 360×640 and 430×932 in portrait and landscape; button set: attack (tap/swipe), block, kick, use, weapon swap, dodge by swipe.
- 94.2 Controller and remapping for every new action.
- 94.3 All checks. Mark NEEDS PHONE TEST: "Fight 10 dead on your phone with the sword, axe, spear and bow. Do swipes for overhead and thrust feel right?"
- **Done when:** screenshots at both phone sizes show no overlaps; checks pass.

### Phase G: The dead (Steps 95–106)

**Step 95: Medieval dead bodies and decay stages**
- 95.1 Extend the zombie painters in `tools/forge/blight.py`: three decay stages (fresh plague dead with buboes at neck and armpits and blackened fingertips; weeks dead with marbling, slippage and bloat; long dead with dried leathery skin pulled over bone, exposed teeth and bone at knuckles and shins).
- 95.2 Medieval rags: shrouds, peasant tunics, hoods; soil caked to the waist (they came out of the pit and the marsh); wet marsh dead have algae and swollen skin.
- 95.3 All built within budget with 3 LODs.
- **Done when:** bench lineup shows the three stages clearly; close-up `hand` and `nails` on the dead show the decay.

**Step 96: Movement and poses of the dead**
- 96.1 Reuse Fogline `poses.ts` shamble, reach, crawl and limp; add medieval variants: shroud-bound arms, dragging a broken leg, stooped plague walk.
- 96.2 Make sure feet plant on the uneven ground and stairs (Fogline foot planting).
- **Done when:** 20 dead crossing a field look varied, not marching in step.

**Step 97: The Dead Knight**
- 97.1 A big dead man in rusted mail and a dented great helm or bascinet, a broken sword or mace; slow, strong, armour per Step 83 (cuts glance, blunt and thrusts to the gaps work).
- 97.2 Armour pieces can be knocked off (helmet first), opening that body part.
- **Done when:** a Dead Knight takes many sword cuts but falls to a mace, a crossbow bolt or a thrust to the face.

**Step 98: Specials, part 1: Shrieker and Bloater**
- 98.1 Shrieker: a thin woman or man in a burial shroud whose scream calls the dead within 60 m and makes the Watch flinch; kill her first.
- 98.2 Bloater: swollen plague dead that bursts into a plague mist cloud (blocks sight, puts out torches and braziers in the cloud, damage over time, Grey Rot chance).
- **Done when:** both behave as written and show warning sounds before acting.

**Step 99: Specials, part 2: Fevered and Leaper**
- 99.1 Fevered: fast runners, the recently dead, sweating, wide-eyed; arrive in packs on later rounds.
- 99.2 Leaper: crawls up walls and leaps onto the wall-walk from below.
- **Done when:** Leapers reach the wall-walk without ladders; Fevered packs come on later rounds.

**Step 100: The Barrow Lord (boss)**
- 100.1 A huge figure stitched from many dead, wearing grave goods and a rusted crown-like circlet (original design), swinging a stone-headed maul, with dead clinging to it that drop off as it's hurt.
- 100.2 Three phases: walks to the gate and smashes it; climbs the curtain wall; at the keep, screams to raise a fresh wave from the church yard.
- 100.3 Weak spots: a split in its back armour and its head after the circlet falls.
- **Done when:** the boss fight can be won and lost; it appears every 10th round in Hold the Gate and on night 7 of the Long Night.

**Step 101: Hordes that pour (A Plague Tale idea)**
- 101.1 Dead move in drifting groups across the fields, merge, and pour through any gap: a broken palisade section or an open gate draws them like water.
- 101.2 Far hordes use the crowd renderer (Step 45) so 80–150 can be seen at the field edge on High (40 on Medium).
- **Done when:** breaking a palisade section visibly turns the horde toward it.

**Step 102: Light and noise (A Plague Tale idea)**
- 102.1 The dead hate bright fire: within a torch's or brazier's light radius they slow and flinch; the Beacon's light keeps them off the Keep for a while.
- 102.2 Noise draws them: combat, the gate winch, bells, shouting; quiet movement is quieter in soft boots and no armour.
- 102.3 Bloater mist puts lights out; the player relights them (Phase H).
- **Done when:** a braziered gate holds better than a dark one; debug shows light and noise radii.

**Step 103: Climbing walls and corpse ramps (Bannerlord siege idea)**
- 103.1 The dead climb the palisade (Fogline's parapet climb), and on the stone wall they pile up into corpse ramps at the wall's foot until the top ones can reach the walk.
- 103.2 Ramps are made from the dead bodies (Fogline corpse baking) and can be burned down with pitch.
- **Done when:** a corpse ramp forms after enough bodies and can be burned away.

**Step 104: Breaching gates and walls**
- 104.1 The dead batter gates and damaged palisade sections; health per section; breach effects (splinters, dust, a loud crack).
- 104.2 Staged defence (Chivalry 2 idea): when the palisade gate falls, the fight moves into the village; when the Keep gate falls, the last stand is on the Keep's walls and tower.
- **Done when:** both breaches can happen and the stage changes.

**Step 105: Dead-side realism details**
- 105.1 Flies around long dead (tiny instanced particles, High/Ultra), breath that doesn't steam (they're dead), frost on their shoulders, marsh water dripping from the marsh dead.
- 105.2 Severed parts and bodies stay for the round (cap by tier), then sink or are burned.
- **Done when:** details visible in bench and play; caps hold.

**Step 106: Dead phase check**
- 106.1 Bench and play pictures of every type; all checks, size, memory, perf in a round with 60 dead.
- 106.2 Mark NEEDS PHONE TEST: "Play to round 6 on your phone. Do the specials read clearly? Any slowdowns?"
- **Done when:** all checks pass; pictures saved.

### Phase H: Hold the Gate and the Long Night (Steps 107–120)

**Step 107: Hold the Gate: rounds**
- 107.1 `src/blight/rounds.ts`: round-based waves using Fogline `waves.ts` logic (copied or called with a Blighthold config, WW1 behaviour unchanged): round size grows, Fevered from round 3, Shriekers from 4, Bloaters from 5, Dead Knights from 6, Leapers from 8, the Barrow Lord every 10th round; 20 s breaks; fog thickens.
- 107.2 `rounds.test.ts` for sizes and first appearances.
- **Done when:** tests pass; 5 rounds play end to end.

**Step 108: Silver**
- 108.1 Earn Silver for hits, kills (more for head blows and severing), repairs, rescuing a Watch member, and lighting a put-out brazier.
- 108.2 HUD shows Silver; `silver.test.ts`.
- **Done when:** Silver adds up as listed.

**Step 109: Repairable defences**
- 109.1 Palisade sections and gate planks can be repaired by holding Use with the hammer (plank by plank, a hammer sound per plank), earning Silver (round-based barricade repairs, medieval).
- 109.2 Repaired sections look patched (new pale planks over old dark ones); Silver for repairs is capped per round so it can't be farmed; `repair.test.ts` for the cap.
- **Done when:** a broken section can be rebuilt plank by plank.

**Step 110: Weapon racks and buying the village open**
- 110.1 Weapon racks on walls sell a fixed weapon and arrows/bolts.
- 110.2 Closed lanes, the smithy, the church and the Keep gate cost Silver to open (barred doors you pay the Watch to unbar).
- **Done when:** buying a rack weapon and opening a lane works.

**Step 111: The Pedlar's Cart and the Master Forge**
- 111.1 The Pedlar's Cart: a random weapon from a weighted list (with a rare, superb weapon), moves to a new spot after a few uses.
- 111.2 The Master Forge in the smithy: upgrade a weapon (better steel, more damage and durability, a new look: brighter steel, etched fuller), needs the Beacon lit.
- **Done when:** both work and change the weapon's look.

**Step 112: The Grindstone, wear and Blade Oils**
- 112.1 Weapons dull with use (less cut damage, a visible duller edge band); the Grindstone sharpens (a hold-to-use with sparks) and repairs.
- 112.2 Blade Oils (bought or found): Rot-bane (more damage to plague dead), Mail-biter (vs armoured), Pitch-oil (fire). The blade shows the oil's sheen.
- 112.3 `wear.test.ts`.
- **Done when:** a dull blade does less damage; sharpening restores it; oils show and work.

**Step 113: The Beacon**
- 113.1 Climb the Keep tower and light the Beacon (the "power switch"): it lights every brazier, opens the Master Forge and the Hedge Brew stall, and its light pushes the dead back from the Keep.
- 113.2 The Beacon burns down over rounds and needs firewood (bought or carried).
- **Done when:** lighting it changes the whole village's light and unlocks its features.

**Step 114: Hedge Brews and Boons**
- 114.1 Hedge Brews from the healer's stall (needs the Beacon): Oxblood, Quickhand, Second Breath, Hare's Foot, Mule's Back, Steady Eye; lost when downed.
- 114.2 Boons dropped by the dead: Full Quiver, Double Silver, Keen Edge, Fire Rain, Carpenter's Grace, Fury; a glowing token with its own sound.
- **Done when:** each brew and boon works and shows on the HUD.

**Step 115: Traps**
- 115.1 Boiling pitch over the gate (pour from the murder holes), a spiked log swing in a lane, a fire ditch in front of the palisade, caltrops.
- 115.2 Each trap has a cooldown and a Silver cost in a `TRAPS` table, a clear lever or rope to use, and lights up its area when fiery (feeds Step 102's light rule).
- **Done when:** each trap kills or slows the dead and costs Silver to use.

**Step 116: The Watch (your militia)**
- 116.1 Make the Watch from a copy of Fogline's squad logic in `src/blight/watch.ts` (`squad.ts` unchanged): archers and crossbowmen on the walls (aim, shoot, run out of arrows, call for more), spearmen at breaches; names and call-outs (original names and lines).
- 116.2 Orders (Bannerlord idea, phone-friendly radial): Hold, Follow Me, Fall Back to the Keep.
- 116.3 The Watch can be downed and revived; the dead can drag them off the wall.
- 116.4 The Watch appear in their Step 52.5 loadouts and walk with the knight (Follow Me keeps them in a loose escort behind the player); they salute or nod when the knight gives an order.
- **Done when:** the Watch fights and follows orders; call-outs show; in play they look like the knight's own armed company.

**Step 117: Downed, revive and the Grey Rot**
- 117.1 Downed: crawl with a dagger for 25 s; a Watch member or Second Breath gets you up.
- 117.2 The Grey Rot: bites give it; it grows over rounds (vision greys, stamina drops); the healer cures it for Silver (Long Night: needs herbs).
- 117.3 Wounds, bandages (Step 42 visuals) and washing at the well (Step 44 layers).
- **Done when:** going down and getting up works; the Rot can be cured.

**Step 118: The Long Night (campaign), part 1**
- 118.1 A 7-night campaign: each day is a short menu (or walkable square at dawn) to spend supplies (food, firewood, arrows, iron, herbs) on repairs, the Watch, survivors' jobs and building upgrades; each night is a defence with a set weather and special threats.
- 118.2 Named survivors (the 6 from Step 28) with skills and moods; they can die permanently.
- 118.3 Save the campaign through Fogline's save system (or the smallest version of one) under a separate `blight` key.
- **Done when:** a night can be played, saved, reloaded and continued.

**Step 119: The Long Night, part 2: scavenging and story**
- 119.1 Before night, an optional short scavenging walk outside the palisade at dusk (mill, farm, forest edge) for supplies, with risk.
- 119.2 A simple original story in notes and short "Speak" scenes (close-up faces with DOF, Witcher-like framing): where the plague came from, and night 7's Barrow Lord.
- **Done when:** all 7 nights can be won in a debug run.

**Step 120: Modes phase check**
- 120.1 Simulate 50 Hold the Gate games and 10 Long Night campaigns (headless logic run) for balance numbers in `reference/blight/balance.md`.
- 120.2 All checks. Mark NEEDS PHONE TEST: "Play Hold the Gate to round 10 and night 1 of the Long Night on your phone. Fun? Anything confusing?"
- **Done when:** checks pass; balance file written.

### Phase I: Sound (Steps 121–123)

All Blighthold sounds live in `public/blight/audio/` (mono, 40–80 kbps, CC0 or code-made, credited), load only with the mode, and are freed on leave. Budget: 4 MB total.

**Step 121: The medieval soundscape**
- 121.1 Night ambience per weather: wind in thatch and bare trees, river and marsh frogs (cold-season quiet), a distant church bell, dogs far off, the creak of the palisade, fire crackle near torches and braziers (3D).
- 121.2 Music: sparse, low drones and a slow medieval-style melody on a fiddle or hurdy-gurdy-like sound, only in breaks and the title card (original or CC0).
- **Done when:** walking from the gate to the Keep changes the sound with the place.

**Step 122: Weapons and armour sounds**
- 122.1 Swings by weight (light whoosh vs heavy whump), hits by damage type and target (flesh cut, bone crack, mail ring, plate clang, wood thunk), bow creak, string release, arrow flight and impact, crossbow windlass clicks, shield hits.
- 122.2 Armour foley on movement (mail jingle, plate clank, leather creak) scaled by the Layered Kit.
- **Done when:** each weapon and armour type sounds distinct.

**Step 123: Voices of the dead and the Watch**
- 123.1 Dead: groans, wet breathing, Shrieker scream, Bloater gurgle, Dead Knight armour scrape, Barrow Lord roar (code-made or CC0).
- 123.2 Watch: short call-outs as subtitles plus grunts and shouts (no voice acting needed); original lines.
- **Done when:** specials can be heard coming before they're seen.

### Phase J: Screens and HUD (Steps 124–126)

**Step 124: Blighthold screens**
- 124.1 Blighthold title card (loads with the mode): Hold the Gate, The Long Night, Settings (tier, gore, view, controls), How to play, Back to Fogline.
- 124.2 A medieval look for menus (parchment-dark panels, a period-style font that is CC0/OFL, readable on phones).
- **Done when:** every screen works on phone and desktop and Back returns to Fogline's title cleanly.

**Step 125: HUD**
- 125.1 Minimal HUD (Fogline style): health, stamina, Silver, round, weapon with wear and ammo (arrows/bolts), status icons (bleeding, Grey Rot, wet, brews), a hit marker that differs for cut / blunt / pierce.
- 125.2 Optional "no HUD" toggle for the realistic look.
- **Done when:** HUD reads on a 360×640 phone; no overlaps.

**Step 126: Photo mode and the Close-up Bench in game**
- 126.1 Photo mode (pause > Photo): free camera within 10 m of the player, DOF, exposure, hide HUD, save picture; on Ultra, temporarily load the hero texture set for everything in view.
- 126.2 The Close-up Bench is reachable from Blighthold's title (Extras > Close-up) for Timothy to inspect people, hands, nails and weapons.
- **Done when:** photo mode saves a picture on desktop and phone.

### Phase K: Speed, balance and release (Steps 127–130)

**Step 127: Performance and memory pass**
- 127.1 Run perf (Fogline `npm run perf` if it exists, plus a Blighthold perf script `tools/blight/perf.cjs` added here) in the busiest moments: round 10 with the Barrow Lord, a breached palisade with 60 dead, sleet weather, fire-pots burning.
- 127.2 Fix anything over budget: instancing, merging, LOD distances, fewer shadow casters, smaller textures, update far things less often.
- 127.3 `npm run memcheck` with 10 enter/leave cycles and 15-minute play; Low tier smooth on a weak phone.
- **Done when:** every busy view passes on each tier's budget; memory doesn't grow. Mark NEEDS PHONE TEST for a 15-minute real-phone session.

**Step 128: Balance and bug bash**
- 128.1 Tune from `reference/blight/balance.md`: a steady player reaches round 12+ in Hold the Gate; the Long Night is winnable about 1 in 3 runs.
- 128.2 Play every feature with `?debug` and fix what breaks; list leftovers in `BLIGHTHOLD_PROGRESS.md`.
- 128.3 Play one full WW1 Fogline game and confirm it is unchanged (pictures, perf, size against Step 1's baseline).
- **Done when:** no known crash; WW1 unchanged.

**Step 129: Tests and docs**
- 129.1 Every logic file added by this plan has a test, and `npm test` covers them all.
- 129.2 HANDOFF "Blighthold" section: files, tuning tables, hooks, how to test each with `?debug`, `?bench`, `?tier`, `?spot`, `?weather`, how to rebuild characters and textures.
- 129.3 In-game How to play for both Blighthold modes; `CREDITS.md` has every new CC0 asset.
- **Done when:** docs match the game.

**Step 130: Release candidate (no deploy)**
- 130.1 Run `npm run check`, `npm test`, `npm run build`, `npm run size`, `npm run memcheck`, perf, `npm run package`. Check the zip: under itch.io limits (1000 files, 500 MB), loads in a sub-folder iframe with no missing files; record the WW1 first-load size and Blighthold first-play size per tier.
- 130.2 Final screenshot set in `reference/blight/release/`: mode screen, gate at night, square, smithy, Keep top with the Beacon, a Dead Knight fight, the Barrow Lord, bench `nails` and `eye` on Ultra, the same on phone Medium.
- 130.3 Write `BLIGHTHOLD_RELEASE_NOTES.md`: what the mode has, how to play, sizes, known limits, what to test on a real phone.
- 130.4 Set `BLIGHTHOLD_PROGRESS.md` to all 130 finished and `Done: 130/130`.
- 130.5 Commit `Blighthold Step 130: Release candidate`, push, and give Timothy a 10-line summary. **Do not deploy.**
- **Done when:** all commands exit 0 and BLIGHTHOLD_PROGRESS.md shows 130/130.

---

## 7. The /goal (paste this into Claude Code after Step 1, in auto mode)

Claude Code's `/goal` command takes a finish condition (up to 4,000 characters). After every turn a separate checker reads the conversation and decides whether the condition is met; if not, Claude Code starts another turn on its own. The checker can't open files, so the condition asks Claude Code to show the proof in the chat. Type `/goal` alone to see progress, `/goal clear` to stop.

```
/goal Every one of the 130 steps in BLIGHTHOLD_MASTER_PLAN.md is finished, in order, following the plan's section 3 rules. A step counts as finished only when BLIGHTHOLD_PROGRESS.md marks it DONE, DONE (PARTIAL) with a written reason, or NEEDS PHONE TEST with a one-line test for Timothy, and it is committed as "Blighthold Step N: <title>" and pushed to origin main after npm run check, npm test and npm run build all exit 0 (and npm run size from Step 6 on). Work one step per turn: read BLIGHTHOLD_PROGRESS.md, do the first unfinished step and all its sub-steps, run its checks, update BLIGHTHOLD_PROGRESS.md and HANDOFF.md, commit and push, then end the turn with "Blighthold step N done - X/130" and the last lines of the check, test, build and size output. Must hold the whole time: the Fogline WW1 game and every existing Fogline mode keep loading and playing exactly as before; all Blighthold code stays in src/blight and loads only through a dynamic import, and its assets stay in public/blight and load only when Blighthold is chosen; the WW1 first load grows by no more than 0.3 MB; leaving Blighthold frees its memory; phone Medium stays within about 480k triangles, 270 draw calls and 350 MB estimated GPU memory; never edit the Elemental Bastions or Character Forge repos; never deploy anywhere; no names, art, sounds, music, heraldry or logos copied from other games (original or CC0 only, credited in CREDITS.md). If a step fails the same way 3 times, mark it DONE (PARTIAL) with the reason and move on. The goal is met only when, in the final turn, you print the whole BLIGHTHOLD_PROGRESS.md table showing all 130 rows finished with no TODO or IN PROGRESS rows and the line "Done: 130/130", show that npm run check, npm test, npm run build, npm run size and npm run memcheck each exit 0, and show git status clean with the "Blighthold Step 130: Release candidate" commit pushed to origin main. Or stop after 500 turns and report the last finished step.
```
