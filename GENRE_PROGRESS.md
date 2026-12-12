# Genre progress
Plan: GENRE_MASTER_PLAN.md
Branch: claude/genre
Next up: C11 Territory, outposts and Blight Nests

## Baseline (Step 0.1, Dec 12 2026, main at aec73ac)
- npm run check: exit 0. npm test: 87/87 test files passed. npm run build: exit 0 (entry chunk index 1,425.30 kB / 444.00 kB gzip; blight mode chunk 260.13 kB).
- npm run perf (phone Medium, budget 480k / 270): all 14 views ok. Worst triangles: stand 453k (248 draws). Worst draws: stand 248, then along-right 246 / mid5 243 (440k).
- npm run sim (200 games, seed 1): Hold the Line median wave idle 6, steady 47 [40-50], good 100 [90-100].
- Fogline plan (PROGRESS.md): 86/100; Step 86 NEEDS PHONE TEST; Steps 87 (Difficulty), 88, 89 and on are TODO, so the R4 gate for Phases D, E and F is CLOSED.
- Blighthold (BLIGHTHOLD_PROGRESS.md): 28/130; Step 120 TODO, so the E9 hook is CLOSED.
- Realism chat (REALISM_PROGRESS.md, claude/realism): Stages 1-3 merged into main. Do not redo its stages.

## Steps
| Step | Title | Status | Commit | Note |
|---|---|---|---|---|
| 0.1 | Pull and baseline | DONE | 5f15179 |  |
| 0.2 | Save the plan | DONE | 9d6eae9 |  |
| 0.3 | Progress file | DONE | df6ddaf | 74 rows |
| 0.4 | HANDOFF section | DONE | 855a5b8 | Genre plan section at the end of HANDOFF.md |
| A1 | Mode registry and routes | DONE | 108a9b2 | src/genre/modes.ts (+test); ?mode=holdfast/chronicle/endure lazy routes show a coming-soon panel with Back (endure stays a placeholder until Phase D, its gate is closed, instead of entering Game); cards with ?genre=all marked early (reference/genre/A1/); entry chunk 1,425.30 -> 1,427.44 kB (+2.14); tools/genre/no-static-import.mjs in npm test |
| A2 | Shared save keys | DONE | a5393f9 | src/genre/save.ts (+test): GENRE_SAVE_KEYS, GenreSlot on SafeStore, migrate() never throws (junk, future versions, missing or throwing steps give null); tests: round trip, junk, v1->v2 step, blocked storage |
| A3 | Era packs | DONE | 5fcbe15 | src/genre/eras.ts (+test): EraPack for medieval/ww1/ww2/modern; ww1 built from GUNS, RACKS, CRATE, TONICS, ARMOURER, ZOMBIES and tested number by number (reupgradeCost null: Fogline's bench is once per gun); ww2 uses the E5 numbers given, damage borrowed from a Fogline gun (`like`) and flagged todo E5/E6; modern flagged todo C14; medieval names only (Blighthold has no weapon tables yet), todo E9; the test fails if a todo outlives its step; ERA_PAY + repairCap/doorCost/downedLoss |
| A4 | Shared world clock | DONE | b0bc474 | src/genre/clock.ts (+test): hourOf, clockText, isNight, dayOf (1-based, midnight roll), lightLevel (45 s ramps ending at 21:00 / starting at 06:00), skipToDawn, hoursUntil, timeAt; tests at 05:59, 06:00, 20:59, 21:00, roll-over, sleep |
| A5 | Shared crowd renderer | DONE | a3f93ec | src/genre/crowdrules.ts (+test: hysteresis, caps 24/14, ring wait, fade, phases, 5000 members O(n)); src/genre/crowd.ts bakes 8 body variants x 8 views x 4 walk phases into one 512x4096 atlas, far members one instanced draw with 0.9-1.1 scale and per-member phase, 0.25 s dither fade; src/genre/track.ts (dispose discipline); bench ?mode=holdfast&bench=crowd (150 walkers): Medium 25k tris / 29 draws, near cap full 156k / 97, Low 110k / 61 (genre:perf); near/far shots in reference/genre/A5/. VAT (three-vat) not added: impostors already cost one draw for the whole far crowd, so there is nothing cheaper to win on High |
| A6 | Genre perf and phone checks | DONE | d15157a | tools/genre/perf.cjs (npm run genre:perf: views from reference/genre/perf-views.json vs reference/genre/perf-budget.json; crowd-bench 25k/29, crowd-close 156k/97, crowd-close-low 110k/61) and tools/genre/phone.cjs (npm run genre:phone: 390x844 touch, 90 s bot per route through window.fogline / window.genre, fails on console errors, unhandled rejections, over-budget frames after the simpler models stream in, stuck loading; hold 390k/206, stand 451k/263, crowd 124k/72, three placeholders ok; shots in reference/genre/phone/) |
| A7 | Phase A gate | DONE | 7b4afa0 | R8 on claude/genre with origin/main merged (no new main commits): check 0, test 95/95, build ok, perf 14/14 ok (worst stand 452k/244), genre:perf 3/3 ok, touch-layout all layouts clear, genre:phone 6/6 ok (hold 400k/214, stand 456k/265, crowd 131k/74, 3 placeholders); merged as 'Genre phase A into main'. Also: the genre tools start vite with node directly so stopping them stops the server. B1-B3 (pure rule files, nothing uses them yet) went to main with it |
| B1 | Intensity | DONE | fbc9edf | src/director/intensity.ts (+test): each source (hurt 1.2 per % health, downed 35, grabbed 20, kill within 8 m up to 8), clamp 0..100, no decay while engaged, 3 s hold then 6/s |
| B2 | Pacing states | DONE | a21c596 | src/director/director.ts (+test): BUILD_UP/SUSTAIN/FADE/RELAX with a fake clock; sustain 3-5 s, relax 30-45 s, 40 m progress ends relax; mobs on 90-180 s timers sized 10-18 capped by maxAlive and the phone cap, 75% behind, none in FADE/RELAX; Gasbag forceMob; specials only in full threat; bosses never paused, BossDeck never deals the same boss twice in a row over 1000 draws; seeded timelines repeat; outputs hold no health or damage. Extra: calmBefore() for the Calm Before omen |
| B3 | Omens | DONE | 7f68353 | src/director/omens.ts (+test): 16 original cards with weight, minNight and multiplier effects; drawOmens(night, seed, already) deterministic, 1 a night and 2 from night 5, maxStack 3, no duplicates or cards in play; combine() multiplies, adds, ors. Card UI comes with each mode's night screen |
| B4 | Director in the simulator | DONE (PARTIAL) | 6d9f71a | tools/sim.ts --director and director-report; reference/genre/director-sim.md with 100 runs x 3 seeds: median round 46 vs 44/46/45 (within +-1 on 2 of 3 seeds), but 0.1 peaks per 10 min and 0% relax, against targets of 3-6 and 20-35%. Reason: the sim's Hold the Line is ranged and 1-D (player kills at a median 43 m, squad of 24 around them), so the plan's close-fighting intensity sources almost never fire; widening them was tried and put back because intensity would stop meaning danger. Judge in play: F2 must not default the Director on without a phone test |
| B5 | Director debug overlay | DONE | 94705fb | ?debug&director in Hold the Line: state, intensity, spawn x, music, 60 s strip, what it would send; lazy chunk; reference/genre/B5/director-overlay.png |
| B6 | Phase B gate | DONE | 99c44f3 | R8 on 94705fb: check 0, 96/96 tests, build, perf 14/14 (worst stand 428k/241), genre:perf 3/3, touch-layout clear, genre:phone 90 s each (hold 399k/206, stand 461k/269, crowd 147k/72). Merged to main |
| C1 | Holdfast shell | DONE | 3c6ce11 | src/eras/modern/mode.ts + app.ts + world.ts + survivor.ts: ?mode=holdfast card (Enter Ridgeway / Back), a 160 m ground, the survivor in third person (soldier_2, Walk/Sprint/Idle), phone controls, pause, Back; one Stage and Input. genre:memcheck 5 enter/leave cycles: geometries 2, textures 2, UI nodes 7 every time (reference/genre/memory.json). genre:phone holdfast 30 s: 27k tris / 10 draws, no errors. Entry chunk unchanged (1,442.83 kB), Holdfast a lazy chunk |
| C2 | Ridgeway blockout | DONE (PARTIAL) | bcabe51 | reference/genre/RIDGEWAY_LAYOUT.md + src/eras/modern/ridgeway.ts (+test: blocks 40x40 with 10 m roads, 40x30 yard inside the centre, 2 entries per side on roads, every search building's door walkable, roads clear). Code-made placeholder blockout: one merged mesh per block (blockout.ts), search buildings are open rooms with a door facing town, fenced yard with shop, forecourt, car wash; street lamps that glow only with Power, 4 real lights at the yard (none on Low); day/night from the shared clock (lights.ts, ?hour=22). genre:perf holdfast-yard 29k/17, street 29k/20, roof 29k/19, roof Low 29k/19, night 29k/17; memcheck still flat. PARTIAL: no Kenney or Quaternius art yet (the kenney.nl download is refused from here; Tim, see NEEDS below), no interior hiding (rooms are small and roofed), and the day sky is still the night sky (only light and fog change). Also committed ahead: outposts.ts (+test), the C11 rules ridgeway.ts reads block ids from. NEEDS TIM: open kenney.nl/assets/city-kit-commercial, kenney.nl/assets/city-kit-suburban and kenney.nl/assets/city-kit-roads, press Download on each (then 'Continue without donating'), and put the three zip files in tools/incoming/ |
| C3 | Survivors as data | DONE | 66077f1 | src/eras/modern/people.ts (+test): Survivor = Fogline's Person (rules/people.ts, unchanged) + job, standing, standingXp, morale, injured, infected, home, modern traits, health. 8 modern traits (mechanic, nurse, farmer, lookout, sprinter, heavy sleeper, hothead, hoarder) with their numbers; standing +1 a kill, +10 a rucksack, +25 a mission, Resident at 100, Pillar at 300 with a perk from PILLAR_PERKS; tests for thresholds, trait effects, save/load and junk |
| C4 | Jobs and the daily tick | DONE | c645463 | src/eras/modern/colony.ts (+test): JOBS and UPKEEP as the plan gives them; dayTick pays upkeep, runs jobs, rolls scavenger risk (hurt 70 / bitten 20 / lost 10), heals, infection, shortages (no food: -10 morale and -10 health each; no medicine: the injured worsen; no fuel: power off); report lines with names. Test: 30 days x 200 seeds for 6 people and one farm: stock never negative, every death from a named roll. Changed from the plan: UPKEEP.fedHeal 5 (fed survivors heal a little), or a plan-number colony of 2 scavengers / 2 farmers starves by day 20 |
| C5 | Morale | DONE | aef9de9 | src/eras/modern/morale.ts (+test): lasting modifiers (watchtower +5 / none -7, beds +5 / -2 a missing bed, hot meals +5, power +4, Pillar leader +5, hothead -3), timed ones that count down and drop (death -15 3 days, fight -7 1, swarm held +10 2, rescue +6 1), clamp -100..100; below -25 15% a fight, below -50 10% someone leaves with 2 supplies, above 25 build x1.15 and upkeep x0.9, above 50 xp x1.1; panelRows for the Morale panel (shown on the day screen in C17) |
| C6 | Building: Plan camera and grid | DONE | 858843d | src/eras/modern/plan.ts (+test: pan clamp, pinch 0.6-1.6, 60-degree pose, ground ray, portrait ortho) and planui.ts: a Plan button lifts the camera (orthographic on portrait phones), one finger pans inside the yard, two pinch; a row of buildings with costs, tap the ground for a green or red ghost with the reason, Turn, Build (pays), tap an unfinished one and Cancel (full refund), Back. Builders finish it over days (C7), or hold USE (shows BUILD) beside it: 10 BP a second. buildings.ts (+test) holds the footprints, 2 m snap and canPlace. Phone context (390x844, touch): placed a Bunkhouse (20 -> 14 materials), cancelled (back to 20), placed again, red ghost on the shop, Back, held the BUILD button 4 s: finished; no errors. Screenshots reference/genre/C6/. Not yet: the hammer's 25 m noise (heat comes in C10) |
| C7 | Facilities (first set) | DONE (PARTIAL) | bbc0ba7 | src/eras/modern/buildings.ts (+test): the plan's 11 buildings and costs (Infirmary 10M + 2 medicine; Radio Mast and Bench need Power) plus the 8 leader buildings; buildingDay() gives the tick its modifiers and a daily-report line per building (beds, garden worked or dry, rain tanks, kitchen -15% food, infirmary infection x0.5, workshop repair points, watchtower, storage caps, generator power and fuel, radio, bench, greenhouse +3 food, barracks beds and -3 morale, training yard +25% xp, field clinic heals all...). colony.ts dayTick takes those (DayMods). Test: every building built from 0 by its own build points shows its line; kitchen, greenhouse, field clinic, infirmary, storage cap, workshop, training yard and barracks change the numbers. Each building is one simple mesh for now (blocks in C6; the merged CC0 look waits for the kits, see C2) |
| C8 | Walls, gates and defences | DONE | 4a850d5 | src/eras/modern/walls.ts (+test): wall tiers, gate (x2 with Fortification), spikes (15/s, slow 50%), wire (slow 70%, 20 durability), floodlight (needs Power); the dead pick the weakest segment within 20 m; walker 6 hp/s, runner 4, Brute 30, Bloater burst 300 within 4 m; repair cost and points; unlocks. Tests: hp, pick-weakest, repair, and a scripted 20 walkers breaking a fence line one weakest segment at a time. Walls go into Plan mode with the swarms (C12) |
| C9 | Recruits and the roster | DONE | 2dafa6b | src/eras/modern/recruits.ts (+test: radio needs a mast, power and once a day, about 40%; hiding 25% on a first search; start with you + 1; names never repeat; the same name wears the same body). roster.ts: Roster button and screen (initials badge in place of a Character Forge face, Fogline and modern traits, standing, health, morale, home, a job picker, Play as, Call on the radio with the reason when it can't). crew.ts: up to 6 others standing at their job's spot in the yard (Idle, LODs). Phone context: changed Bram to scavenger, radio brought Ines in, played as Bram (body swapped to his), 2 crew shown, 84k tris / 26 draws, no errors; screenshots reference/genre/C9/. memcheck flat (body swaps now free their skeletons' bone textures). Radio recruits join at once (the plan's 'waits at a marked block' comes with the map in C17) |
| C10 | Scavenging runs | DONE | this commit | Containers in grocer/pharmacy/etc. rooms; hold SEARCH (crouch = slow and quiet, standing = fast and loud -> heat); rucksack slows you, drop-off at the yard adds stock; first search can find a hider to recruit; third-person camera now stops short of walls and rooms get fill light. Phone flow: 5 containers, home with 4 food/1 ammo/1 materials, no errors; memcheck flat. |
| C11 | Territory, outposts and Blight Nests | TODO |  |  |
| C12 | Swarm schedule | TODO |  |  |
| C13 | Night and Nightrunners | TODO |  |  |
| C14 | Modern weapon pack and zombies | TODO |  |  |
| C15 | Research | TODO |  |  |
| C16 | Leaders | TODO |  |  |
| C17 | Holdfast campaign loop, saves and screens | TODO |  |  |
| C18 | Phase C gate | TODO |  |  |
| D1 | Endure mode switch | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| D2 | Needs with four levels | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| D3 | Heat map | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| D4 | Wounds by facing and infection | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| D5 | Red Night | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| D6 | World events | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| D7 | Building and base | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| D8 | Loot that runs out | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| D9 | Stragglers | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| D10 | Endure HUD and day screen | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| D11 | End and score | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| D12 | Endure in the simulator | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| D13 | Phase D gate | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| E1 | Chronicle rules and save | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| E2 | Chapter flow | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| E3 | WW1 chapter from existing content | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| E4 | WW2 map: Valmont Crossroads | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| E5 | WW2 weapons | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| E6 | WW2 dead | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| E7 | WW2 chapter | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| E8 | Modern chapter from Holdfast | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| E9 | Medieval chapter (Blighthold) hook | TODO |  | also needs BLIGHTHOLD_PROGRESS.md Step 120 not TODO (TODO on Dec 12) |
| E10 | Listener scenes | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| E11 | Shards and unlocks | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| E12 | Chronicle balance in the simulator | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| E13 | Chronicle screens pass | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| E14 | Phase E gate | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| F1 | Era Rounds | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| F2 | Director in Hold the Line | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| F3 | Director in Last Stand nights | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| F4 | Director in Endure, Holdfast and Chronicle arrivals | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| F5 | Omens everywhere | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| F6 | Phase F gate | TODO |  | gate closed on Dec 12 (Fogline 87-89 TODO); Phase D/E/F waits |
| G1 | Music and sound hooks | TODO |  |  |
| G2 | Accessibility for new UI | TODO |  |  |
| G3 | Performance pass | TODO |  |  |
| G4 | Balance | TODO |  |  |
| G5 | Docs | TODO |  |  |
| G6 | Final gate | TODO |  |  |
Done: 27/74
