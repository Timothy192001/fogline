# FOGLINE: Master Plan for Claude Code (100 steps, 4 milestones)

Owner: Timothy Campbell. First written Dec 10, 2026 by Jarvis. **Revised Dec 11, 2026** after a review: steps re-ordered so nothing is built before what it needs, three new steps added (getting back under the phone budget, a rules core that runs without graphics, and a bare-bones Last Stand loop), five small steps merged, and the single 100-step `/goal` split into one goal per milestone with a stop for Timothy to play the game after each.
Repo: `Timothy192001/fogline` (private).
Reference games: State of Decay 1/2, Project Zomboid, Call of Duty Zombies.

### What changed in this revision (short)
- **Four milestones, each ends with a stop.** M1 Hold the Line with the Pay loop (Steps 1–35), M2 weapons and enemies (36–55), M3 Last Stand (56–85), M4 screens, sound, balance and release (86–100). At the end of a milestone Claude Code stops, lists every NEEDS PHONE TEST line, and waits for Timothy.
- **Last Stand is built inside a working loop.** Step 56 makes a bare-bones campaign (day screen, one night, dawn, save) first; every Last Stand system after it plugs into that loop and can be tested.
- **New Step 9: back under the phone budget.** The 200 m trench (Dec 11) already puts the front view at about 490–515k triangles, over the 480k budget, before any of this plan's new areas. Step 9 hides whole areas you can't see and resets the budget honestly.
- **New Step 33: rules core.** Waves, damage, Pay and the squad's kill rate get pulled into plain code that runs without Three.js, so balance can be simulated (`npm run sim`). Step 34 only checks that the numbers are sane; real balancing happens once, in Step 98, when everything exists.
- **Moved:** gas rounds now come right after the Gasbag (Step 52); durability, wounds, Trench Rot, needs, nerve, nests and turned squad men now come after the Last Stand loop, inventory, crafting and the Aid Post they need.
- **Merged:** haptics into controls (17), ammo types into weapon data (36), kitchen and bunks (67).
- **Fixed:** debug "give guns" is now `Y` (`G` is grenades); Pay from one shot is capped so penetration and shotgun pellets can't farm it; there are four Field Tonic spots for four tonics; the Quartermaster's Crate and the tonics no longer copy the reference game's most recognisable moments (no ghostly hands, no jingles); the perf script judges triangles and draw calls only (headless frame times mean nothing); `tools/shots/shot.cjs` (missing from the repo) is written in Step 1.

Copy everything from here down to the end of the file into Claude Code, or keep this file in the repo root as `FOGLINE_MASTER_PLAN.md` and tell Claude Code to read it.

---

## 0. How Timothy uses this plan

1. This file lives in the repo root as `FOGLINE_MASTER_PLAN.md` (same folder as `HANDOFF.md`). Open Claude Code in that folder.
2. First message to Claude Code:
   > Read FOGLINE_MASTER_PLAN.md, HANDOFF.md and PROGRESS.md. Do the first unfinished step only, then stop and tell me what you did in 3 lines.
3. If that looks right, switch Claude Code to **auto mode** and paste the `/goal` for the current milestone from **section 6**. Claude Code then keeps doing the next unfinished step, updating `PROGRESS.md`, committing, and moving on until the milestone's last step is done. Then it stops.
4. At the end of each milestone: play it on your phone (run `npm run dev`, open `http://<computer-ip>:47330` on the phone, same Wi-Fi) and try each NEEDS PHONE TEST line. Tell Claude Code what to fix, or paste the next milestone's `/goal`.
5. To check on a goal, type `/goal` with nothing after it. To stop it, type `/goal clear`. To go one step at a time instead, skip `/goal` and type **continue** after each step.
6. **Moving to a new chat:** `PROGRESS.md` always has a **Next up** line, so any new chat can pick up where the last one stopped. If a chat gets long or slow, start a new one with the message from point 2.

---

## 1. What Fogline is right now (Dec 11, 2026)

Read `HANDOFF.md` first. It is the source of truth and is more detailed than this summary.

- **Genre:** phone-first WW1 trench zombie wave defence. You hold a 200 m British-style trench at night in grey-green fog while waves of dead soldiers come out of no-man's-land (out to a German line at 150 m).
- **Tech:** Vite 6 + TypeScript 5.7 + Three.js 0.170. No physics engine and no framework. Engine code in `src/engine/` (copied from Elemental Bastions, which must **never** be edited). Game code in `src/game/`. Characters are built by `tools/forge/` from `recipes/*.json` into `public/models/` (3 detail levels each). Sounds in `public/audio/` (CC0, listed in `CREDITS.md`) plus code-made sounds in `src/engine/sfx.ts`.
- **Commands:** `npm run dev` (port 47330), `npm run check` (type-check), `npm test` (currently only `src/engine/move.test.ts`), `npm run build` (static site in `dist/`), `npm run package` (zip for itch.io / CrazyGames). `?test` in the address skips the title screen. There is **no** screenshot script in the repo yet (Step 1 adds `tools/shots/shot.cjs`).
- **What already works:**
  - Over-the-shoulder third-person view by default (Settings > View, or `?fp` for first person), walk / sprint / crouch / jump, ladders, step-ups, foot planting, hand poses, jump and landing feel.
  - Phone stick and buttons, mouse and keyboard, controller. Aim assist on phones and controllers.
  - Guns: bolt-action rifle (10 rounds, 5-round clips), revolver (6), Lewis-style light machine gun and pump trench shotgun (pick-ups), two mounted water-cooled heavy MGs with overheating. Recoil, muzzle flash and smoke, brass, bullet holes, debris and sparks.
  - Zombies: shambler, helmeted shambler, runner, crawler, tank. Per-limb health, limbs shot off, crawling, head pops, blood, wounds, hit reactions. Gore setting Full / Reduced / Off.
  - Waves (`src/game/waves.ts`): wave n = 6 + 4n zombies, crawlers from wave 2, runners from wave 3, tanks every 5th wave, 14 s breaks, fog thickens each wave. Zombies snag in 3 wire belts and climb the parapet. Wave report card in each break.
  - 24 AI riflemen with names, call-outs, aim skill, reloads, deaths and replacements.
  - Map: 200 m trench (x −100 to 100) with fire step, duckboards, 5 dugouts, 6 back ladders, 4 over-the-top ladders with wire lanes, no-man's-land to a German line at 150 m, craters, dead trees, burning shell holes, a wrecked tank, battlefield dead, clutter. Flares, rain, fog banks, distant barrage and shell geysers, post-processing.
  - HUD: ammo and gun name, health bar, wave and zombies left, break countdown, hit markers, call-outs, wave report, game-over stats with best score. Title screen, How to play, Settings, Credits.
  - **Performance (Dec 11):** phone Medium front view about 490–515k triangles and about 175–265 draw calls. That is already at or over the 480k triangle budget.
- **What it does NOT have yet** (this plan adds it): points / currency, anything to buy, barricades, unlockable areas, a power objective, an upgrade machine, power-ups, perks, traps, special zombies, a boss, a story objective, melee, grenades, stamina, downed / revive, survival needs, wounds and infection, looting, inventory, crafting, base facilities, a community of survivors, scavenging runs, a day/night campaign, skills, difficulty levels, and campaign saves.

## 2. Target feel (what we take from each reference game)

Fogline keeps its own identity: **WW1 trench, night, fog, pale dead soldiers, warm bursts of fire light, minimal HUD** (`reference/STYLE_GUIDE.md`). We borrow **systems and feel only**. Never copy names, logos, characters, maps, art, sounds, music, UI layouts or text from any game. Every asset stays original or CC0 and goes in `CREDITS.md`.

| From | Take this | Fogline version |
|---|---|---|
| **Call of Duty Zombies** | Round-based waves that get harder forever; points for hits, kills, head shots, melee and barricade repairs; spend points on doors, wall weapons, a random weapon box, perks, a weapon upgrade machine; a power switch to turn on; power-up drops; traps; special rounds; a hidden story quest; downed and revived. | **Hold the Line** mode: Pay (points), sandbag barricades to rebuild, locked trench sections to buy open, weapon racks, the Quartermaster's Crate, the field generator, Field Tonics, the Armourer's Bench, drops, traps, gas rounds, the Signal Quest. |
| **State of Decay 2** | A community of named survivors with traits and skills, morale, permadeath and switching who you play; a home base with facility slots (infirmary, workshop, kitchen, beds, watchtower); five resources (food, meds, ammo, materials, fuel); outposts; scavenging runs; special "freak" zombies (screamer, bloater, feral, juggernaut); infested nests to destroy; a curable blood-plague-style infection; weapon durability. | **Last Stand** campaign: your section of the line is the base, the squad is the community, raids over the top at night bring back supplies, nests in no-man's-land must be blown up, Trench Rot is curable at the Aid Post. |
| **Project Zomboid** | Slow, deadly realism; noise attracts zombies from far away; sight blocked by dark and fog; hordes that drift and gather; wounds (scratch, laceration, bite) and infection; hunger, thirst, tiredness, panic shown as small status icons; skills that grow by doing; weight and encumbrance; barricading; crafting; a single big "attention" event; the end screen that tells you how long you lasted. | Noise system, fog-limited sight, drifting hordes, wounds and bandages, needs meters in the campaign, small status icons, skills by use, inventory weight, sandbag and plank building, crafting, the night of the Big Push, "You held for N nights". |

## 3. Rules for Claude Code (read every time)

1. **One step at a time, in order.** Find the first step in `PROGRESS.md` that isn't finished. Do all of its sub-steps. Run its checks. Then update `PROGRESS.md` and move to the next step (or stop, if Timothy is not using `/goal`, or if it was the last step of a milestone).
2. **Never break what works.** Everything in section 1 must still work after every step: both views, all guns, gore settings, waves, squad, sound, phone controls, title screen, settings. **Hold the Line** must stay playable at the end of every step.
3. **Checks before marking a step finished:** `npm run check` exits 0, `npm test` exits 0, `npm run build` exits 0, and the step's **Done when** items are true. From Step 8 on, `npm run perf` also exits 0 whenever the step added anything to the scene. Paste the last lines of each command's output in your reply so they're in the transcript.
4. **Phone budget.** Until Step 9 resets it, the budget is "no worse than the Step 1 baseline". From Step 9 on: the numbers Step 9 writes into `reference/perf-budget.json` (target: phone Medium at or under about **480k triangles and 270 draw calls** in the busiest view). `npm run perf` reads that file. Triangles and draw calls are judged by the script; **frame time is not**, because the headless test browser draws in software and its timings mean nothing. Game-code time per frame (`frameMs` minus render) is recorded for information, and real fps is a NEEDS PHONE TEST.
5. **Commit after each step** with the message `Step N: <title>`. Push to the working branch named at the top of `PROGRESS.md` (`main` when Timothy runs Claude Code on his computer; a cloud session uses its own branch and says so). Before pushing to `main`: `git pull --rebase origin main`, then `npm run check && npm test && npm run build`, then `git push origin main`. If a rebase conflicts in a file another chat owns, keep their version and redo your change on top.
6. **Other chats:** if other Claude Code chats are still working on this repo (see "Three chats working at once" in HANDOFF.md), stay inside the file lanes listed there. A change in a file you don't own is kept to 1–2 lines, flagged in the commit message, and noted in HANDOFF. If you are the only chat, you may edit any Fogline file, but keep changes small and tidy.
7. **Never touch** the Elemental Bastions or character-forge repos (copy from them only). **Never deploy** (no Netlify, itch.io or CrazyGames uploads). Never add ads or analytics.
8. **New tuning numbers** go in a table at the top of the file that uses them (like `GUNS`, `WIRE`, `PICKUPS` today), so Timothy can change them easily. List each new table in HANDOFF's "Things Tim can change easily".
9. **New logic that has no picture** (points, round scaling, loot tables, needs, inventory weight, morale, save files) lives in a plain file that does **not** import `three` or touch the page (`document`, `window`, `localStorage`), with a small test next to it named `*.test.ts`, run by `npm test`. Tests run with Node's `--experimental-strip-types` (Node 22.6 or newer): no TypeScript `enum`s, no constructor parameter properties, and imports must end in `.ts`.
10. **Phone-only checks:** if something can only be judged on a real phone or by playing (feel, readability, fun), mark the step **NEEDS PHONE TEST** in `PROGRESS.md` with one line telling Timothy exactly what to try. That counts as finished, as long as all automated checks passed.
11. **If a step is impossible as written** (for example a website it needs is blocked), do the closest honest version, write what was skipped and why in `PROGRESS.md`, mark it **DONE (PARTIAL)**, and continue. Don't loop on the same failure more than 3 times. **If a milestone collects more than 3 DONE (PARTIAL) steps, stop** and report to Timothy instead of carrying on.
12. **Milestone gates.** After the last step of a milestone (35, 55, 85, 100), stop. Print the milestone's rows of `PROGRESS.md`, every NEEDS PHONE TEST line, every DONE (PARTIAL) reason, and a 10-line summary. Do not start the next milestone until Timothy says so.
13. **Plain English in reports.** After each step, write 3 lines for Timothy: what changed, how to try it, anything he should decide.
14. **Keep HANDOFF.md current:** add a short note for each new system (file, what it does, tuning table, hooks).
15. **Keep the Next up line current** in `PROGRESS.md` so a brand-new chat can continue from it with no other context.

### PROGRESS.md format (create it in Step 1)

```
# Fogline progress
Plan: FOGLINE_MASTER_PLAN.md
Branch: main
Next up: Step 2: Clean up known loose ends
| Step | Title | Status | Commit | Note |
|---|---|---|---|---|
| 1 | Groundwork and baseline | DONE | abc1234 | baseline 505k tris / 178 draws |
| 2 | ... | TODO | | |
...
| 100 | Release candidate | TODO | | |
Done: 1/100
```

Status is one of: `TODO`, `IN PROGRESS`, `DONE`, `DONE (PARTIAL)`, `NEEDS PHONE TEST`. Keep the `Done: N/100` line at the bottom correct (count everything that isn't TODO or IN PROGRESS).

## 4. Names used in this plan (all original)

- **Pay**: points earned for hits, kills, head shots, melee, repairs. Spent on everything in Hold the Line.
- **Quartermaster's Crate**: random weapon box. **Weapon racks**: fixed weapons on trench walls.
- **Field generator**: the power objective. **Armourer's Bench**: weapon upgrade machine.
- **Field Tonics**: perk bottles (Iron Ration, Quick Hands, Second Wind, Long Legs, Pack Mule, Steady Hand).
- **Drops**: Resupply, Double Pay, Sharp Steel, Barrage, Sapper's Work, Rapid Fire.
- **Specials**: Howler (screams, calls others), Gasbag (bursts into gas), Stalker (fast pouncer), Brute (armoured tank upgrade), The Mudborn (boss).
- **Nests**: zombie nests in no-man's-land. **Trench Rot**: the infection.
- **Hold the Line**: round-based endless mode (today's game, grown up). **Last Stand**: night-by-night campaign.

---

## 5. The 100 steps

Each step has sub-steps (N.1, N.2, ...) and a **Done when** list. Do the sub-steps in order.

## MILESTONE 1: Hold the Line with the Pay loop (Steps 1–35)

### Phase A: Groundwork (Steps 1–9)

**Step 1: Groundwork and baseline**
- 1.1 Read `HANDOFF.md`, `reference/STYLE_GUIDE.md`, `package.json`, `src/game/game.ts`, `src/game/waves.ts`, `src/game/hud.ts` and `src/game/combat.ts` so you know how the frame loop, waves, HUD and shooting fit together.
- 1.2 Commit this plan as `FOGLINE_MASTER_PLAN.md` in the repo root if it isn't there yet.
- 1.3 Create `PROGRESS.md` in the format from section 3 with all 100 steps listed as TODO, plus the Branch and Next up lines.
- 1.4 Run `npm install`, `npm run check`, `npm test`, `npm run build`. Record the results in the Step 1 note.
- 1.5 Write `tools/shots/shot.cjs` (it is not in the repo yet): opens a running preview in headless Chromium at desktop or phone size, optionally runs some JS in the page, and saves a PNG. Then take baseline screenshots: title screen, start view (`?test`), looking along the trench, phone landscape and phone portrait. Save them in `reference/baseline/`. (The mid-wave shot waits for Step 7's debug keys.)
- 1.6 Record baseline triangles and draw calls (phone Medium, from `renderer.info`) in `PROGRESS.md`. Note the headless ms per frame for information only (rule 4).
- **Done when:** PROGRESS.md exists with 100 rows; baseline screenshots and numbers are saved; all three commands exit 0.

**Step 2: Clean up known loose ends**
- 2.1 HANDOFF gives two wave-size formulas (`5 + 3n` and `6 + 4n`). Read `waves.ts`, find the real one, and fix HANDOFF to match.
- 2.2 Delete the unused `.rotate` "turn your phone" div from `game.ts` and its CSS (HANDOFF says it is never shown).
- 2.3 Fix the spine_01 build-up leak in hit reactions (HANDOFF, Characters notes: a bend on `spine_01` piles up each frame). Move the bend to `spine_02` or reset it each frame.
- 2.4 Search for `console.log`, dead code and TODO notes left by the three chats. Remove what is safe and list the rest in `PROGRESS.md`.
- **Done when:** checks pass; a zombie hit 30 times in a row doesn't fold over; HANDOFF matches the code.

**Step 3: Test runner for game logic**
- 3.1 Create `tests/` and a tiny runner `tools/run-tests.mjs` that finds every `*.test.ts` under `src/` and runs each with `node --experimental-strip-types`.
- 3.2 Change `npm test` to run the runner. Keep `src/engine/move.test.ts` passing.
- 3.3 Add `src/game/waves.test.ts` checking today's wave sizes and when crawlers, runners and tanks first appear.
- 3.4 Write the testing rule (section 3, rule 9) into HANDOFF.
- **Done when:** `npm test` runs both test files and exits 0.

**Step 4: Game modes and a game state machine**
- 4.1 Add `src/game/state.ts` with states: `title`, `modeSelect`, `playing`, `paused`, `break`, `gameOver`, and later `campaignDay` / `campaignNight`.
- 4.2 Move today's scattered "is the game running / in a break / over" flags in `game.ts` onto the state machine without changing behaviour.
- 4.3 Title screen: Play opens a Mode screen with **Hold the Line** (today's game) and **Last Stand** (greyed out, "coming soon").
- 4.4 Add `?mode=hold` and `?mode=stand` to jump straight in (for tests and screenshots).
- **Done when:** Hold the Line plays exactly as before; the mode screen works on phone and desktop.

**Step 5: Save system**
- 5.1 Add `src/game/save.ts`: versioned JSON in localStorage under `fogline.save.v1`, with load, save, migrate and wipe.
- 5.2 Keep working when the browser blocks storage inside an iframe (itch.io / Safari): fall back to memory only, no errors (HANDOFF already handles this for best score; reuse that approach).
- 5.3 Move best score and settings onto the save system without losing existing saved values.
- 5.4 Add `save.test.ts` (round trip, migration from no save, broken JSON).
- **Done when:** old best score survives the upgrade; tests pass.

**Step 6: Game events and noise events**
- 6.1 Add `src/game/events.ts`: a small typed event bus (`on`, `off`, `emit`) for things like `zombieKilled`, `shotFired`, `waveStart`, `waveEnd`, `playerHurt`, `noise`.
- 6.2 Emit `shotFired` (with gun and position) from `combat.ts`, `zombieKilled` (kind, hit part, weapon, by player or squad) from `zombie.ts` / `combat.ts`, and wave events from `waves.ts`.
- 6.3 Add a `noise` event `{ at, radius, loudness, source }`. Emit it for every gunshot (radius from a new `NOISE` table per gun), mounted-gun bursts, flares and shell blasts. Nothing listens yet.
- 6.4 Unit test the bus.
- **Done when:** events fire (log them under `?debug`); nothing visible changes.

**Step 7: Debug overlay**
- 7.1 `?debug` shows a small panel: fps, ms per frame, triangles, draw calls, zombies alive / pooled, squad alive, current state, wave, and the last 5 events.
- 7.2 Hotkeys in debug only: `N` next wave, `K` kill all, `Y` give all guns (`G` is kept for grenades), `P` add 5000 Pay (once Pay exists), `F` toggle fog. Later steps add `J` (jump to dawn, Step 56) and spawn keys for specials.
- 7.4 Take the mid-wave 3 screenshot that Step 1 skipped.
- 7.3 Make sure the overlay costs nothing when `?debug` is off.
- **Done when:** the overlay works on desktop and phone; with no `?debug`, triangles and draw calls match Step 1.

**Step 8: Performance check script**
- 8.1 Add `tools/perf-check.cjs`: builds, starts preview, opens phone-size views (start, along the trench, mid-wave 5 with `?debug`), reads triangles and draw calls (and game ms, for information only) from the overlay and writes `reference/perf.json`.
- 8.2 It fails (exit 1) if any view is more than 2% worse than the Step 1 baseline (from Step 9 on: over `reference/perf-budget.json`).
- 8.3 Add `npm run perf`.
- **Done when:** `npm run perf` passes on today's game and prints the numbers.

**Step 9: Back under the phone budget**
- 9.1 With `npm run perf`, measure phone Medium in the 5 busiest views today (front view at x 0, along the trench both ways, over the top at a wire lane, mid-wave 5). Record them in `PROGRESS.md`.
- 9.2 Split the world into **areas** (`src/game/areas.ts`): fire trench in 40 m sections, no-man's-land near / far, and (later) communication trench, support line, HQ dugout, ruin. Each area is one group that can be hidden.
- 9.3 Each frame (or every few frames), hide areas that can't be seen: anything behind a trench wall when you're down in the trench, enclosed rooms (dugouts) unless you're in or at their door, far sections along the trench past the fog distance. Use cheap tests (which area you're in plus a small "can see" table per area), not per-mesh raycasts.
- 9.4 Use the saved headroom to get the busiest view to about **480k triangles and 270 draw calls**. If that can't be reached without hurting the look, write the honest numbers as the budget instead and say why.
- 9.5 Write the budget into `reference/perf-budget.json`; `npm run perf` reads it from now on. Every new area in later steps (23, 24, 25, raids) must register with `areas.ts`.
- **Done when:** the busiest view is inside the new budget; nothing visibly pops in when walking normally (screenshots along the trench before and after); `npm run perf` passes.

### Phase B: Movement, camera and melee feel (Steps 10–18)

**Step 10: Stamina**
- 10.1 Add `src/game/stamina.ts`: stamina 0–100, drained by sprinting, melee swings, vaulting and climbing; refills after 1.2 s of rest; tuning in `STAMINA`.
- 10.2 Out of stamina: no sprint, slower melee, heavier gun sway, louder breathing (the Sound system already has breathing below 55 hp; reuse it).
- 10.3 Thin stamina bar under the health bar that only shows when stamina isn't full.
- 10.4 Unit test drain and refill.
- **Done when:** sprinting runs out in about 7 s and comes back; Hold the Line still feels the same for a player who doesn't sprint much.

**Step 11: Melee**
- 11.1 Add a melee button (desktop `V` / middle mouse, phone a MELEE button, controller right stick click). Default melee is a rifle-butt strike; with a bayonet (Step 42) it becomes a stab.
- 11.2 Hit test with a short cone against zombie body-part capsules (reuse `combat.ts` capsules). Damage, knock-back and a hit reaction; a head hit on a weak zombie kills.
- 11.3 Third person: a quick strike animation using IK on the held rifle (no new clips needed; use a short procedural swing). First person: the view model jabs.
- 11.4 Sounds: a swing whoosh, a wet thud on hit (reuse `flesh` / `thud`).
- 11.5 Emit `zombieKilled` with `weapon: 'melee'`.
- **Done when:** you can kill a crawler with 2 melee hits; the swing reads clearly in both views.

**Step 12: Crouch-walk and movement noise**
- 12.1 Emit `noise` events from footsteps: sprint (radius 14 m), walk (6 m), crouch-walk (2 m), landing from a jump (8 m), climbing ladders (5 m).
- 12.2 Crouch-walk gets slightly faster than today so sneaking is worth doing.
- 12.3 Show the current noise as a faint ring under the player in `?debug` only.
- **Done when:** debug shows the right radius for each kind of movement.

**Step 13: Vaulting**
- 13.1 Context action: facing a low obstacle (sandbags, parapet lip, crate, low wall up to 1.2 m) and pressing jump or the context button vaults over.
- 13.2 Short third-person vault pose (hands on top, legs swing) with IK; camera eases over.
- 13.3 Vaulting costs stamina and makes noise.
- 13.4 Players can vault out of the trench onto the parapet and back (this is in addition to the ladders, not a replacement).
- **Done when:** vaulting works both ways at the parapet and over a crate without getting stuck in walls.

**Step 14: Camera and aiming polish**
- 14.1 Shoulder swap button (desktop `C`, phone a small swap icon) for the over-the-shoulder camera.
- 14.2 Per-gun aim zoom (revolver small zoom, rifle medium, scoped rifle large in Step 39).
- 14.3 Separate look sensitivity for hip and aim, for touch and for controller, in Settings.
- 14.4 Camera never clips into trench walls when swapping shoulders in narrow spots.
- **Done when:** swap works in the narrowest trench spot; settings save.

**Step 15: Downed and revive**
- 15.1 At 0 health in Hold the Line you go **down** instead of dying: crawl slowly with the revolver for 25 s.
- 15.2 The nearest living squad man runs over and revives you in 4 s (if one can reach you); otherwise you die. With the Second Wind tonic (Step 29) you get back up on your own once.
- 15.3 Being downed removes all Field Tonics (Step 29 hooks this).
- 15.4 Red-grey screen, heartbeat, muffled sound while down.
- **Done when:** you can go down, be revived, go down with no one near and die; the game-over screen still shows correct stats.

**Step 16: One interaction system**
- 16.1 Add `src/game/interact.ts`: things you can use register a position, radius, label, cost, hold time and an `onUse`.
- 16.2 Move today's uses onto it: mounted guns, Lewis gun and shotgun pick-ups, ammo boxes.
- 16.3 Prompt shows the label and cost (cost appears once Pay exists). Hold-to-use shows a small fill ring. Phone: one context button that changes its label; desktop `E`; controller `X` / Square.
- 16.4 When two things are in reach, pick the one you are looking at.
- **Done when:** every old use still works through the new system.

**Step 17: Controls check and phone haptics**
- 17.1 Settings > Controls: remap keys on desktop; swap stick sides and button size on phone; invert look.
- 17.2 Controller: confirm every new action (melee, vault, swap shoulder, use, grenade later) has a button and shows the right icon in prompts.
- 17.3 Phone: no button overlaps another in portrait or landscape on a 360×640 and a 430×932 screen.
- 17.4 Short vibration (where `navigator.vibrate` exists) on firing heavy guns, getting hit, going down and a kill. Settings toggle, default on; never more than 8 vibrations a second; no errors on browsers without vibration.
- **Done when:** screenshots at both phone sizes show no overlaps; remaps and the haptics toggle save.

**Step 18: First-time tutorial**
- 18.1 First run of Hold the Line shows 5 short tips at the right moments: move, aim and fire, reload, use (ammo box), melee.
- 18.2 Tips are small, bottom-centre, fade out, never cover the crosshair. Never shown again once done (saved). Replay from How to play.
- **Done when:** a fresh browser sees the tips once; a second run doesn't.

### Phase C: Hold the Line, the round-based Pay loop (Steps 19–35)

**Step 19: Pay (points)**
- 19.1 Add `src/game/economy.ts` with a `PAY` table: hit 10, body kill 60, limb kill 50, head-shot kill 100, melee kill 130, explosive kill 50, barricade board 10 (capped per round, Step 21), revive given 0 (solo).
- 19.2 Start each Hold the Line game with 500 Pay. Listen to `zombieKilled` and hit events; squad kills give nothing.
- 19.3 `spend(cost)` returns false if you can't afford it; every purchase goes through it.
- 19.4 Unit test: earn rules, spend, can't go negative.
- **Done when:** Pay goes up correctly in a test game (check in `?debug`).

**Step 20: Pay on the HUD**
- 20.1 Pay shown bottom-right above the ammo, thin off-white numbers (style guide 0.3.7).
- 20.2 Small "+60" floating up next to it on each award; red "-950" on spend. Numbers group together when many come at once.
- 20.3 Game-over screen and wave report show Pay earned.
- **Done when:** readable on phone; never covers the crosshair or buttons.

**Step 21: Sandbag barricades**
- 21.1 Pick 6 breach points along the parapet (where zombies climb most). At each, build a barricade of 5 stacked sandbag segments plus a plank frame.
- 21.2 A zombie reaching a barricade stops and tears segments off one by one (1.2 s each, tanks faster), then climbs through the gap. Each pull has a sound and a sandbag that flops into the trench.
- 21.3 Hold use near a damaged barricade to put one segment back per 0.8 s; each earns 10 Pay, up to a cap that rises each round (`BARRICADE.payCap`).
- 21.4 Zombies that don't hit a barricade still climb the parapet as they do today, but slower than through a broken barricade, so barricades are the main way in.
- 21.5 Instanced meshes only; stay inside the phone budget.
- **Done when:** zombies tear down and climb through; repairs work and pay; `npm run perf` passes.

**Step 22: Locked areas you buy open**
- 22.1 Add `src/game/gates.ts`: a gate blocks a passage (sandbag wall, wooden door, wire coil) and opens for a cost. Opening it plays a sound and animates (planks fall, wire pulled aside).
- 22.2 Each gate has `areaId`s it unlocks; zombies can spawn in an area only once it is open.
- 22.3 Save which gates are open for the current game only.
- 22.4 Unit test costs and area unlocking.
- **Done when:** a test gate in the current trench opens for 750 Pay and blocks you until then.

**Step 23: New area 1, the communication trench and support line**
- 23.1 Extend `map.ts`: a zig-zag communication trench running back from the middle of the fire trench to a parallel support trench 40 m behind. Reuse the existing wall, duckboard and sandbag builders.
- 23.2 Gate at the fire trench end (1000 Pay). Inside: one weapon rack slot, ammo crate, lantern light, one Field Tonic slot, and the field generator location (Step 28).
- 23.3 Zombies can now come from behind through a broken section of the support trench once it is open.
- 23.4 Keep instancing and merging so draw calls stay inside budget.
- **Done when:** you can walk the new area; perf check passes.

**Step 24: New area 2, the HQ dugout**
- 24.1 A deep dugout off the support trench: steps down, timber frames, bunks, map table, candles, field telephone, a gramophone. One interior light, warm.
- 24.2 Gate: blanket curtain and door (1250 Pay). Inside: the Armourer's Bench slot (Step 30) and one Field Tonic slot.
- 24.3 Sound gets boxed-in (reuse `audio.enclosed`).
- **Done when:** the dugout reads well on a phone; enclosed sound works.

**Step 25: New area 3, the ruined farm in no-man's-land**
- 25.1 Use the existing ruined farm wall in `field.ts` as the edge of a bigger ruin: two half-standing rooms, a cellar hatch, a broken barn.
- 25.2 Reached over the top through a wire lane; gate is a wire coil you pay a sapper to cut (1500 Pay).
- 25.3 Inside: the Quartermaster's Crate's second spot, a weapon rack, one Field Tonic slot, a power-up spawn bias.
- 25.4 Very dark: fog and fire light only. Zombies come from all sides here.
- **Done when:** the ruin is reachable, gated, and inside budget.

**Step 26: Weapon racks**
- 26.1 A rack on a trench wall shows a chalk-outlined board with the gun hung on it (original look, no copied styles).
- 26.2 Use it to buy that gun (price from a `RACKS` table, e.g. revolver 500, rifle 600, shotgun 1200, LMG 1800) or, if you already own it, to buy a full ammo refill for half price.
- 26.3 Place racks: 2 in the fire trench, 1 in the support line, 1 in the ruin.
- 26.4 Remove the free Lewis gun and shotgun pick-ups from Hold the Line (keep them for Last Stand), and keep the ammo boxes but make them cost a little Pay.
- **Done when:** buying and refilling work; you can't buy what you can't afford.

**Step 27: The Quartermaster's Crate**
- 27.1 A battered supply crate with a stencilled lid. Use it (950 Pay): lid opens, guns flick past for 3 s, one is chosen from a weighted table that includes rare guns (scoped rifle, flamethrower, Storm Coil once they exist).
- 27.2 Take it within 10 s or it's lost. Taking a gun when you hold 2 swaps out the one in your hands.
- 27.3 After 4–9 uses it "moves": the lid slams, a whistle blows down the line, the crate sinks into the mud with a gurgle, and it turns up at another spot (fire trench, support line, ruin).
- 27.4 Glowing flare marks the current spot so players can find it.
- **Done when:** the crate rolls, moves, and its odds match its table (unit test the picker).

**Step 28: The field generator (power)**
- 28.1 A petrol generator in the support line, cold and silent at the start.
- 28.2 Start it by holding use for 3 s; it coughs into life, all electric lamps along the trench come on, the Field Tonic machines and the Armourer's Bench light up, and traps (Step 32) can be bought.
- 28.3 Turning on the power is the first objective: a small objective line in the HUD says "Start the generator" until done.
- 28.4 Lamps use cheap emissive and only the nearest few cast light.
- **Done when:** before power, tonics and bench say "No power"; after, they work.

**Step 29: Field Tonics (perks)**
- 29.1 Four tonic crates mounted on posts (lit only with power), one in each area (fire trench, support line, HQ dugout, ruin): **Iron Ration** (2500, take 2.5× the hits before going down), **Quick Hands** (3000, reloads 50% faster), **Second Wind** (500 solo, get up on your own once), **Long Legs** (2000, longer sprint, faster stamina). Later: **Pack Mule** (4000, third weapon), **Steady Hand** (2000, less sway and recoil); these share the four posts (each post's tonic is rolled per game).
- 29.2 Drinking plays a short animation (bottle up, toss), a cork pop, a gulp and a sharp breath (no music jingles), and adds a small icon above the health bar.
- 29.3 All tonics are lost when downed.
- 29.4 Tuning in `TONICS`; unit test effects.
- **Done when:** each tonic changes play as written and shows its icon.

**Step 30: The Armourer's Bench (weapon upgrade)**
- 30.1 A workbench in the HQ dugout with a vice, files and a grinding wheel (lit with power).
- 30.2 Put in the gun in your hands (5000 Pay): sparks, 4 s of work, then take back the upgraded gun within 15 s.
- 30.3 Upgraded guns: about 2× damage, bigger magazine, more reserve ammo, a new name (e.g. "Kingsman's Rifle"), a dark etched finish and a faint glow on the sights. Each base gun has its own upgrade line in `ARMOURER`.
- 30.4 Upgraded shots have a slightly different, deeper sound.
- **Done when:** every gun can be upgraded once and keeps it until swapped out.

**Step 31: Drops (power-ups)**
- 31.1 Killed zombies sometimes drop a glowing item (chance per kill, max 4 per round, never two in a row too fast). It hovers, flashes after 20 s, gone at 30 s.
- 31.2 Drops: **Resupply** (all guns full), **Double Pay** (30 s), **Sharp Steel** (any hit kills for 30 s), **Barrage** (artillery shells land in no-man's-land and kill every zombie outside the trench, +400 Pay), **Sapper's Work** (all barricades rebuilt, +200 Pay), **Rapid Fire** (bolt actions work instantly for 30 s).
- 31.3 Each drop has a voice line from an original "officer on the field telephone" (text call-out plus a short recorded shout if available, otherwise text only).
- 31.4 Active timers show as small icons with countdown rings.
- **Done when:** each drop works; unit test the drop rules.

**Step 32: Traps**
- 32.1 Electric wire: a section of the near wire belt that, with power and 1000 Pay, crackles for 25 s and kills zombies tangled in it. 60 s cool-down.
- 32.2 Petrol trench: a pipe along the ruin floor that floods and burns for 20 s (1000 Pay).
- 32.3 Spring mines: buy a set of 4 for 750 and place them in no-man's-land.
- 32.4 Traps do hurt the player and squad if they walk in.
- **Done when:** all three traps work and are on cool-down timers.

**Step 33: Rules core and simulator**
- 33.1 Pull the game's rules out of the Three.js code into plain files under `src/game/rules/` (no `three`, no page): wave makeup, zombie health and damage per kind, the player's damage per gun, Pay awards, barricade tear and repair times, the squad's hit and kill chances (from the `SQUAD` table), drop chances.
- 33.2 The game reads its numbers and rules from there, so the game and the simulator can never disagree. Nothing visible changes.
- 33.3 `tools/sim.ts` and `npm run sim`: plays N games of Hold the Line with no graphics, using a simple player model in a `PLAYER_MODELS` table (for example "idle" never fires; "steady" hits 60% with a third head shots, repairs barricades, buys the next gun when it can afford it; "good" hits 75% with half head shots and buys tonics). Prints rounds reached, Pay earned and spent, and cause of death.
- 33.4 Check it against the Dec 10 balance check in HANDOFF (a player who never fires is overrun at wave 4–5; a steady shot holds 10+ waves) before anything else is tuned.
- 33.5 Unit tests for the rules files.
- **Done when:** `npm run sim -- --games 50 --player steady` runs in under a minute and its results match the Dec 10 check within a wave or two.

**Step 34: Round scaling**
- 34.1 Add `src/game/rounds.ts`: zombie count, health, speed mix, special chance and max alive per round, all in one `ROUNDS` table and formula. Health rises gently to round 10, then faster.
- 34.2 Runner share rises with rounds (from round 3). Leave slots for the specials; each special's own step adds it (Howler from round 8, Step 50; Gasbag from round 6, Step 51; Stalker from round 12, Step 53; Brute from round 10, Step 54).
- 34.3 Move `waves.ts` onto these numbers. Keep the "Wave N held" report.
- 34.4 Unit tests for rounds 1, 5, 10, 20, 30, 50; health and counts never go negative or overflow.
- 34.5 Build the numbers into the rules core (Step 33). Run `npm run sim` for 50 games each with the idle and steady players and write the results to `reference/balance.md`.
- **Done when:** tests pass; the sim shows difficulty rising smoothly with no cliff, and a steady player's result moves by no more than 2 rounds from Step 33's. Real balance targets wait for Step 98, when everything exists.

**Step 35: The Signal Quest (hidden story objective)**
- 35.1 Four radio parts are hidden in Hold the Line (dugout, support line, ruin cellar, a dead officer on the wire). A glint shows when you are close.
- 35.2 Bring all four to the field telephone, then survive one round while the operator calls in the guns.
- 35.3 Ending: a massive barrage sweeps no-man's-land, the fog lifts for 10 s at dawn, a medal and "Signal sent" on the game-over screen. You can keep playing after it.
- 35.4 Hints only from soldier call-outs. Parts placement changes each game.
- **Done when:** the quest can be finished in a debug game (`?debug` lets you spawn parts) and its end plays.

**Milestone 1 gate:** stop here (section 3, rule 12). Timothy plays Hold the Line on his phone before Milestone 2 starts.

## MILESTONE 2: Weapons and enemies (Steps 36–55)

### Phase D: Weapons (Steps 36–45)

**Step 36: Weapon data and ammo types**
- 36.1 In `guns.ts`, give each gun full stats in `GUNS`: damage, range falloff start/end, head / limb multipliers, penetration count, fire rate, reload times, mobility (move speed while held), noise radius, ammo family, price, rack price, crate weight.
- 36.2 Ammo families: rifle (.303-style), pistol, shotgun shells, LMG drums, fuel, coil cells. Ammo crates and racks give the right family; Last Stand loot uses the families later (Step 60). The HUD shows magazine / reserve for the gun in hand only.
- 36.3 `combat.ts` reads everything from the table (no magic numbers left in combat). The numbers also feed the rules core (Step 33).
- 36.4 Unit test that every gun has every field and sane values, and that no gun can take the wrong ammo.
- **Done when:** guns behave the same as before; numbers live in one table; tests pass.

**Step 37: Bullets go through zombies**
- 37.1 After a hit, the ray continues if the gun's penetration allows (rifle 2, LMG 2, HMG 3, revolver 1, shotgun pellets 0), with 35% less damage each time.
- 37.2 Head and limb multipliers apply to each body hit.
- 37.3 Pay counts each body hit, but one shot pays at most once per zombie and at most 3 hit awards in total (shotgun pellets included): `PAY.maxHitsPerShot`.
- **Done when:** a rifle shot through a line of 3 zombies hurts the first two.

**Step 38: Semi-auto pistol and trench submachine gun**
- 38.1 Semi-auto pistol (generic period design, built in code like the other guns): 7 rounds, fast reload, quiet-ish.
- 38.2 Trench submachine gun (generic early-SMG shape, wooden stock, side magazine): 32 rounds, fast fire, weak at range.
- 38.3 Models, view model moves, third-person hand grips, recoil springs, ejected brass, sounds (CC0 or code-made, credited).
- 38.4 Add both to racks and the crate.
- **Done when:** both fire, reload and show in both views; tri counts like the other guns (about 1.3–2.3k).

**Step 39: Scoped sniper rifle**
- 39.1 The bolt rifle with a long side-mounted scope.
- 39.2 Aiming shows a round scope view with a simple post reticle and dark edges; the world behind is zoomed (FOV about 15°), with breathing sway; hold aim to steady briefly (costs stamina).
- 39.3 Crate-only and rare.
- **Done when:** scope works on phone (aim button) and desktop.

**Step 40: Grenades**
- 40.1 Two throwables: a segmented hand grenade (frag, 4 s fuse after cook) and a stick grenade (bigger blast, slower throw). Start with 2; +2 each round, max 4.
- 40.2 Throw arc preview while holding the grenade button; release to throw; bounces off walls and the trench floor.
- 40.3 Blast: damage falls off with distance, severs limbs (gore setting respected), throws mud and smoke, shakes the camera, emits a big `noise`.
- 40.4 Phone: GRENADE button; desktop `G`; controller LB.
- **Done when:** grenades kill a group of 5 crawlers; the arc is readable.

**Step 41: Flamethrower**
- 41.1 Backpack flamethrower (crate-only): short range cone, sets zombies on fire (they burn for 4 s, panic and spread fire to touching zombies).
- 41.2 Fuel gauge instead of magazine; refills at racks are not allowed.
- 41.3 Flame visuals: a stream of additive sprites and a strong warm light (one light, reused).
- 41.4 Burning zombies light the fog orange.
- **Done when:** flames look good, fire spreads, perf check passes during a full burn.

**Step 42: Melee weapons**
- 42.1 Three melee weapons that replace the rifle-butt strike: bayonet (fix to the rifle; stab, longer reach), trench club (heavy, wide swing, knocks zombies down), entrenching tool (fast, can also dig sandbags faster at barricades).
- 42.2 Buy bayonet and club at racks; the entrenching tool hangs on the support-line rack in Hold the Line and is found by looting in Last Stand (Step 59).
- 42.3 Each has its own swing timing, stamina cost and sound.
- **Done when:** all three can be bought or found and feel different.

**Step 43: The Storm Coil (wonder weapon)**
- 43.1 An original weird-science weapon: a brass and glass coil gun on a backpack battery. Fires an arc that jumps between up to 5 zombies; it fries them and they crumble.
- 43.2 Very rare in the crate (or a reward from the Signal Quest).
- 43.3 Upgradable at the Armourer's Bench (more jumps, bigger arcs).
- 43.4 Lightning arcs drawn as a few line strips with glow; blue-white flicker light.
- **Done when:** it fires, chains and upgrades; it doesn't drop fps on phone Medium.

**Step 44: Weapon mods**
- 44.1 Mods bought at the Armourer's Bench in Hold the Line now (the Workshop, Step 66, adds making them in Last Stand): bayonet lug, scope, larger magazine / drum, sling (faster swap), muzzle cap (less flash and noise).
- 44.2 Mods show on the model (simple extra parts) and change stats.
- 44.3 Unit test mod stacking.
- **Done when:** each mod shows and changes the right stat.

**Step 45: Loadout and carrying**
- 45.1 Carry 2 guns + 1 melee + throwables (+1 gun with Pack Mule).
- 45.2 Weapon wheel: hold swap to show a small radial (phone: hold ⇄), tap to cycle as today.
- 45.3 Dropping a gun leaves it on the ground to pick up again.
- **Done when:** loadout limits work; the wheel works on phone.

### Phase E: Zombie AI and enemies (Steps 46–55)

**Step 46: Sight**
- 46.1 Add `src/game/perception.ts`. Each zombie has a sight cone (100°) and a range that depends on fog density and light: 30 m in thick fog, 60 m in a flare, 10 m in the dark for crouched players.
- 46.2 Flares, muzzle flashes and burning holes make you more visible; standing on the fire step is more visible than crouching behind sandbags.
- 46.3 Zombies that don't see or hear anyone shuffle toward the trench slowly (keeps waves working).
- 46.4 Debug view draws sight cones for the 5 nearest zombies.
- **Done when:** sneaking near a zombie in fog while crouched works; standing in a flare gets you spotted.

**Step 47: Hearing**
- 47.1 Zombies listen to `noise` events: inside the radius they turn and head for the sound's location, louder sounds beat quieter ones.
- 47.2 Gunshots pull zombies from up to 80–150 m; a rifle shot draws more than a pistol; the muzzle cap mod reduces it.
- 47.3 Fog muffles nothing, but walls and the trench reduce noise radius by 30% for sounds made below the parapet.
- 47.4 Unit test the "which sound wins" rule.
- **Done when:** firing in the ruin draws zombies from the fog toward it.

**Step 48: Hordes**
- 48.1 Zombies group into packs of 4–15 that move together (a leader plus followers with spacing). Packs drift slowly between spots in no-man's-land between rounds in Last Stand.
- 48.2 One pack hearing a loud noise pulls nearby packs along.
- 48.3 Shared steering (flow field toward the trench / target) so 30+ zombies stay cheap.
- **Done when:** packs move as groups; ms per frame stays under budget with 34 zombies.

**Step 49: Paths in the trench network**
- 49.1 Add `src/game/nav.ts`: a simple grid or graph over the trench, communication trench, support line, dugout and ruin, built from `map.ts` data.
- 49.2 Zombies inside the trench system follow it to reach the player (today they go straight for the nearest defender).
- 49.3 They use barricade gaps, ladders (slowly) and the over-the-top gaps.
- 49.4 Recompute paths at most a few times a second per zombie; far zombies less often.
- **Done when:** a zombie in the support line finds you in the dugout.

**Step 50: The Howler**
- 50.1 A thin special in a torn greatcoat with a ruined jaw. Stays at range; when it sees the player it screams.
- 50.2 Scream: a huge `noise` that pulls all packs, a short stun if you are within 8 m (blurred view, slow aim), and calls 3–6 zombies from the fog.
- 50.3 Kill it fast: it has low health and a head that pops.
- 50.4 Model through the forge (new recipe, same skeleton), its own scream sound.
- 50.5 Add it to the `ROUNDS` table (Step 34), add a `?debug` spawn key, and re-run `npm run sim` to check nothing jumps.
- **Done when:** Howlers appear from round 8; their scream works as written.

**Step 51: The Gasbag**
- 51.1 A bloated special with gas-filled sacks under its tunic. Slow.
- 51.2 When killed (or when it reaches you) it bursts: a yellow-green gas cloud for 10 s that hurts and makes you cough; zombies are immune.
- 51.3 Shooting it from range is the answer; melee is a mistake.
- 51.4 Add it to the `ROUNDS` table (Step 34), add a `?debug` spawn key, and re-run `npm run sim` to check nothing jumps.
- **Done when:** Gasbags appear in gas rounds and from round 6; the cloud works and is cheap.

**Step 52: Gas rounds (special rounds)**
- 52.1 Every 6–8 rounds (random) is a gas round: a siren and a gong, a yellow-green gas cloud rolls in with the fog, and only Gasbags (Step 51) and runners come.
- 52.2 Without a gas mask you cough, aim sways and you slowly lose health. Gas masks are bought at the HQ dugout (750) or picked up on dead squad men.
- 52.3 The round ends with a guaranteed Resupply drop.
- 52.4 Gas cloud is a few big fog sprites plus a screen tint, cheap on phones.
- **Done when:** a gas round plays start to finish; the mask works.

**Step 53: The Stalker**
- 53.1 A fast, low, skinny special that circles in the fog, dodges sideways when aimed at, and pounces.
- 53.2 A pounce pins you; mash melee / fire to throw it off or a squad man shoots it. Pinned too long = downed.
- 53.3 A low growl gives it away before it pounces.
- 53.4 Add it to the `ROUNDS` table (Step 34), add a `?debug` spawn key, and re-run `npm run sim` to check nothing jumps.
- **Done when:** Stalkers appear from round 12; pins can be escaped.

**Step 54: The Brute (tank upgrade)**
- 54.1 Today's tank gets armour: pieces of steel plate and a trench helmet you can shoot off (each piece has health and falls with a clang).
- 54.2 It charges in a straight line after a roar; the charge knocks you down and breaks barricades in one hit.
- 54.3 Sidestep the charge; it stumbles into walls and is stunned for 2 s.
- 54.4 Add it to the `ROUNDS` table (Step 34), add a `?debug` spawn key, and re-run `npm run sim` to check nothing jumps.
- **Done when:** armour pieces fall off; charge and stun work.

**Step 55: The Mudborn (boss)**
- 55.1 A huge figure made of mud, wire and bodies that rises from a shell crater on round 15 (and every 10 rounds after).
- 55.2 Weak spots: glowing parts in its chest and back. It throws mud bombs, pulls wire to trap you, and calls crawlers.
- 55.3 Health bar at the top while it lives. Killing it drops guaranteed Resupply and Sharp Steel and 2000 Pay.
- 55.4 Keep its triangle count under 60k and LOD it.
- 55.5 Add it to the `ROUNDS` table (Step 34) and re-run `npm run sim`.
- **Done when:** the boss fight works from start to finish in a debug game (`?debug` hotkey to spawn).

**Milestone 2 gate:** stop here (rule 12).

## MILESTONE 3: Last Stand (Steps 56–85)

### Phase F: The Last Stand loop, looting and supplies (Steps 56–63)

**Step 56: Last Stand, bare bones**
- 56.1 Unlock **Last Stand** on the mode screen (marked "early"). It uses the same trench, squad and waves, plus the `campaignDay` / `campaignNight` states from Step 4.
- 56.2 A night: about 12 minutes, starting at dusk and ending at dawn (for now just a timer and a simple light change; Step 57 makes it beautiful). Zombies come in a steady flow instead of numbered waves. Dawn ends the night.
- 56.3 A day screen between nights with placeholder tabs (Supplies, Squad, Base, Raids, Orders) and a **Stand to** button that starts the next night. Squad deaths carry over between nights.
- 56.4 The campaign saves at the start of each day (Step 5's save system, its own key and version); **Continue** on the title screen.
- 56.5 Debug: `?debug` hotkey `J` jumps to dawn. Lose when the player and every squad man are dead.
- 56.6 Unit test the campaign state (night count, save round trip).
- **Done when:** you can play a night, reach the day screen, stand to again, quit, and continue from the title screen.

**Step 57: Night, dawn and weather in Last Stand**
- 57.1 A Last Stand night lasts about 12 minutes of play: dusk, deep night, the small hours (worst), dawn.
- 57.2 Sky, fog, light and sound shift through the night using the `fogline` preset values as night and a new dawn preset.
- 57.3 Weather each night is rolled: clear, rain (louder background, hides your footsteps, more mud wear), heavy fog (sight down), storm (lightning lights the field).
- 57.4 Dawn ends the night: zombies fall back into the fog, you go to the day screen (Step 56).
- **Done when:** a full night plays through to dawn with the light changing smoothly.

**Step 58: Inventory with weight**
- 58.1 Add `src/game/inventory.ts`: items with weight and stack size; carry limit 18 kg (more with the pack, Step 63), slowed down when over.
- 58.2 Inventory screen: a simple list grouped by type (weapons, ammo, medical, food, materials, quest), big touch rows on phones, drag or tap to use / drop / equip.
- 58.3 Opens from the pause button or `Tab` / `I`; the game keeps running in Last Stand (so it's tense), pauses in Hold the Line.
- 58.4 Unit test weight, stacking and limits.
- **Done when:** the inventory works on phone and desktop.

**Step 59: Searching**
- 59.1 Searchable things: crates, dugout shelves, packs on dead soldiers in no-man's-land, the ruin's cupboards.
- 59.2 Hold use to search (2–4 s); searching makes a small noise; quick-search is faster but louder.
- 59.3 Searched things are marked (lid open, dark tint) so you don't search twice.
- **Done when:** searching gives loot and marks the spot.

**Step 60: Loot tables**
- 60.1 `src/game/loot.ts`: loot tables by place (trench crate, officer's dugout, dead soldier, farm cupboard, crashed plane, artillery position) and by rarity.
- 60.2 Late nights give better loot but nests and specials guard it.
- 60.3 Unit test that each table only gives real items and that rare items stay rare over 10,000 rolls.
- **Done when:** loot matches the tables in tests and in play.

**Step 61: Five supplies**
- 61.1 Section supplies (shared by the whole squad): food, medicine, ammunition, materials (timber, sandbags, wire), fuel.
- 61.2 Each night the squad uses food and fuel; fights use ammunition; building uses materials; the Aid Post uses medicine.
- 61.3 A supplies bar on the day screen shows each with days left.
- **Done when:** supplies go up with loot and down each night as written.

**Step 62: Crafting**
- 62.1 Add `src/game/crafting.ts` with recipes: bandage (cloth), splint, petrol bomb (bottle, petrol, rag), demolition charge (explosive, timer), sandbag (sack, earth), wire coil (wire), repair kit, gun cleaning kit, rifle ammo (casings, powder, lead) at the Workshop.
- 62.2 Some recipes need a facility (Workshop, Aid Post, Kitchen); simple ones can be made anywhere.
- 62.3 Crafting screen lists what you can make now first.
- 62.4 Unit test recipes.
- **Done when:** each recipe can be made from the right items.

**Step 63: Base storage and packs**
- 63.1 A supply dump in the support line holds everything the section owns; anything you carry back is added when you drop it there.
- 63.2 Packs (haversack, large pack) raise your carry limit; found on raids.
- **Done when:** loot carried back shows up in section supplies.

### Phase G: Base facilities (Steps 64–67)

**Step 64: Facility slots**
- 64.1 Add `src/game/base.ts`: fixed slots along your section of the line (6 small, 3 large) where facilities can be built from materials in the day screen.
- 64.2 Each facility has levels 1–3, a build cost and a daily upkeep (fuel / food / medicine).
- 64.3 Building shows a short work animation in the next night (soldiers hammering) and the facility model appears.
- 64.4 Unit test costs, upkeep and slot limits.
- **Done when:** facilities can be built and upgraded in a test campaign.

**Step 65: Aid Post**
- 65.1 Heals wounded squad men between nights, treats bites before they turn, makes serum for Trench Rot (level 2), splints (level 1).
- 65.2 Model: stretchers, a red-cross-free medical crate (no real-world emblems), lanterns.
- **Done when:** injured men heal faster with it; serum can be made.

**Step 66: Workshop**
- 66.1 Repairs guns and melee weapons, makes mods, ammo and demolition charges.
- 66.2 Model: bench, vice, tools, sandbag walls.
- **Done when:** repairs and crafting at the Workshop work.

**Step 67: Field Kitchen, stores and bunks**
- 67.1 Kitchen: turns food into hot meals (less food used per night, + nerve once Step 71 exists) and rations for raids. Level 2 adds a rum store (nerve item).
- 67.2 Bunks: each soldier needs one; no bunk means tired and shaken (once Steps 70–71 exist). Dugout bunks (large slot) sleep 8; trench shelters (small slot) sleep 3.
- 67.3 Models built from existing kit (stoves, dixies, bunks from the HQ dugout).
- **Done when:** the kitchen lowers food use; a bunk shortage shows as a problem on the day screen.

### Phase H: Survival (Steps 68–73)

**Step 68: Wounds and bandages**
- 68.1 Add `src/game/wounds.ts`. A zombie hit gives a wound on the body part it hit: scratch (common), cut (bleeds) or bite (rare, worse on later rounds and from Stalkers).
- 68.2 Cuts bleed (health drains slowly) until bandaged. Bandaging takes 3 s, can't shoot meanwhile.
- 68.3 A small body outline in the pause / inventory screen shows each wound.
- 68.4 Hold the Line: bandages drop from zombies sometimes and cost 250 at the HQ dugout. Last Stand: from loot and crafting.
- 68.5 Unit test wound rolls and bleed rates.
- **Done when:** wounds appear, bleed and can be bandaged.

**Step 69: Trench Rot (infection)**
- 69.1 A bite starts Trench Rot: a timer (Last Stand: 2 nights; Hold the Line: 6 rounds). As it grows: slight green screen edge, coughing, less max stamina, then less max health.
- 69.2 Cure: a serum made at the Aid Post (Step 65) from medicine plus a sample taken from a Howler or Gasbag, or found rarely.
- 69.3 If the timer runs out: you die and turn (Last Stand: you switch to another squad man, Step 77).
- 69.4 Settings: Trench Rot on / off for Hold the Line.
- **Done when:** a bite starts the timer; the serum cures it.

**Step 70: Hunger, thirst and tiredness (Last Stand only)**
- 70.1 Add `src/game/needs.ts`: hunger, thirst and tiredness from 0 to 100, rising slowly over a night.
- 70.2 Eating rations, drinking from a water can and sleeping in a bunk (between nights) bring them down.
- 70.3 High levels lower stamina, increase sway, and finally drain health. Never punishing in under 10 minutes of play.
- 70.4 Unit test rates and effects.
- **Done when:** needs rise and fall as written over a test night.

**Step 71: Nerve (morale and panic)**
- 71.1 Your nerve drops when a squad man dies near you, in thick fog, in darkness, near Howlers and when hurt; it rises near lanterns, near squad men, after kills and with a tot of rum (Last Stand item).
- 71.2 Low nerve: more aim sway, slower reloads, muffled sound, heartbeat. Very low: hands shake.
- 71.3 Squad men have nerve too (Step 74) and fire less accurately when shaken.
- **Done when:** nerve changes and its effects are clear but not annoying.

**Step 72: Status icons**
- 72.1 Small status icons on the right edge (original simple pictograms): bleeding, Trench Rot, hungry, thirsty, tired, shaken, gassed, out of breath.
- 72.2 Each has 3 levels (pale, amber, red), appears only when it matters, and a tap / hover tells what it means.
- 72.3 Same thin, off-white style as the rest of the HUD.
- **Done when:** icons appear and clear correctly; they don't clutter the phone screen.

**Step 73: Durability and jams (Last Stand only)**
- 73.1 Guns and melee weapons have condition (100 → 0). Each shot or swing wears them; mud and rain wear them faster.
- 73.2 Below 30% guns can jam (clear with reload button, short animation); melee weapons can break.
- 73.3 Repair at the Workshop (Step 66) or with a repair kit.
- 73.4 Off in Hold the Line.
- **Done when:** condition shows in the inventory; jams happen and clear.

### Phase I: The squad as a community (Steps 74–78)

**Step 74: The squad as a community**
- 74.1 Turn the 24 riflemen into real people in Last Stand: name, two traits (e.g. Steady, Jumpy, Strong, Good Cook, Ex-Miner, Medic, Sharpshooter, Drinker), skills (Step 75), health, nerve, wounds, bunk.
- 74.2 Traits change things: a Medic makes the Aid Post better, a Sharpshooter hits more, a Jumpy man panics in fog.
- 74.3 A squad screen in the day lists everyone with traits and status.
- 74.4 The dead stay dead (permanent). New men arrive only when rescued or after some nights.
- 74.5 Hold the Line keeps today's simple squad.
- **Done when:** traits change behaviour in a way you can see in numbers.

**Step 75: Skills by doing**
- 75.1 Each soldier has skills that grow by using them: Marksmanship, Close Combat, Fitness, Building, First Aid, Scrounging, Cooking.
- 75.2 Each level gives a small boost (e.g. Marksmanship: less sway). Max level 5.
- 75.3 Training manuals (loot) speed up learning a skill.
- 75.4 Unit test XP and level curves.
- **Done when:** using a skill raises it over a night; boosts apply.

**Step 76: Squad orders**
- 76.1 Point at a spot and give orders: hold here, follow me, guard this barricade, man the gun, cease fire (for stealth).
- 76.2 Take one man on raids as a companion who follows, covers, and searches.
- 76.3 Simple command wheel on phone (hold the context button with nothing to use).
- **Done when:** each order works; a companion follows on a raid and comes back.

**Step 77: Play as someone else**
- 77.1 In Last Stand you can switch to any living squad man at the day screen; his traits and skills come with him.
- 77.2 If you die or turn, you take over the next man in line; the campaign ends only when the last man falls.
- 77.3 The third-person model swaps to that man's model (reuse soldier models and recipes).
- **Done when:** switching and taking over after death both work.

**Step 78: Turned squad men**
- 78.1 A squad man who is bitten (Step 68) and not treated at the Aid Post turns into a zombie after a while, in the trench.
- 78.2 Call-out warns: "Hughes was bitten!" and later "Hughes has turned!"
- 78.3 Hold the Line: off unless a setting is on. Last Stand: on.
- **Done when:** a bitten man turns if not treated and doesn't if treated.

### Phase J: Defences, raids and objectives (Steps 79–85)

**Step 79: Lookout post and searchlight**
- 79.1 A raised lookout with a hand-cranked searchlight (needs fuel and power).
- 79.2 The beam sweeps no-man's-land; zombies in the beam are outlined for a moment; Stalkers hate it.
- 79.3 You can take control of it like the mounted guns.
- 79.4 One spot light only, cheap cone mesh with soft edges.
- **Done when:** the beam reveals zombies in fog; perf check passes.

**Step 80: Defences you place**
- 80.1 In the day screen, place defences in fixed sockets: extra wire belts, sandbag walls, a mounted gun (third one), mines, petrol pits.
- 80.2 Defences get damaged during nights and need materials to repair.
- 80.3 Zombies path around or through them (nav update).
- **Done when:** placed defences appear in the night and take damage.

**Step 81: Raids over the top**
- 81.1 Last Stand: at the start of each night, choose up to 2 raid targets on a field map: crashed observation plane, abandoned artillery position, ruined church, the farm, an enemy listening post, a nest.
- 81.2 Build each target as a small set piece in no-man's-land or just beyond it (fog hides the distance; reuse field props).
- 81.3 Go out via the over-the-top ladders, search, and come back before the small hours, when the Big Push of the night starts.
- 81.4 Taking a squad man along (Step 76) helps but risks him.
- **Done when:** two raid sites exist and can be looted and returned from.

**Step 82: Field map and compass**
- 82.1 A small compass strip at the top of the screen with markers for the trench, raid targets and the crate (Hold the Line).
- 82.2 A field map screen (hand-drawn style, original) with known places and your position.
- **Done when:** markers point the right way in both views.

**Step 83: Nests**
- 83.1 In Last Stand, 3–5 nests grow in no-man's-land: a pulsing mound in a crater, wreathed in bodies and wire. Each one sends extra zombies each night.
- 83.2 Destroy a nest by placing a demolition charge (crafted or found) and surviving the swarm until it blows.
- 83.3 Every nest destroyed lowers zombie numbers for the rest of the campaign; killing all of them is one way to win (Step 85).
- **Done when:** a nest can be found, blown up, and its effect shows in numbers.

**Step 84: Orders from HQ (daily missions)**
- 84.1 Each day, 1–3 optional orders arrive on the field telephone: rescue a lost patrol, recover a dispatch case from the plane, repair the wire by dawn, blow a nest, hold 3 barricades all night.
- 84.2 Rewards: supplies, a new soldier, a rare weapon, a medal.
- 84.3 Failing an order costs nerve, not the campaign.
- **Done when:** orders are offered, tracked in the HUD objective line, and rewarded.

**Step 85: Last Stand campaign loop**
- 85.1 Finish the day screen from Step 56: supplies, squad, facilities, raid choice, build queue, orders from HQ, all as real tabs. "Stand to" starts the night.
- 85.2 A campaign is 14 nights. Night 14 is the Big Push: a huge attack with a Mudborn.
- 85.3 Win: survive night 14, or destroy every nest earlier and hold one more night. Lose: last man falls.
- 85.4 Check the save covers everything added since Step 56 (supplies, squad, facilities, inventory, skills, nests); bump the save version with a migration and test it.
- 85.5 Remove the "early" mark from Last Stand on the mode screen.
- **Done when:** a debug campaign can skip nights and reach both a win and a loss.

**Milestone 3 gate:** stop here (rule 12).

## MILESTONE 4: Screens, sound, balance and release (Steps 86–100)

### Phase K: Progression and screens (Steps 86–93)

**Step 86: Medals and unlocks**
- 86.1 Medals for feats (hold 10 rounds without going down, finish the Signal Quest, win Last Stand, 100 head shots in a game, kill the Mudborn with melee).
- 86.2 Medals unlock cosmetic things only: soldier faces, helmet covers, gun finishes, title-screen scenes. No pay-to-win.
- 86.3 Records screen: best round, best campaign, total kills, medals.
- **Done when:** medals save and unlock their items.

**Step 87: Difficulty**
- 87.1 Three difficulties for both modes: **Quiet Sector**, **Hot Sector**, **The Salient**. They change zombie health, specials, supplies, Trench Rot speed and squad accuracy (all in a `DIFFICULTY` table).
- 87.2 Shown on the mode screen with one-line descriptions.
- **Done when:** each level changes the numbers in the table; simulation shows the expected gap.

**Step 88: End screens**
- 88.1 Hold the Line game over: rounds held, Pay earned, kills, head shots, accuracy, men standing, quest done, medals earned.
- 88.2 Last Stand end: "You held for N nights", men lost by name, nests destroyed, orders done. Short epitaph line, original wording.
- 88.3 Share a screenshot of the end card (browser share sheet on phones; download on desktop).
- **Done when:** both end screens show the right numbers.

**Step 89: Hold the Line extras**
- 89.1 Local top-10 table of runs.
- 89.2 Daily Challenge: same fog, map seed, crate odds and drops for everyone on the same date (seeded random); best daily score saved.
- 89.3 A "Start at round 10" option once you've reached round 20.
- **Done when:** two runs on the same date with the same inputs roll the same crate weapons.

**Step 90: HUD pass**
- 90.1 Lay out everything added: Pay, round counter (drawn as chalk tally marks for rounds 1–5, then a number), ammo, health, stamina, tonic icons, drop timers, status icons, objective line, compass.
- 90.2 Follow the style guide: thin, off-white, semi-transparent, small. Nothing bright or cartoony. Hide what isn't needed (e.g. stamina when full, compass in Hold the Line until the ruin is open).
- 90.3 A "HUD size" setting (small / normal / large).
- 90.4 Screenshot every HUD state on phone portrait, phone landscape and desktop.
- **Done when:** screenshots show nothing overlapping and the crosshair always clear.

**Step 91: Menus**
- 91.1 Mode screen, difficulty, loadout (Hold the Line start gun choice once unlocked), day screen tabs (Supplies, Squad, Base, Raids, Orders), inventory, crafting, field map.
- 91.2 One look for all of them: dark paper and ink, typewriter-style headings (a CC0 or system font), big touch targets.
- 91.3 Back button / swipe and controller B always go back one screen.
- **Done when:** every menu can be reached and left on phone, mouse and controller.

**Step 92: Accessibility**
- 92.1 Subtitles for call-outs, officer lines and key sounds (with who is speaking).
- 92.2 Colour-blind options for hit markers and status icons (shape as well as colour).
- 92.3 Text size, aim assist strength, screen shake strength, film grain on/off, flashing lights reduced (flares, lightning, Storm Coil).
- 92.4 Gore setting covers all new effects (Brute plates, Mudborn, flame deaths).
- **Done when:** each option works and saves.

**Step 93: Phone layout pass**
- 93.1 Check every screen and the HUD on 360×640, 390×844, 430×932 and a tablet 820×1180, portrait and landscape. Respect safe areas (notches).
- 93.2 Buttons that appear only when needed (MG, TAKE, GRENADE, MELEE, context) never cover the move stick or fire button.
- 93.3 Thumb reach: the most used buttons sit within thumb reach in landscape.
- **Done when:** screenshots for each size are saved in `reference/phone/` and look clean. Mark NEEDS PHONE TEST for a real-hand check.

### Phase L: Sound and atmosphere (Steps 94–96)

**Step 94: Sounds for the new systems**
- 94.1 Buy chime (original, made in code or CC0), not-enough-Pay buzz, barricade tear and repair, gate opening, crate roll and move, generator start and hum, tonic gulp, armourer grinding, drop pick-ups, trap sounds, gas siren, special zombie voices, boss roar, quest radio static.
- 94.2 Use CC0 recordings where allowed (credit each in `CREDITS.md`), code-made otherwise; stay inside the audio voice limits in `audio.ts`.
- 94.3 Keep total audio download under 3 MB.
- **Done when:** every new action has a sound; audio size under 3 MB.

**Step 95: Music that follows the fight**
- 95.1 Music intensity layers: calm (breaks, day screen), tense (round start, fog thick), fight (many zombies close), boss.
- 95.2 Round start and round end stingers (original).
- 95.3 Smooth cross-fades; Music slider still controls all of it.
- **Done when:** music changes with the fight without sudden cuts.

**Step 96: Fog and light pass**
- 96.1 Fog rolls in as a visible wall at the start of each round, then settles; thicker in later rounds and in the small hours of Last Stand.
- 96.2 Visible beams for the searchlight and flares through fog (cheap cone sprites).
- 96.3 Dawn: low warm light and lifting fog at the end of a Last Stand night and at the Signal Quest ending.
- 96.4 Compare to `reference/baseline/` screenshots: the mood must stay dark, green-grey, with warm fire light.
- **Done when:** new screenshots in `reference/look/` show the fog, beams and dawn; perf check passes.

### Phase M: Speed, balance and release (Steps 97–100)

**Step 97: Performance pass**
- 97.1 Run `npm run perf` in the busiest moments: a round 20 fight, a gas round, a boss fight, a flamethrower burn, a Last Stand night with all defences.
- 97.2 Fix anything over budget: pooling, instancing, merging, LOD distances, fewer shadow casters, lower update rates for far things.
- 97.3 Make sure Low graphics is smooth on a weak phone (fewer zombies alive, no shadows, lower resolution, fewer particles).
- **Done when:** every busy view passes `npm run perf`. Mark NEEDS PHONE TEST for a real-phone fps check.

**Step 98: Balance and bug bash**
- 98.1 With `npm run sim` (Step 33; extend it for Last Stand here if it can't run campaigns yet), run 100 simulated Hold the Line games and 20 simulated Last Stand campaigns per difficulty; write `reference/balance.md` with results.
- 98.2 Tune so: Quiet Sector Hold the Line averages round 15+ for a steady player; The Salient averages round 8–10; on Hot Sector a steady player lasts about 12–18 rounds without upgrades and 25+ with them. Last Stand on Hot Sector is winnable in about 1 in 3 runs.
- 98.3 Play through every feature with `?debug` and fix what breaks. List anything left in `PROGRESS.md`.
- **Done when:** balance results match the targets (or the note explains the gap); no known crash.

**Step 99: Tests and docs**
- 99.1 Make sure every logic file added by this plan has a test and `npm test` covers them all.
- 99.2 Update `HANDOFF.md`: new systems, files, tuning tables, hooks, how to test each with `?debug`.
- 99.3 Update How to play (in game) for both modes, briefly.
- 99.4 Update `CREDITS.md` with every new CC0 asset.
- **Done when:** docs match the game; tests cover the new logic.

**Step 100: Release candidate (no deploy)**
- 100.1 Run `npm run check`, `npm test`, `npm run build`, `npm run perf`, `npm run package`. Check the zip: under itch.io limits (1000 files, 500 MB), loads in a sub-folder iframe with no missing files, first load size noted.
- 100.2 Take a final screenshot set (title, mode screen, Hold the Line round 10, crate, bench, boss, Last Stand day screen, a raid, dawn) into `reference/release/`.
- 100.3 Write `RELEASE_NOTES.md`: what Fogline has now, how to play each mode, known limits, what to test on a real phone.
- 100.4 Set `PROGRESS.md` to show all 100 steps finished and `Done: 100/100`.
- 100.5 Commit `Step 100: Release candidate`, push, and give Timothy a 10-line summary. **Do not deploy.**
- **Done when:** all commands exit 0 and PROGRESS.md shows 100/100.

**Milestone 4 gate:** stop here (rule 12). Fogline is a release candidate; Timothy decides about deploying.

---

## 6. The /goals (one per milestone; paste in auto mode)

Claude Code's `/goal` command takes a finish condition. After every turn a separate checker reads the conversation and decides whether the condition is met; if not, Claude Code starts another turn on its own. The checker can't open files, so the condition asks Claude Code to show the proof in the chat. Type `/goal` alone to see progress, `/goal clear` to stop.

Paste the goal for the milestone you're on. Change nothing else; each one stops at its gate.

**Milestone 1 (Steps 1–35):**
```
/goal Steps 1 to 35 of FOGLINE_MASTER_PLAN.md are finished, in order, following the plan's section 3 rules. A step counts as finished only when PROGRESS.md marks it DONE, DONE (PARTIAL) with a written reason, or NEEDS PHONE TEST with a one-line test for Timothy, and it is committed as "Step N: <title>" and pushed to the branch named in PROGRESS.md after npm run check, npm test and npm run build all exit 0 (and npm run perf, from Step 8, when the step added anything to the scene). Work one step per turn: read PROGRESS.md, do the first unfinished step and all its sub-steps, run its checks, update PROGRESS.md (including the Next up line) and HANDOFF.md, commit and push, then end the turn with "Step N done - X/100" and the last lines of the check, test and build output. Must hold the whole time: Hold the Line stays playable after every step; never edit the Elemental Bastions or character-forge repos; never deploy anywhere; no names, art, sounds, music or logos copied from other games (original or CC0 only, credited in CREDITS.md); stay inside the phone budget in section 3 rule 4. If a step fails the same way 3 times, mark it DONE (PARTIAL) with the reason and move on; if this milestone collects more than 3 DONE (PARTIAL) steps, stop and report instead. The goal is met only when, in the final turn, you print the PROGRESS.md rows for Steps 1 to 35 with none TODO or IN PROGRESS, every NEEDS PHONE TEST line and DONE (PARTIAL) reason, show that npm run check, npm test, npm run build and npm run perf each exit 0, and show git status clean with the "Step 35" commit pushed. Then stop and do not start Step 36. Or stop after 120 turns and report the last finished step.
```

**Milestone 2 (Steps 36–55):** the same text with `1 to 35` → `36 to 55`, `"Step 35" commit` → `"Step 55" commit`, `do not start Step 36` → `do not start Step 56`, and `120 turns` → `80 turns`.

**Milestone 3 (Steps 56–85):** the same text with `56 to 85`, `"Step 85" commit`, `do not start Step 86`, `120 turns`.

**Milestone 4 (Steps 86–100):** the same text with `86 to 100`, `"Step 100" commit`, replace `Then stop and do not start Step 36.` with `Also print "Done: 100/100".`, and `60 turns`.
