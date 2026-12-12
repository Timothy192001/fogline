FOGLINE GENRE MASTER PLAN for Claude Code: Survival, the Chronicle (time-travel zombie eras), Holdfast (modern colony) and a shared AI Director
Owner: Timothy Campbell. Written Dec 11, 2026 by Jarvis. Repo: Timothy192001/fogline (public, main auto-publishes to https://timothy192001.github.io/fogline/).
Copy this whole file into Claude Code in the repo folder. In Step 0 you save it into the repo as GENRE_MASTER_PLAN.md so any new chat can continue from it.

=====================================================================
PART 1. WHAT THIS PLAN IS
=====================================================================
Fogline is already a big game. Do not rebuild anything that exists. This plan adds four things on top of it, built from shared parts so it does not explode in size:

1. THE DIRECTOR (shared by every mode): a Left 4 Dead style pacing brain that watches how intense things are for the player and decides when the next rush, special zombie or quiet moment comes. Plus "Omens": a small deck of modifier cards the Director deals each night or round (Back 4 Blood idea).
2. HOLDFAST (the modern era): a survival colony builder. You are one survivor in a small modern town. Recruit survivors, give them jobs, build and wall a town, research, push out into nearby blocks, and survive announced swarms (State of Decay 2 + They Are Billions + 7 Days to Die horde nights). It is its own lazy-loaded mode, like Blighthold.
3. ENDURE (survival mode on the WW1 map): Project Zomboid and 7 Days to Die rules on the existing Fogline battlefield. Alone, endless days, needs, finite loot, noise heat, horde nights every 7th day, injuries and infection, "You survived N days".
4. THE CHRONICLE (time-travel campaign): one story that strings the eras together: WW1 (Fogline, exists), Medieval (Blighthold, being built by another chat), WW2 (new, small chapter), Modern (Holdfast). Each era has its own weapons, zombie types and set piece, tied together by the fog itself. Plus ERA ROUNDS: CoD-Zombies style endless rounds on any era's map using that era's weapon pack.

Reference games and the exact things we borrow (systems and numbers only; never copy names, logos, characters, maps, art, sounds, music, UI layouts or text):
- Call of Duty Zombies: points per hit/kill/headshot/melee and repairs, wall buys, random box that relocates, perk drinks, upgrade machine, power switch, drops, Easter-egg quest, rounds that scale. Fogline already has all of this in Hold the Line (Pay, racks, Quartermaster's Crate, Field Tonics, Armourer's Bench, drops, Signal Quest). We only reuse it as "era packs".
- Left 4 Dead: the AI Director (Mike Booth, AIIDE 2009): survivor intensity, Build Up / Sustain Peak 3-5 s / Peak Fade / Relax 30-45 s, mobs every 90-180 s mostly from behind, specials from places you cannot see, bosses dealt from a shuffled deck with no repeats, "adjust pacing, not difficulty". Specials each exist to punish one habit (Hunter: lone wolves; Smoker: tight groups; Boomer: shooting everything; Witch: stealth; Tank: halts momentum).
- Back 4 Blood: the Director deals corruption cards each level that change the rules for that level.
- Project Zomboid: needs with 4 levels each, wound type rolled by facing (front safer than behind), infection chance 7% scratch / 25% laceration / 100% bite, finite world loot, a one-off loud world event around day 6-9 that drags zombies across the map, services shutting off between day 0 and 30, "You survived N days".
- 7 Days to Die: horde night every 7th day 22:00-04:00 where zombies know where you are and dig, climb and break in; game stage = (level + days alive) x 1.2; a heat map where fires, forges and workbenches raise heat in 16 m cells and too much heat sends a screamer scout, then a horde to the source.
- State of Decay 2: named survivors with traits, standing Recruit -> Citizen -> Hero, one Hero becomes leader of one of 4 types that unlocks a leader building, morale -100..+100 made of lasting and timed modifiers, about 1 food per survivor per day, outposts with a safe radius, plague-heart nests where each one destroyed makes the rest tougher.
- They Are Billions: colony survival, swarms on a known schedule announced with a direction and countdown, small unannounced raider groups later on, a final swarm from every edge, a building reached by zombies turns its workers into zombies, noise from the colony pulls the dead.
- Dying Light: day/night with a much more dangerous night that pays more if you stay out; night-only fast hunters with sight cones; UV light pushes them back; a dawn rank (unseen / seen / chased).
- Days Gone: hordes of 50-500 that sleep by day and move at night, cheap far members that switch to full ones near you, 8 body types x scale 0.9-1.1 x several walk cycles so they never look cloned, a front line kept wide so you cannot line them up, an awareness ring that grows as the horde frenzies so nobody straggles, chokepoints and explosive barrels.
- World War Z: swarms of hundreds that pile into climbing pyramids at walls; short setup phases to place defences before a swarm event.
- The Last of Us: infected stages (fresh fast, then slower but deadly), a blind special that hunts by sound and kills in one grab unless you have a shiv, bottles and bricks thrown as noise lures, one crafting pool shared by different recipes so every craft is a choice.
- Dead Rising: a clock you can see with timed side-rescues, survivors you escort home, combo weapons from two items.
- DayZ: separate blood and shock values (shock knocks you out), food and water full means you heal.
- Zombie Army 4: readable specials (shielded thrower that peeks every few seconds, sprinting bomber with a short fuse you can shoot early, low fast pack creeper), executions that give health back.

=====================================================================
PART 2. RULES FOR CLAUDE CODE (read every time you start a turn)
=====================================================================
R1. GIT FIRST. Your first commands every session: `git checkout main && git pull --ff-only origin main && git log --oneline -15`. Then `git checkout -B claude/genre` if the branch does not exist, or `git checkout claude/genre && git merge --no-edit origin/main` if it does. Before EVERY phase, and before every merge, pull again (`git fetch origin && git merge --no-edit origin/main` into claude/genre). Never force-push, never rewrite pushed history, never push to any other branch name. If a merge conflicts in a file another chat owns (R4), keep their version, redo your change on top, and say so in the commit message. If you cannot resolve it cleanly, stop and tell Timothy in plain English.
R2. READ BEFORE YOU BUILD (first session, and skim again at each phase start): HANDOFF.md (source of truth for every system), PROGRESS.md and FOGLINE_MASTER_PLAN.md (Fogline plan; 81/100 done on Dec 11, Steps 82-100 still to do), BLIGHTHOLD_PROGRESS.md and BLIGHTHOLD_MASTER_PLAN.md (another chat; 28/130 done on Dec 11), GRAPHICS_PLAN.md, reference/STYLE_GUIDE.md, CREDITS.md, src/main.ts, src/game/state.ts, src/game/save.ts, src/game/events.ts, src/game/rules/rounds.ts, src/game/rules/campaign.ts, src/game/rules/people.ts, src/game/rules/skills.ts, src/game/rules/supplies.ts, src/game/needs.ts, src/game/rules/nerve.ts, src/game/rules/rot.ts, src/game/wounds.ts, src/game/rules/packs.ts, src/game/rules/perception.ts, src/game/rules/nav.ts, src/game/rules/raids.ts, src/game/rules/defences.ts, src/game/rules/drops.ts, src/game/rules/crate.ts, src/game/rules/tonics.ts, tools/sim.ts, tools/perf-check.cjs, src/blight/mode.ts (the lazy chunk pattern), src/blight/impostor.ts (8-view impostor crowd). If a realism chat (branch claude/realism, REALISM_PROGRESS.md) exists, read its progress too and do not redo its stages (light, environment, materials, people, animation, horde movement looks, atmosphere, gore).
R3. REUSE, DO NOT REBUILD. Every new mode must use the existing systems: state machine, save file pattern (SafeStore), event bus and noise events, Pay/Wallet, interaction system, inventory with weight, searching, loot tables, five supplies, crafting, facilities, Aid Post, wounds, Trench Rot, needs, nerve, status icons, durability, people/traits/skills, squad orders, play-as-someone-else, defences you place, raids, specials (Howler, Gasbag, Stalker, Brute, Mudborn), packs and hearing, the simulator, the perf script. Where a new mode needs a variant, add a config table or a small adapter; do not fork a file. If a rule file needs a new option, add it with a default that keeps today's behaviour byte-for-byte (prove it with the existing tests plus one new test).
R4. FILE LANES (other chats may be running at the same time).
   - Blighthold chat owns src/blight/, public/blight/, tools/blight/, BLIGHTHOLD_*.md. You never edit these, except the single hook in Step E9, and only once BLIGHTHOLD_PROGRESS.md shows Step 120 not TODO.
   - Fogline plan chat owns everything its Steps 82-100 touch while it is running. Files you may create freely: src/genre/ (shared rules and parts), src/director/ (Director), src/survive/ (Endure), src/chronicle/ (Chronicle), src/eras/ww2/, src/eras/modern/ (Holdfast), public/eras/, tools/genre/, reference/genre/, GENRE_*.md. Existing files you may touch with SMALL, flagged edits (say "lane:" in the commit message and note it in HANDOFF): src/main.ts (routes), src/game/state.ts (Mode type), the mode screen file, src/game/waves.ts and src/game/game.ts (Director hooks, the Endure mode switch), src/game/rules/*.ts (new optional parameters only), tools/sim.ts, tools/perf-check.cjs (new views), package.json (new scripts), HANDOFF.md and CREDITS.md (your own "Genre plan" section only).
   - START GATES: Phases 0, A, B and C may start any time. Phases D, E and F change the Fogline game itself, so they start only when PROGRESS.md shows Fogline Steps 82 to 89 as not TODO and not IN PROGRESS, or when Timothy tells you the Fogline chat is stopped. If a phase is blocked by its gate, write BLOCKED (gate) on its rows, skip to the next unblocked phase, and come back later. If every remaining phase is blocked, stop and tell Timothy.
R5. PHONE FIRST. Phones run Medium or Low. Budgets: Fogline WW1 views stay inside reference/perf-budget.json (480k triangles / 270 draw calls on phone Medium). New modes get their own budget file reference/genre/perf-budget.json: Holdfast and WW2 at or under 350k triangles and 220 draw calls on phone Medium in the busiest view, Low at or under 180k / 140. Never make Fogline's first load heavier: every new mode is a lazy chunk imported only after its mode is picked (copy the blight pattern in src/main.ts and extend tools/blight/no-static-import.mjs's idea in a new tools/genre/no-static-import.mjs that npm test runs). Max skinned zombies within 25 m: 24 on Medium, 14 on Low; everything further away is an impostor or vertex-animation crowd (Step A5). Game logic per frame for the whole crowd must stay O(n) with no per-zombie path search more than 3 times a second near and once a second far (copy NAV.repath numbers).
R6. PURE RULES. Every new rule with no picture (Director, Omens, heat map, horde night tables, needs, wound rolls, colony economy, morale, jobs, research, swarm schedule, era packs, chronicle save) lives in a plain .ts file that does not import three and does not touch document, window or localStorage, with a *.test.ts beside it run by npm test (Node --experimental-strip-types: no enums, no constructor parameter properties, imports end in .ts). Every new tuning number goes in an UPPERCASE table at the top of its file with a "Tim:" comment, and gets listed in HANDOFF's "Things Tim can change easily".
R7. CHECKS FOR EVERY STEP: `npm run check`, `npm test`, `npm run build` all exit 0; from Step A1 on also `npm run perf` and `npm run genre:perf` when the step added anything to a scene. Paste the last lines of each into your reply. Then update GENRE_PROGRESS.md and commit on claude/genre with the message `Genre <step id>: <title>` and push claude/genre (`git push origin claude/genre`).
R8. MERGE TO MAIN ONLY AT THE END OF A PHASE, and only when ALL of these pass on the merged result: npm run check, npm test, npm run build, npm run perf, npm run genre:perf, npm run touch-layout (with the preview server up), and npm run genre:phone (the automated phone check from Step A6: every mode reachable on a 390x844 touch phone context, 90 s of bot play each, zero console errors, inside budget). Then: `git checkout main && git pull --ff-only origin main && git merge --no-ff claude/genre -m "Genre phase <X> into main"`, run npm run check && npm test && npm run build once more on main, `git push origin main`, `git checkout claude/genre`. Main publishes the live game automatically, so never merge something half-done: unfinished modes stay hidden behind the mode screen flag GENRE.showUnfinished = false (Step A1). If any check fails and you cannot fix it in 3 tries, do not merge; stop and tell Timothy.
R9. HONESTY. If a step is impossible as written, do the closest honest version, mark it DONE (PARTIAL) with the reason, continue. Never loop on the same failure more than 3 times. If one phase collects more than 3 DONE (PARTIAL), stop and report. Things only a real phone or a human can judge (feel, fun, readability, real fps) are marked NEEDS PHONE TEST with one exact line telling Timothy what to try; that counts as finished when all automated checks pass.
R10. ASSETS AND CODE LICENCES. Only CC0 or CC-BY assets (CC-BY credited in CREDITS.md and on the in-game credits); never NC, ND, "all rights reserved", game rips, or Mixamo files in this public repo. Code from MIT, Apache-2.0, Zlib or CC0 projects only, licence text kept in the file header or THIRD_PARTY_LICENSES.md. Good fits: Kenney (CC0) city, survival and weapon kits, Quaternius (CC0 packs; ship only the game-ready files), Poly Haven and ambientCG (CC0 textures), three-vat (MIT, vertex animation textures), yuka (MIT, steering), recast-navigation-js (MIT, navmesh). Models through tools/blight/pack-glb.mjs (meshopt, 3 LODs; call it, do not edit it; if it needs a change, copy it to tools/genre/pack-glb.mjs), textures KTX2 + WebP fallback, no file over 2 MB without a reason. Characters come from the existing Character Forge pipeline (tools/forge, recipes/) with new recipes in recipes/genre/. If a download needs a sign-in, tell Timothy exactly which page, which button, the file name and the folder (tools/incoming/, git-ignored), then continue with other work.
R11. NEVER: edit the Elemental Bastions repo or the character-forge repo; deploy anywhere other than the normal merge to main (no Netlify, itch.io, CrazyGames); add ads, analytics, accounts or network calls; copy names, art, sounds, music or text from any game.
R12. REPORTS. After each step write 3 plain-English lines for Timothy: what changed, how to try it (exact URL like http://<computer-ip>:47330/?mode=holdfast&debug), anything he should decide. Keep the "Next up" line of GENRE_PROGRESS.md current so a brand-new chat can continue with: "Read GENRE_MASTER_PLAN.md, HANDOFF.md and GENRE_PROGRESS.md and continue."

GENRE_PROGRESS.md format (create in Step 0.3):
# Genre progress
Plan: GENRE_MASTER_PLAN.md
Branch: claude/genre
Next up: <step id and title>
| Step | Title | Status | Commit | Note |
|---|---|---|---|---|
(one row per step below; Status is TODO, IN PROGRESS, DONE, DONE (PARTIAL), NEEDS PHONE TEST, BLOCKED (gate))
Done: N/<total>

Names used in this plan (all original, change freely in the GENRE tables):
- The Director; Omens (the Director's cards).
- Endure (survival mode). Heat (noise heat map). Red Night (horde night). The Big Guns (one-off barrage event). Kit Echoes (carry-overs in the Chronicle).
- The Chronicle (campaign); the Pale Tide (the fog that moves through time); Anchors (one device per era that pins the fog; closing it ends the chapter); the Listener (the voice on the radio, Dr. Mara Quell, 2041).
- Holdfast (modern colony mode) in the town of Ridgeway; Standing: Stray -> Resident -> Pillar; leader types Foreman (builder), Marshal (law), Broker (trade), Warden (force); Blight Nests (plague-heart style); Swarms; Prowlers (raider packs); Nightrunners (night hunters); Climbers (pyramids); Screecher, Bloater (re-skins of Howler and Gasbag).
- WW2 chapter: Valmont Crossroads, 1944 (fictional village). Specials: Sapper (bomber), Shieldbearer (shield peeker), Armoured (Brute re-skin), The Iron Colonel (boss).

=====================================================================
PART 3. THE STEPS
=====================================================================
Phases at a glance (do them in this order, respecting the start gates in R4):
- Phase 0: Setup (0.1-0.4)
- Phase A: Shared kernel (A1-A7)
- Phase B: The Director and Omens, as rules + simulator (B1-B6)
- Phase C: Holdfast, the modern colony (C1-C18), its own lazy chunk
- Phase D: Endure, survival mode on the WW1 map (D1-D13) [gate]
- Phase E: The Chronicle and the WW2 chapter (E1-E14) [gate]
- Phase F: Era Rounds and the Director in every mode (F1-F6) [gate]
- Phase G: Balance, polish and release candidate (G1-G6)
Each phase ends with a PHASE GATE: run the R8 merge checks, merge to main, print the phase's GENRE_PROGRESS.md rows, every NEEDS PHONE TEST line, every DONE (PARTIAL) reason, and a 6-line summary. Then continue to the next phase without waiting (the /goal keeps going) unless a rule says stop.

---------------------------------------------------------------------
PHASE 0: SETUP
---------------------------------------------------------------------
Step 0.1 Pull and baseline
- 0.1.1 Do R1. Run npm install, npm run check, npm test, npm run build, npm run perf, npm run sim. Record the numbers (worst view triangles/draws, sim median round) in GENRE_PROGRESS.md notes.
- 0.1.2 Write down in the notes which Fogline plan steps and Blighthold steps are finished right now, and whether the R4 gates for D/E/F are open.
- Done when: all commands exit 0 (or the failure is written down as existing before this plan and not fixed by you unless trivial).
Step 0.2 Save the plan
- 0.2.1 Save this whole prompt as GENRE_MASTER_PLAN.md in the repo root, unchanged.
- Done when: the file is committed on claude/genre.
Step 0.3 Progress file
- 0.3.1 Create GENRE_PROGRESS.md in the format above with one row for every step id in this plan (0.1 to G6).
- Done when: the row count matches the plan and "Done: 3/<total>" is correct.
Step 0.4 HANDOFF section
- 0.4.1 Add a "Genre plan" section to the end of HANDOFF.md: the file lanes from R4, the new folders, and a placeholder list "Things Tim can change easily (genre)".
- Done when: committed and pushed to claude/genre.

---------------------------------------------------------------------
PHASE A: SHARED KERNEL (used by every later phase)
---------------------------------------------------------------------
Step A1 Mode registry and routes
- A1.1 src/genre/modes.ts (pure): a GENRE table: { showUnfinished: false, modes: { holdfast: { title: 'Holdfast', blurb: 'Build a town. Survive the swarms.', ready: false }, endure: { title: 'Endure', blurb: 'Alone on the line. How many days?', ready: false }, chronicle: { title: 'The Chronicle', blurb: 'Follow the fog through time.', ready: false } } }. A function visibleModes(flags) returns the list the mode screen shows (only ready ones unless showUnfinished or ?genre=all).
- A1.2 src/main.ts: add ?mode=holdfast and ?mode=chronicle routes that lazy-import src/eras/modern/mode.ts and src/chronicle/mode.ts exactly like the blight route (loading panel, Back, error text). ?mode=endure goes through the normal Game with Mode 'endure' (state.ts: Mode = 'hold' | 'stand' | 'endure'; add it so nothing else changes; Endure itself waits for Phase D).
- A1.3 Mode screen: add cards for ready genre modes under the existing ones (same look). With ?genre=all every card shows, marked "early".
- A1.4 tools/genre/no-static-import.mjs: fails if anything reachable from src/main.ts statically imports src/eras/, src/chronicle/ or src/survive/ heavy files; add it to npm test.
- Done when: ?mode=holdfast shows a placeholder "Holdfast: coming soon" panel with Back (no crash), Fogline Play is unchanged, entry chunk grows by under 3 KB (print before/after), npm test runs the new check.
Step A2 Shared save keys
- A2.1 src/genre/save.ts (pure, takes a KV like save.ts): keys fogline.holdfast.v1, fogline.endure.v1, fogline.chronicle.v1, each { version, data } with migrate(raw) that never throws and returns null on junk. Reuse SafeStore from src/game/save.ts.
- A2.2 Tests: round trip, junk input, version bump migration stub, blocked storage (memory fallback).
- Done when: tests pass.
Step A3 Era packs (one table per era)
- A3.1 src/genre/eras.ts (pure): interface EraPack { id: 'medieval' | 'ww1' | 'ww2' | 'modern'; year: string; currencyName: string; weapons: EraWeapon[]; wallBuys: { weapon: string; cost: number }[]; boxPool: { weapon: string; weight: number }[]; perks: { id: string; name: string; cost: number; effect: keyof TonicEffects | string }[]; upgradeName: string; upgradeCost: number; reupgradeCost: number; zombieKinds: EraKind[]; specials: EraSpecial[]; boss: string; palette: { fog: string; key: string; fill: string } }.
- A3.2 The ww1 pack must be built FROM the existing tables (GUNS, racks, CRATE, TONICS, armourer) so it never drifts: a test checks every ww1 number equals the existing table value.
- A3.3 The ww2 and modern packs (numbers in Phase C and E steps). The medieval pack is only names and references to Blighthold's own tables (read-only), filled in Step E9.
- A3.4 Shared Pay rules for new eras (CoD-derived, scaled like Fogline's Pay): hit 10, kill 60, limb kill 50, headshot kill 100, melee kill 130, repair 10 per piece capped at 40 + 50 per round up to 490 per round; box 950; upgrade 5000 and re-upgrade 2000; perks 1500-4000; doors 750-1500 by distance from start; downed costs 5% of Pay. Keep these in ERA_PAY. Fogline WW1 keeps its own existing Pay table.
- Done when: tests prove the ww1 pack equals today's tables and every pack has at least 6 weapons, 4 perks, 3 zombie kinds, 2 specials, 1 boss (ww2/modern may have TODO placeholders flagged by the test as "allowed until Step C14/E6").
Step A4 Shared world clock
- A4.1 src/genre/clock.ts (pure): CLOCK = { realSecPerGameHour: 60, dayStart: 6, nightStart: 21 } (a game day is 24 real minutes: 15 min day, 9 min night). Functions: hourOf(t), isNight(t), dayOf(t), lightLevel(t) with a 45 s dusk and dawn ramp, and a 'skip to dawn' that sleep uses. Last Stand keeps its own night clock (do not change it).
- A4.2 Tests at 05:59, 06:00, 20:59, 21:00, day roll-over, sleep skip.
- Done when: tests pass.
Step A5 Shared crowd renderer
- A5.1 src/genre/crowd.ts: copy (do not import) the idea of src/blight/impostor.ts into a far-crowd for genre modes: 8-view impostors in one draw per material for zombies beyond 25 m (Medium) / 18 m (Low), with 8 body variants x scale 0.9-1.1 x 4 walk phases (Days Gone trick) so no two look cloned. Optional on High/Ultra: vertex animation textures with three-vat (MIT) for 3 shamble cycles if it is cheaper than impostors in the perf script; pick whichever measures better and write why.
- A5.2 Near/far swap with a 2 m hysteresis band and a 0.25 s dither fade so nothing pops. Far members are cheap: position, heading, speed and target only; they become full zombies (existing Horde) when they cross the near radius and there is a free slot (R5 caps); otherwise they wait at the edge in a ring.
- A5.3 Bench: ?mode=holdfast&bench=crowd shows 150 walkers coming at the camera on a flat ground.
- Done when: the crowd bench at 150 walkers is inside the genre budget on phone Medium (npm run genre:perf, Step A6), and a screenshot pair (near/far) is in reference/genre/A5/.
Step A6 Genre perf and phone checks
- A6.1 tools/genre/perf.cjs (npm run genre:perf): like tools/perf-check.cjs but for genre views listed in reference/genre/perf-views.json (start with the crowd bench), judged on triangles and draw calls only, against reference/genre/perf-budget.json.
- A6.2 tools/genre/phone.cjs (npm run genre:phone): opens each route (?mode=hold&test, ?mode=stand, ?mode=holdfast, ?mode=endure, ?mode=chronicle; skip unbuilt ones) in a 390x844 isMobile hasTouch context against the preview server, plays 90 s with a scripted bot through window hooks (window.fogline, window.genre), fails on any console error, unhandled rejection, a frame with triangles over budget, or a stuck loading panel. Saves one screenshot per route to reference/genre/phone/.
- Done when: both scripts run and pass on today's routes; package.json has both scripts.
Step A7 Phase A gate
- A7.1 Do the R8 checks and merge to main (genre cards stay hidden, so the live game looks the same).
- Done when: merged, main builds, live game unchanged for a normal visitor.

---------------------------------------------------------------------
PHASE B: THE DIRECTOR AND OMENS (rules, simulator, no game hooks yet)
---------------------------------------------------------------------
Step B1 Intensity
- B1.1 src/director/intensity.ts (pure). INTENSITY = { max: 100, hurtPerHpPct: 1.2, downed: 35, grabbed: 20, killNearMax: 8, killNearRadius: 8, decayPerSec: 6, holdWhileEngagedSec: 3 }. Intensity rises by hurtPerHpPct x percent of max health lost, by downed when you go down, by grabbed when a zombie grabs you, and by killNearMax x (1 - d/killNearRadius) for each zombie killed within killNearRadius m. It decays by decayPerSec only after holdWhileEngagedSec with no zombie within 6 m that is chasing you (Booth: do not decay while engaged).
- B1.2 Tests: each source, clamp 0..100, no decay while engaged, decay after.
- Done when: tests pass.
Step B2 Pacing states
- B2.1 src/director/director.ts (pure). DIRECTOR = { peak: 70, sustainSec: [3, 5], relaxSec: [30, 45], relaxExitIfProgressM: 40, mobEverySec: [90, 180], mobSize: [10, 18], mobBehindShare: 0.75, specialEverySec: { howler: [60, 120], gasbag: [70, 130], stalker: [90, 160] }, bossDeck: ['brute', 'brute', 'none', 'none', 'mudborn'], bossEveryM: 120, phoneMobCap: 18 }.
- B2.2 States: BUILD_UP (full threat: wanderers, mobs on their timer, specials on their timers) until intensity >= peak; SUSTAIN for a random 3-5 s; FADE (no new mobs or specials, wanderers keep coming) until intensity < peak x 0.5 AND no zombie is within 10 m; RELAX (no mobs, no new specials, a trickle of at most 2 wanderers a minute) for a random 30-45 s or until the player made relaxExitIfProgressM of progress toward the current objective; back to BUILD_UP. Mobs: on a random 90-180 s timer, size 10-18 (capped by the mode's max alive), 75% placed behind the player relative to the objective direction, never in sight; a Gasbag burst forces a mob now and resets the timer (Boomer rule). Specials: each kind on its own random timer, spawned only at points the player cannot see. Bosses: never paused by pacing; dealt from a shuffled bossDeck every bossEveryM metres of progress (or every 4 minutes in modes without progress), never the same non-'none' card twice in a row.
- B2.3 The Director outputs, each frame: { spawnMul (BUILD_UP 1, SUSTAIN 1, FADE 0.35, RELAX 0.1), mobNow: number (0 = none), specialNow: Kind | null, bossNow: string | null, musicLayer: 'calm' | 'tense' | 'fight' | 'boss', state }. It never changes zombie health or damage: pacing, not difficulty.
- B2.4 Tests with a fake clock: a full cycle; sustain length within 3-5 s; relax 30-45 s; no mob in RELAX; Gasbag forcing a mob; boss deck never repeats a boss back to back over 1000 draws; seeded random gives the same timeline twice.
- Done when: tests pass.
Step B3 Omens (the Director's cards)
- B3.1 src/director/omens.ts (pure). 16 Omens, each { id, name, text, weight, minNight, effect }, effects expressed as multipliers the modes read: Thick Fog (sight -35%, fog +40%), Hungry Dead (zombie speed +10%), Restless Graves (+1 special timer per minute), Rot Wind (infection chance x1.5), Bad Powder (gun jam chance x2), Quiet Night (mob timer x1.4; Pay x0.85), Blood Moon (Red Night tonight in Endure / swarm +20% in Holdfast), Long Dark (night +2 game hours), Heavy Rain (noise radius -25%, wet), Cold Snap (tired +30% speed, fires worth double), Scattered Supplies (loot x0.7), Generous Dead (drops x1.5), Howling (Howler share x2), Gas Front (Gasbag share x2), Armoured Dead (+15% Brute/Armoured), Calm Before (the next 2 minutes are RELAX, then a mob of max size). OMENS = { perNight: 1, perNightFrom: { night: 5, count: 2 }, maxStack: 3 }.
- B3.2 drawOmens(night, seed, already) returns cards with no duplicates in one draw and respects minNight. Show them as a small card on the night/round start screen (UI later).
- B3.3 Tests: deterministic per seed, minNight respected, effects multiply correctly when stacked.
- Done when: tests pass.
Step B4 Director in the simulator
- B4.1 Extend tools/sim.ts with --director: simulated players feed damage/kills into intensity and the Director modulates spawn rates in a simulated Hold the Line round and a Last Stand night. Print per run: time in each state, mobs, specials, peak count, deaths.
- B4.2 Write reference/genre/director-sim.md with 100 runs: target 3-6 peaks per 10 minutes, relax share 20-35% of time, median round within +-1 of the no-director median (pacing, not difficulty). Tune DIRECTOR until it hits that or explain the gap.
- Done when: the file shows the numbers.
Step B5 Director debug overlay (no game behaviour change yet)
- B5.1 src/director/debug.ts: with ?debug&director, a small graph of intensity over the last 60 s, the state name and next mob timer, drawn in the existing debug panel style. Not created without both flags.
- Done when: a screenshot in reference/genre/B5/ shows it in Hold the Line with the Director only observing (it reads events from the bus but does not spawn).
Step B6 Phase B gate (R8 merge).

---------------------------------------------------------------------
PHASE C: HOLDFAST, THE MODERN COLONY (own lazy chunk at ?mode=holdfast)
---------------------------------------------------------------------
Design in one paragraph: 2029, Ridgeway, a small fictional modern town. You arrive alone at a closed petrol station with a fenced yard (the Holdfast). Days are for scavenging nearby blocks, recruiting, building and assigning jobs; nights are for defence. Swarms come on a schedule announced with a direction and a countdown. A 30-day campaign ends with a final swarm from every side. You play one survivor in third person (same controls as Fogline); a raised "Plan" camera is used for building. Survivors off-screen are simulated as numbers, not walked around, to keep phones fast.

Step C1 Holdfast shell
- C1.1 src/eras/modern/mode.ts with enterHoldfast({ canvas, ui, settings, progress, quit }) and leaveHoldfast() that disposes everything (copy the memory/dispose discipline from Blighthold's approach: count geometries and textures before and after; tools/genre/memcheck.cjs enters and leaves 5 times and must end with the same counts +-2).
- C1.2 Reuse src/engine/ (character, fps, third, move, input, gamepad, haptics, settings, post, sky, stage, perf, audio, sfx). Do not edit engine files beyond what R4 allows; add mode-specific bits in src/eras/modern/.
- C1.3 A 160 m x 160 m flat placeholder ground, the player character from an existing recipe, phone controls, pause, Back to title.
- Done when: ?mode=holdfast plays a walkable empty yard on a phone context, memcheck passes, entry chunk unchanged (+-1 KB).
Step C2 Ridgeway blockout (the map)
- C2.1 reference/genre/RIDGEWAY_LAYOUT.md with fixed coordinates: the Holdfast yard (petrol station, shop, car wash, 40 x 30 m fenced lot) at the centre; 6 blocks around it, each 40 x 40 m: Grocer, Pharmacy, Hardware, Houses (4), School, Police Post; roads 10 m wide; 2 entries per side for swarms (N, E, S, W).
- C2.2 Build it from Kenney CC0 city kits and Quaternius CC0 props (via tools/incoming/ if a download needs Timothy, see R10), packed with pack-glb, merged by block, one material atlas per block. Interiors only for the 6 search buildings (simple rooms). Areas system for culling (copy src/game/areas.ts ideas): interiors hidden unless you are inside or at the door.
- C2.3 Daylight and night light rigs reusing GRAPHICS_PLAN.md decisions; streetlights become working lights only when Power is researched.
- Done when: genre:perf views holdfast-yard, holdfast-street, holdfast-roof are inside budget; screenshots in reference/genre/C2/.
Step C3 Survivors as data
- C3.1 src/eras/modern/people.ts (pure) extends src/game/rules/people.ts without changing it: Survivor = Person + { job: JobId, standing: 'stray' | 'resident' | 'pillar', standingXp: number, morale: number, injured: number, infected: number, home: string | null }. Reuse traits and skills; add modern traits: mechanic (+25% build speed), nurse (+30% heal), farmer (+1 food/day at a farm), lookout (+15% watchtower radius), sprinter (+10% run), heavy sleeper (-1 morale if no bed), hothead (-3 morale to others, +10% melee), hoarder (+10% scavenge, -2 morale if supplies under 2 days).
- C3.2 Standing: +1 xp per zombie killed with that survivor, +10 per rucksack brought home, +25 per finished mission; Resident at 100, Pillar at 300. Each Pillar gives a perk from a PILLAR_PERKS table (e.g. +1 food/day, +5% everyone's health, +1 material/day) and can be made leader.
- Done when: tests cover standing thresholds, trait effects, save/load.
Step C4 Jobs and the daily tick
- C4.1 src/eras/modern/colony.ts (pure). JOBS = { idle: {}, scavenger: { lootPerDay: { food: 1, medicine: 0.4, ammo: 0.6, materials: 1, fuel: 0.4 }, riskPerDay: 0.06 }, builder: { buildPts: 10 }, guard: { nightDefence: 1 }, farmer: { food: 1.5 }, medic: { heal: 20, infectionSlow: 0.5 }, mechanic: { fuelSave: 0.25, repairPts: 8 }, researcher: { researchPts: 10 } }. UPKEEP = { foodPerSurvivor: 1, medicinePerInjured: 0.5, fuelPerGenerator: 2 }.
- C4.2 dayTick(colony, rnd): pay upkeep, apply jobs, roll scavenger risk (on fail: injured 70% / bitten 20% / lost 10%), apply morale, standing and research; returns a report list ("Ana brought back 2 food", "Mo was bitten at the Pharmacy").
- C4.3 Out of food: -10 morale and -10 health each day per survivor; out of medicine: injured get worse; out of fuel: power off.
- Done when: tests run 30 simulated days for a 6-person colony with one farm and keep stock, morale and deaths inside sane ranges (stock never negative, deaths only from rolls you can name).
Step C5 Morale
- C5.1 src/eras/modern/morale.ts (pure). Morale -100..+100 = sum of lasting modifiers (have a watchtower +5 / none -7, beds for all +5 / short -2 per missing bed, hot meals +5, power +4, a Pillar leader +5, hothead -3 each) and timed modifiers that expire (a death -15 for 3 days, a fight -7 for 1 day, a swarm held +10 for 2 days, a rescue +6 for 1 day).
- C5.2 Below -25: each day 15% chance of a fight (two survivors -7 each, one injured); below -50: 10% chance a survivor leaves with 2 random supplies; above +25: build speed +15%, upkeep -10%; above +50: everyone +10% xp.
- C5.3 A Morale panel listing every modifier with its value and time left.
- Done when: tests cover each threshold and expiry.
Step C6 Building: Plan camera and grid
- C6.1 Plan mode button: the camera rises to 28 m above the player looking down at 60 degrees, orthographic on phones in portrait; drag to pan inside the claimed area, pinch to zoom 0.6x-1.6x, tap a plot to build. Back returns to third person. Building is only allowed inside the Holdfast and claimed outposts.
- C6.2 A 2 m grid; buildings snap with footprints; a ghost shows green/red; costs and build points shown; builders (jobs) finish them over days, or you can hammer it yourself (hold interact: 10 build points per second, makes noise 25 m).
- Done when: you can place, cancel and finish a building on a phone context; screenshots in reference/genre/C6/.
Step C7 Facilities (first set)
- C7.1 src/eras/modern/buildings.ts (pure) BUILDINGS table (cost in materials M, build points BP, upkeep, workers): Bunkhouse (4 beds; 6M, 40BP), Garden (+1.5 food/day with a farmer; 5M, 30BP), Rain Tanks (+water, needed for Garden past day 10; 4M, 20BP), Kitchen (hot meals +5 morale, -15% food use; 8M, 50BP), Infirmary (heal, slows infection x0.5; 10M + 2 medicine, 60BP), Workshop (repairs, crafting tier 2; 10M, 60BP), Watchtower (sees swarms 40 m sooner, +5 morale; 8M, 40BP), Storage (+50% stock caps; 6M, 30BP), Generator (Power 10, 2 fuel/day, noise heat 3/h; 12M, 60BP), Radio Mast (recruit calls, swarm warnings 4 game hours earlier; 10M + Power, 50BP), Research Bench (12M + Power, 60BP).
- C7.2 Each building is 1 merged mesh per LOD from CC0 parts, with a lit and unlit look; max 24 buildings in a colony.
- Done when: every building can be built and shows its effect in the daily report; tests for costs and effects.
Step C8 Walls, gates and defences
- C8.1 WALLS tiers: Fence (2M, 200 hp), Sandbag (4M, 600 hp), Barrier (6M + Workshop, 1200 hp), Concrete (10M + Research, 2500 hp). Gate (6M, opens for you and survivors). Spikes (2M, 15 dmg to walkers per second, slows 50%). Wire (3M, slows 70%, 20 durability). Floodlights (2M + Power, Nightrunners will not enter the cone). Reuse Fogline's defences and barricade rules wherever possible (src/game/rules/defences.ts, barricade.ts); add only the modern numbers.
- C8.2 Zombies at a wall pick the weakest segment within 20 m; damage: walker 6 hp/s, runner 4, Bloater burst 300 in 4 m, Brute 30 hp/s.
- Done when: tests for wall hp, pick-weakest, repair; a scripted test where 20 walkers break a fence.
Step C9 Recruits and the roster
- C9.1 Recruit sources: radio call (Radio Mast, once a day, 40% a survivor answers and waits at a marked block), survivors found inside search buildings (25% per building on first search), and a survivor rescued on a Prowler raid. Start with you + 1 (rollPerson).
- C9.2 Roster screen: list with portrait (Character Forge face), traits, skills, job dropdown, standing, morale, home. Play as someone else (reuse the Fogline system idea): switch to any survivor at the Holdfast.
- C9.3 Survivors at the Holdfast are visible doing their job's idle loop (max 6 visible bodies; the rest are "inside").
- Done when: recruit, assign, switch work on a phone context; tests for recruit rolls.
Step C10 Scavenging runs
- C10.1 Each search building has 6-10 containers using Fogline's searching and loot-table systems with a MODERN_LOOT table (food tins, water, bandages, pills, ammo boxes, materials, fuel cans, parts, rare: radio parts, rifle, shotgun, medical kit). Containers are rolled once per save (seeded); no respawn.
- C10.2 Rucksacks: big finds become a rucksack (heavy, slows you 20%) worth 5 of one supply; carry one home or to an outpost locker.
- C10.3 Noise: everything you do emits Fogline noise events with the existing NOISE radii; the Heat map (Step D3 rules are shared: build src/genre/heat.ts here in C10 and reuse it in D) gets the modern heat sources.
- Done when: a run to the Grocer and back adds supplies; tests for loot rolls and rucksacks.
Step C11 Territory, outposts and Blight Nests
- C11.1 Each block can be claimed as an Outpost after you clear it (no zombie inside for 60 s) and pay 4M: no-spawn radius 20 m, a locker, a switch point, +1 of the block's resource per day (Grocer food, Pharmacy medicine, Hardware materials, Police ammo, Houses beds +2, School research +5). Max outposts: 2 + 1 per 5 survivors.
- C11.2 Blight Nests (plague-heart idea): 3 nests in random blocks (never the Holdfast). Each sends 4 extra walkers a night toward the colony and makes its block unclaimable. A nest has 1500 hp; at 66% and 33% it bursts gas (Gasbag cloud, 5 m) and calls 6 walkers. Each nest destroyed raises the remaining nests' hp by 15% and lowers swarm sizes by 10% for the rest of the campaign. All 3 gone: Nightrunners stop spawning in the open (they still come with swarms).
- Done when: a nest can be found, fought and destroyed; its effects show in the swarm numbers (tests).
Step C12 Swarm schedule
- C12.1 src/eras/modern/swarms.ts (pure). SWARMS = { days: 30, schedule: [4, 7, 10, 13, 16, 19, 22, 25, 28], finalDay: 30, warnGameHours: 8, finalWarnGameHours: 24, jitterGameHours: 6, size: { base: 20, perSwarm: 14 }, finalMul: 3, prowlersFromDay: 8, prowlerSize: [3, 5], prowlerChancePerNight: 0.35 }. A swarm comes from one of N/E/S/W (shown on the warning with a countdown), arrives at night, and is size base + perSwarm x index (x finalMul for the last; final comes from every side and includes every zombie still alive in uncleared blocks). Prowlers: small unannounced groups of runners from day 8 (TAB raiders).
- C12.2 Swarm arrival uses the crowd renderer (A5) for far members and the Horde for near ones, entering by the road entries. Climbers (WWZ): when 12 or more zombies press one wall segment for 6 s, they form a pile that lets runners over at that spot for 8 s (shown as a heaped mound of bodies using the far crowd impostors piled on a ramp mesh); killing 6 in the pile collapses it.
- C12.3 Infection of buildings (TAB): a zombie that reaches a Bunkhouse door for 5 s while survivors sleep there turns 1 sleeping survivor into a zombie every 10 s until killed or the door is repaired. Show it clearly (alarm, marker).
- C12.4 Holding a swarm: +10 morale for 2 days, +standing for everyone who fought. Losing: the Holdfast falls if the Command Desk (in the shop) is destroyed (2000 hp) or every survivor is dead.
- Done when: tests for the schedule, warnings, size, final, prowlers; a debug skip (?debug key J) to the next swarm plays one end to end on a phone context.
Step C13 Night and Nightrunners
- C13.1 Night uses the shared clock (A4). From 21:00 to 06:00 walkers are +15% faster and Nightrunners spawn in the open: fast (7 m/s), 400 hp, sight cone 50 m / 70 degrees, chase you and call others within 30 m when they see you (a Pursuit, levels 1-4 by how many chase). Floodlights and a hand UV torch (crafted, Research) stop them entering the light cone and make them flee for 3 s.
- C13.2 Staying out at night pays: x2 standing xp and x1.5 scavenge loot. At dawn a rank: Unseen / Seen / Chased (Dying Light).
- Done when: tests for pursuit levels and the light-cone rule; NEEDS PHONE TEST: "Go out after 21:00 and get spotted by a Nightrunner, then run to a floodlight."
Step C14 The modern weapon pack and zombies
- C14.1 Fill the modern EraPack (A3): pistol (15 rounds), revolver (6), pump shotgun (6), lever rifle (10), hunting rifle with scope (5), semi-auto carbine (30, Research), compact SMG (25, Research), nail gun (crafted, 20, silent-ish noise 12 m), crowbar, machete, fire axe, baseball bat with nails (combo weapon), pipe bomb (crafted), molotov (crafted), noise lure (alarm clock, lures within 35 m for 12 s). Durability and jams from Fogline rules.
- C14.2 Zombie kinds (re-dressed with modern Forge recipes in recipes/genre/modern/): walker (Fogline shambler numbers), runner, crawler, Screecher (Howler logic), Bloater (Gasbag logic), Armoured (riot gear: Brute logic, front armour, shoot the back or legs), Listener (blind, hunts by sound, one-grab kill unless you carry a knife and it breaks), Nightrunner (C13), boss: The Bulwark (a huge armoured mass of bodies, Mudborn logic re-skinned) on day 30.
- C14.3 Recipes: 8 modern civilian looks + 3 police/riot + 4 survivor outfits, 3 LODs each, inside the existing GLB budgets.
- Done when: every weapon fires and every zombie kind spawns from ?debug; lineup screenshot in reference/genre/C14/.
Step C15 Research
- C15.1 src/eras/modern/research.ts (pure). 12 nodes in 3 tiers, cost in research points (10/day per researcher, +5 per School outpost): Tier 1 (40 pts each): Power, Medicine I (Infirmary heals x1.5), Better Walls (Barrier), Gardening (+0.5 food/farmer). Tier 2 (80, need 2 of tier 1): Floodlights and UV, Firearms (carbine, SMG), Radio Network (Radio Mast, warnings +4 h), Fortification (Concrete walls, Gate hp x2). Tier 3 (150, need 2 of tier 2): Antiviral (cures infection if treated within 1 game day), Turrets (powered auto-turret 3M + 2 parts, 900 hp, uses ammo), Vehicles (a pickup that carries 3 rucksacks on runs), Leader Project (unlocks the leader's building).
- Done when: tests for prerequisites and costs; a research screen works on phone.
Step C16 Leaders
- C16.1 When a Pillar exists, choose them as leader. Foreman: Workshop II (repairs +50%) + Leader Project: Sniper Roost (a covered tower with a scoped rifle). Marshal: Training Yard (+25% skill xp) + Field Clinic (heals all injuries overnight, cures infection within 2 days). Broker: Market Stall (trade 3 of one supply for 1 of another, a trader visits every 3 days) + Greenhouse (+3 food/day). Warden: Armoury (craft any ammo) + Barracks (6 beds, -3 morale). Demoting gives -10 morale to them for 2 days.
- Done when: each leader unlocks its two buildings (tests).
Step C17 Holdfast campaign loop, saves and screens
- C17.1 Day screen at dawn (same look as Fogline's menus): Report, Stock (days left per supply), Roster, Build queue, Research, Map (blocks, outposts, nests, next swarm direction and countdown), Omens (B3) for tonight. Save at dawn into fogline.holdfast.v1 (A2).
- C17.2 Win: survive day 30's final swarm. Lose: Command Desk destroyed or everyone dead. End screen: days held, survivors saved and lost by name, nests destroyed, swarms held, epitaph line (original wording).
- C17.3 Three difficulties in a HOLDFAST_DIFFICULTY table: Quiet (swarm size x0.6, upkeep x0.8), Hard (x1), Dire (x1.3, prowlers from day 5, no radio warnings for prowlers or Nightrunners).
- Done when: a debug campaign (skip-day key) reaches a win and a loss; save/reload mid-campaign restores everything (test).
Step C18 Phase C gate
- C18.1 Set GENRE.modes.holdfast.ready = true. Run R8 checks; also npm run genre:memcheck. Merge to main.
- C18.2 NEEDS PHONE TEST lines: "Play Holdfast to the first swarm (use Quiet). Can you build a wall and a Bunkhouse in Plan mode with one thumb, and does the swarm feel scary but fair?"

---------------------------------------------------------------------
PHASE D: ENDURE, SURVIVAL ON THE WW1 MAP [start gate: R4]
---------------------------------------------------------------------
Design in one paragraph: The squad is gone. You are one soldier on the existing Fogline battlefield (fire trench, communication trench, support line, HQ dugout, ruined farm, no-man's-land, German line). Endless days on the shared clock. Finite loot, needs, wounds and infection, building with the existing defences, a heat map that brings the dead to noisy places, a Red Night every 7th day, one-off world events. Score: days survived.

Step D1 Endure mode switch
- D1.1 Mode 'endure' in Game: no squad (or 0-2 stragglers found later, D9), no Hold the Line rounds, no Pay. Reuse Last Stand's inventory, searching, loot tables, supplies, crafting, facilities, Aid Post, needs, nerve, status icons, wounds, Trench Rot, durability, skills. Night and day from the shared clock (A4), not CAMPAIGN.nightSec.
- D1.2 ?mode=endure starts or continues the save fogline.endure.v1 (A2).
- Done when: ?mode=endure loads on a phone context, Hold the Line and Last Stand behave exactly as before (run their existing tests and a 60 s smoke of each).
Step D2 Needs with four levels (Zomboid-style, softened for action)
- D2.1 Extend needs through a new optional config (do not change Last Stand numbers): ENDURE_NEEDS per game hour: hunger +2.5, thirst +4.0, tired +3.0 awake and -12.5 asleep. Levels: hunger 15/25/45/70, thirst 12/25/70/84, tired 60/70/80/90 (shown as the existing status icons with 4 levels).
- D2.2 Effects per level 1-4: tired or winded melee damage x0.85/0.7/0.5/0.3 (multiply if both), aim sway +10/20/35/50%; hunger level 2+ health regen -33%, level 3 -60%, level 4 none and -1 hp per game hour; thirst the same but level 4 drains -5 hp per game hour; health regen x10 asleep.
- D2.3 Water: the HQ pump works until The Pump Fails (D6); shell-hole water must be boiled on a fire (unboiled: 30% sick for 1 day: -50% stamina regen).
- Done when: tests per threshold and effect; Last Stand need numbers unchanged (test).
Step D3 Heat map (7 Days to Die)
- D3.1 src/genre/heat.ts (pure, shared with Holdfast): HEAT = { cell: 16, decayPerGameHour: 0.10, events: { rifle: 4, pistol: 2, mg: 6, shotgun: 5, explosion: 15, grenade: 12, flamethrower: 8, hammer: 1, fire: 1 /*per game hour, max 25*/, generator: 3, sprint: 0, door: 0.05 }, scoutAt: 50, scoutChancePerHour: 'heat/200', resetTo: 0.5, packAfterResets: 3, packWindowHours: 48, packSize: [12, 20] }. Each event adds to its cell and half to the 8 neighbours. Above scoutAt, roll each game hour: a Howler scout spawns 60-90 m away and walks to the hottest cell; if it sees you it screams (existing Howler) and calls packs. Each roll resets that cell to half. Three resets of one cell within 48 game hours sends a pack of 12-20 straight to the heat source (it breaks what it meets).
- D3.2 ?debug&heat draws the heat cells on the ground as faint squares.
- Done when: tests for add, spread, decay, scout chance, pack after resets.
Step D4 Wounds by facing and infection
- D4.1 src/survive/woundroll.ts (pure). When a zombie's hit lands, roll the wound by its angle to your facing: FRONT (within 60 degrees of where you look) none 30 / scratch 45 / laceration 18 / bite 7; SIDE none 15 / scratch 40 / laceration 30 / bite 15; BEHIND none 5 / scratch 30 / laceration 35 / bite 30. Greatcoat -10 bite points moved to none on torso/arms; helmet blocks head bites. 3 or more zombies within 1.5 m behind you: a grab struggle (mash or rapid-tap 2 s; the knife from the crafting list frees you instantly and breaks 30% of the time); losing it is a bite.
- D4.2 Infection chance into Trench Rot (existing rot.ts): scratch 7%, laceration 25%, bite 100%. Default Endure: curable with a Serum (crafted at the Aid Post from 2 medicine + 1 rare "chemist's kit"), only within 24 game hours. Setting "Hardcore infection": no cure, death 2-3 game days after the bite, the body rises.
- D4.3 Bleeding and bandages from wounds.ts; laceration bleeds until bandaged; deep wounds need suturing (Aid Post).
- Done when: tests reproduce the table within +-2% over 100000 seeded rolls, grab rule, infection odds.
Step D5 Red Night (horde night)
- D5.1 src/survive/rednight.ts (pure). RED_NIGHT = { every: 7, range: 0, start: 22, end: 4, warnAt: [6, 18], waveTimerSec: 90, gsFactor: 1.2, waveSize: { base: 8, perGs: 1.5 }, maxAlive: { base: 12, perGs: 0.5, cap: 'tier' }, waves: { base: 3, perGs10: 1 } }. Game stage gs = floor((daysSurvived + sum of skill levels / 3) x 1.2), minus 2 days per death in Hardcore-off "retry from dawn". Morning of a Red Night: the sky at dawn is tinted red and a status line warns; 18:00 bells/whistles. 22:00: waves spawn 60-80 m away and know exactly where you are (perception override), break barricades and defences (existing damage), vault and climb. Each wave lasts until killed or its timer ends; the last wave is finite: when it dies the night is quiet until 04:00. Specials join by gs (Howler gs 10+, Gasbag 15+, Stalker 20+, Brute 25+, Mudborn every 4th Red Night).
- D5.2 Settings: Red Night every 3/5/7/10 days, range 0-2.
- Done when: tests for gs, sizes, timing, settings; a debug key to start a Red Night now; NEEDS PHONE TEST: "Build a sandbag ring in a dugout, survive Red Night 1."
Step D6 World events (one-offs)
- D6.1 src/survive/events.ts (pure). The Big Guns: once, day 6-9, between 09:00 and 20:00, for one game hour shells land in 3 random far cells (+40 heat each) and drag zombies across the map toward them (the Zomboid helicopter idea, original). Supply Drop: once, day 2-4, a plane drops a crate in no-man's-land (loud: +30 heat at the crate) with rare loot. The Pump Fails: one day 8-20, the HQ pump stops for good; rain barrels (craft) and boiled water only. The Rations Stop: one day 12-25, tinned food is removed from unrolled loot tables. Each has a field-telephone message the day before (original wording).
- Done when: tests for the windows; events fire in a debug fast-forward.
Step D7 Building and base
- D7.1 Reuse "Defences you place" and sandbag barricades; Endure adds plank barricades for dugout doors (2 planks + 4 nails, 300 hp), a bunk that saves the game and skips to 06:00 if no zombie is within 30 m, rain barrel, cook fire (heat source), crafting tier from Workshop.
- Done when: you can fortify a dugout and sleep; tests for sleep rules.
Step D8 Loot that runs out
- D8.1 Containers rolled once per save (seeded by save id), no respawn. The 24 dead squad men are lootable bodies (rifles, rations, 1 random). The German line has better loot and more dead. Supplies counter shows how many days of food and water you have.
- Done when: tests for one-time rolls.
Step D9 Stragglers
- D9.1 Two lost soldiers can be found (random dugouts, day 3+ and day 10+). Each joins with traits and skills (people.ts), follows Hold/Follow orders (existing squad orders), eats and drinks, can be bitten and turn (existing turned-men rule).
- Done when: they can be found, ordered and lost; tests for their upkeep.
Step D10 Endure HUD and day screen
- D10.1 Top-left: day number and clock; status icons (existing); a tiny heat warning when your cell is over 40. Sleep/dawn screen: day N, what happened, Omen for tonight (B3).
- Done when: screenshots on 360x640 and 430x932 in reference/genre/D10/.
Step D11 End and score
- D11.1 Death screen: "You survived N days" with kills, skills, the cause, the day it went wrong. Local best list (top 10) saved.
- Done when: works and saves.
Step D12 Endure in the simulator
- D12.1 tools/sim.ts --endure: a simple survivor bot over game days (eat when hungry, loot 2 containers a day, fight Red Nights with a given skill). Target on default: median 12-20 days, a careful bot 30+, a reckless one 4-8. Tune ENDURE tables; write reference/genre/endure-sim.md.
- Done when: the file shows the targets or explains the gap.
Step D13 Phase D gate: GENRE.modes.endure.ready = true; R8 checks; merge. NEEDS PHONE TEST: "Play Endure for 3 game days. Do the needs feel like pressure without being a chore?"

---------------------------------------------------------------------
PHASE E: THE CHRONICLE AND THE WW2 CHAPTER [start gate: R4]
---------------------------------------------------------------------
Story hook (original, keep it short in game): In 1917 the Signal Quest's field radio picks up a woman's voice from 2041: Dr. Mara Quell, "the Listener". The fog that raises the dead is the Pale Tide: a tear that started in her year and is leaking backward, and every time it touches a year, the dead walk there. Each era has an Anchor, something that pins the fog in place (WW1: the generator-driven radio mast; Medieval: Thornwick's beacon; WW2: a captured radio-direction finder in a church tower; Modern: the Ridgeway cell mast). Light the Anchor, hold until it burns the fog off, and you are pulled into the next year. The last chapter (2041) is not in this plan; it is in IDEAS.md for later.

Step E1 Chronicle rules and save
- E1.1 src/chronicle/chronicle.ts (pure). CHRONICLE = { chapters: ['ww1', 'medieval', 'ww2', 'modern'], echoSlots: 5, echoChoices: 3, shardsPerChapter: 100, shardsPerRound: 5 }. ChronicleData { chapter, cleared: string[], echoes: EchoId[], shards, seed, stats }. Save fogline.chronicle.v1 (A2).
- E1.2 Echoes (carry-overs between eras, pick 1 of 3 after each chapter, max 5): Trench Hands (repairs +30%), Plague-wise (infection chance x0.5), Old Wounds (+15 max health), Deadeye (headshot damage +20%), Packhorse (+25% carry), Light Sleeper (warned 30 s earlier of mobs), Scavenger's Luck (+1 item per search 20%), Iron Lungs (stamina +20%), Last Breath (once per chapter, revive yourself), Gallows Humour (nerve loss -30%), Quartermaster's Eye (box never relocates on the first 6 uses), Steady Hands (sway -20%). Effects reuse the TonicEffects shape so every mode can apply them.
- Done when: tests for picks, slots, save/load, effects stacking.
Step E2 Chapter flow
- E2.1 Each chapter = 3 scenes: ARRIVAL (move from where you land to the Anchor area, 4-6 min, Director-paced with mobs and one boss card), HOLD (CoD-style rounds 1 to 8 with that era's pack: wall buys, box, perks, upgrade, power), ANCHOR (set piece: light/repair the Anchor, then hold 3 minutes of a max-size Director peak, then the boss). Clearing gives shards and an Echo choice.
- E2.2 src/chronicle/flow.ts (pure) state machine: hub -> chapter intro card -> arrival -> hold -> anchor -> echo pick -> next. Death: retry from the start of the scene (lose 25% shards).
- E2.3 Hub screen: a map of the four years (an original drawn timeline), chapter cards, Echoes, a Listener transcript (short lines, original).
- Done when: tests for the flow; the hub works on a phone context.
Step E3 WW1 chapter from existing content
- E3.1 ARRIVAL: start at the support line, reach the fire trench through the communication trench (existing map and nav). HOLD: Hold the Line rounds 1-8 with today's numbers. ANCHOR: the field generator and Signal Quest's radio (existing) become the Anchor: power on, finish the radio sequence, hold 3 minutes, Mudborn. This must be a thin wrapper that calls existing systems with options; do not fork them.
- Done when: WW1 chapter can be cleared in a debug run; Hold the Line by itself is unchanged.
Step E4 WW2 map: Valmont Crossroads (new lazy chunk src/eras/ww2/)
- E4.1 reference/genre/VALMONT_LAYOUT.md: a fictional 1944 Normandy-style crossroads village, 140 x 140 m: a stone church with a bell tower (the Anchor), 6 stone houses, a cafe, a farmyard, hedgerows (bocage) as walls with gaps, a sunken lane, a burnt-out half-track, a glider crashed in a field, an orchard. Night, ground mist, flares and burning houses for light. Original only.
- E4.2 Build from CC0 kits and the realism pipeline's textures (Poly Haven stone, plaster, slate). Hedgerows as cheap cards with alpha-to-coverage. Areas culling for the church and houses.
- Done when: genre:perf views valmont-crossroads, valmont-church, valmont-lane inside budget; screenshots in reference/genre/E4/.
Step E5 WW2 weapons
- E5.1 Fill the ww2 EraPack: semi-auto battle rifle (8-round clip, ejects when empty; 900 Pay wall), bolt rifle with scope (5; 1200), submachine gun (30; 1400), automatic rifle (20; 1800), pump shotgun (6; 1500), pistol (7, start), grenades (stick and pineapple shapes, original models), rocket tube (1 shot, box only), flamethrower (reuse), trench knife. Perks (original names): Iron Gut (2500, take 2.5 hits more), Fast Hands (3000, reload 50%), Second Chance (500 solo, self-revive x3), Marathon (2000, stamina x2). Upgrade: The Field Armoury (5000 / 2000 again).
- E5.2 Weapons are built with the existing gun data and view-model systems (Step 36 weapon data); new models from CC0 or the Forge kit; numbers in the pack.
- Done when: all fire, upgrade and buy; tests for the pack.
Step E6 WW2 dead
- E6.1 Re-dress Fogline zombie recipes as 1944 soldiers and villagers (recipes/genre/ww2/). Kinds: shambler, runner, crawler (Fogline numbers). Specials: Sapper (sprints at 6 m/s carrying charges, 1.2 s fuse when within 2.5 m, blast 5 m for 80 damage; shooting it early blows up the dead around it; Pay 250), Shieldbearer (carries a steel door plate, immune from the front, peeks over every 4 s for 1.2 s, shoot the head then or flank it; Pay 300), Armoured (Brute logic; front plates, shoot the back), boss The Iron Colonel (a giant in a greatcoat dragging an MG, Mudborn health logic, phase 2 at 50% charges; weak point the ammunition drum on his back).
- Done when: each spawns from ?debug and behaves per spec (tests for the fuse and the peek timing).
Step E7 WW2 chapter
- E7.1 ARRIVAL: you wake in the crashed glider, reach the village through the sunken lane. HOLD: rounds 1-8 at the crossroads, doors open the houses and the cafe, power is a field generator in the farmyard. ANCHOR: climb the church tower, start the direction finder, hold the church for 3 minutes while bells ring (huge Director peak), then The Iron Colonel.
- Done when: the chapter can be cleared on a phone context with debug help; NEEDS PHONE TEST: "Play Valmont from the glider to the church."
Step E8 Modern chapter from Holdfast
- E8.1 The modern chapter is Holdfast with a Chronicle preset: 10 days instead of 30, swarms on days 3, 6, 9 and the final on day 10, the cell mast on the Police Post roof as the Anchor (repair it on day 9 needing 6 materials and 2 parts; final swarm then the Bulwark). Echoes apply. Pure preset in src/chronicle/presets.ts.
- Done when: a debug run clears it.
Step E9 Medieval chapter (Blighthold) hook [needs BLIGHTHOLD_PROGRESS.md Step 120 not TODO]
- E9.1 Until then: the hub shows "Thornwick, 1349: the gates are still being built" and lets you skip to WW2 with no penalty.
- E9.2 When open: add ONE small hook in src/blight/ (agree it in HANDOFF first; 10 lines or fewer): enterBlight accepts optional { chronicle: { rounds: 8, onCleared(result) } } that runs Hold the Gate to round 8 then the Beacon as the Anchor and calls onCleared. Everything else stays in src/chronicle/. Commit message flags "lane: blight hook".
- Done when: the medieval chapter can be cleared, or the row says BLOCKED (gate) with the date checked.
Step E10 Listener scenes
- E10.1 Short radio transcripts between scenes (max 3 lines each, original), subtitles, an optional voice made with the existing code-made sound tools (radio static + filtered tone only; no real voice recordings unless CC0).
- Done when: every chapter has an intro and outro line set.
Step E11 Shards and unlocks
- E11.1 Shards (100 per chapter, 5 per round reached in Era Rounds) unlock cosmetic things only: soldier faces, helmet covers, era title screens, a gun finish per era. No pay-to-win.
- Done when: unlocks save.
Step E12 Chronicle balance in the simulator
- E12.1 Extend the sim to run a whole Chronicle with Echoes; target: a steady player clears each chapter in 1-3 tries on default; write reference/genre/chronicle-sim.md.
- Done when: the file exists with numbers.
Step E13 Chronicle screens pass
- E13.1 Hub, chapter intro, Echo pick, end-of-chapter and end-of-Chronicle cards in Fogline's paper-and-ink menu look, readable at 360x640.
- Done when: screenshots in reference/genre/E13/ show nothing overlapping.
Step E14 Phase E gate: GENRE.modes.chronicle.ready = true; R8; merge. NEEDS PHONE TEST: "Start the Chronicle, clear WW1, pick an Echo, start Valmont."

---------------------------------------------------------------------
PHASE F: ERA ROUNDS AND THE DIRECTOR IN EVERY MODE [start gate: R4]
---------------------------------------------------------------------
Step F1 Era Rounds
- F1.1 Endless CoD-style rounds on any built era map with that era's pack: ?mode=rounds&era=ww2 (and modern). Use Fogline's round scaling (rules/rounds.ts) through a new optional config, not a copy; for new eras use ERA_ROUNDS = { healthStart: 150, healthPerRound: 100, healthKnee: 9, healthMulAfter: 1.1, countSolo: [6, 8, 13, 18, 24, 27, 28, 28, 29], countAfter: '24 + floor(0.09 * r * r)', maxAlive: 'tier cap (24 Medium / 14 Low)', specialEvery: [5, 7] }, then scale health by 0.25 for our weapons and test the time-to-kill feels like Fogline's at the same round (sim).
- F1.2 Box rule (shared): never relocates on uses 1-3, 15% on 4-7, 30% on 8-12, 50% after; refund on relocate (already in Fogline's crate? if so reuse its numbers).
- Done when: tests for both; a round 10 run works on a phone context.
Step F2 Director in Hold the Line (setting, default ON after the sim shows pacing not difficulty)
- F2.1 Small hook in waves.ts: inside a round, spawn timing (not count) follows the Director's spawnMul; specials use the Director's timers instead of fixed slots; the round's total stays rules/rounds.ts. Settings > Game > "Director pacing" on/off.
- Done when: npm run sim with and without shows median round within +-1; existing wave tests pass.
Step F3 Director in Last Stand nights
- F3.1 The night flow gap (rules/campaign.ts flowGap) is multiplied by 1/spawnMul with a floor; the Big Push and the Mudborn are never paused (boss rule).
- Done when: campaign tests pass; sim shows relax 20-35%.
Step F4 Director in Endure, Holdfast and the Chronicle arrivals
- F4.1 Endure days and Holdfast days use Director mobs and specials; Red Nights and swarms are bosses (not paused). Chronicle ARRIVAL scenes use progress toward the Anchor for relax exit (40 m).
- Done when: each mode's debug overlay shows the Director cycling.
Step F5 Omens everywhere
- F5.1 One Omen card per night (two from night/day 5) in Last Stand, Endure and Holdfast; one per 5 rounds in Era Rounds and Hold the Line (optional setting, default off in Hold the Line to keep it classic).
- Done when: Omens show and change the numbers (tests).
Step F6 Phase F gate: R8; merge. NEEDS PHONE TEST: "Play Hold the Line to round 8 with Director pacing on, then off. Which feels better?"

---------------------------------------------------------------------
PHASE G: BALANCE, POLISH, RELEASE CANDIDATE
---------------------------------------------------------------------
Step G1 Music and sound hooks: the Director's musicLayer drives Fogline's music layers (if Fogline Step 95 is done; otherwise a simple two-layer fade); Red Night bells, swarm sirens, Nightrunner shrieks, Sapper fuse hiss, Shieldbearer clank, all code-made or CC0 (credited). Audio download for new modes under 2 MB each.
Step G2 Accessibility for new UI: subtitles for Listener lines, colour plus shape on new icons, big touch targets (44 px minimum), Plan camera usable one-handed.
Step G3 Performance pass: busiest moments in each new mode (Holdfast final swarm, Valmont church peak, Endure Red Night at gs 30) through genre:perf; fix with pooling, impostors, lower far update rates. NEEDS PHONE TEST for real fps.
Step G4 Balance: 100 sims per mode; targets: Holdfast Hard winnable 1 in 3, Quiet 2 in 3; Endure median 12-20 days; Chronicle chapters 1-3 tries; Era Rounds a steady player reaches round 12-18. Write reference/genre/balance.md.
Step G5 Docs: HANDOFF "Genre plan" section complete (files, tables, hooks, debug keys); How to play entries for each new mode (short); CREDITS for every new asset; GENRE_RELEASE_NOTES.md.
Step G6 Final gate: R8 checks, merge to main, print every GENRE_PROGRESS.md row, every NEEDS PHONE TEST line, every DONE (PARTIAL) reason, and "Done: <total>/<total>".

=====================================================================
PART 4. START NOW
=====================================================================
Do Step 0.1 now (git pull first, R1), then keep going step by step. One step per turn: read GENRE_PROGRESS.md, do the first unfinished, unblocked step and all its sub-steps, run its checks, update GENRE_PROGRESS.md (and its Next up line) and HANDOFF.md, commit `Genre <id>: <title>`, push claude/genre, end the turn with "Genre <id> done - N/<total>" and the last lines of check, test and build.

/goal Every step of GENRE_MASTER_PLAN.md (0.1 to G6) is finished in order following its Part 2 rules: a step counts only when GENRE_PROGRESS.md marks it DONE, DONE (PARTIAL) with a written reason, NEEDS PHONE TEST with one line for Timothy, or BLOCKED (gate) with the gate named, and it is committed as "Genre <id>: <title>" on branch claude/genre and pushed after npm run check, npm test and npm run build exit 0 (plus npm run perf and npm run genre:perf when a scene changed); git pull/merge origin/main happens before every phase; each phase is merged to main only after npm run check, npm test, npm run build, npm run perf, npm run genre:perf, npm run touch-layout and npm run genre:phone all pass; never edit src/blight/ except the Step E9 hook, never edit Elemental Bastions or character-forge, never deploy anywhere else, never force-push, no copied names/art/sounds from other games, stay inside the phone budgets; skip BLOCKED phases and return to them when their gate opens; if one phase collects more than 3 DONE (PARTIAL), or a check fails 3 times, or every remaining phase is blocked, stop and report. The goal is met only when the final turn prints all GENRE_PROGRESS.md rows with none TODO or IN PROGRESS, every NEEDS PHONE TEST line and DONE (PARTIAL) reason, shows the seven checks exiting 0 on main, and shows git status clean with the "Genre G6" commit merged to main; or stop after 400 turns and report the last finished step.
