# Fogline progress
Plan: FOGLINE_MASTER_PLAN.md
Branch: claude/fogline-plan (cloud session; merge into main when Timothy is happy)
Next up: Step 68: Wounds and bandages

| Step | Title | Status | Commit | Note |
|---|---|---|---|---|
| 1 | Groundwork and baseline | DONE | f28b441 | checks pass; phone Medium baseline: front 472k tris / 254 draws, along trench 498k / 281 (already over 480k / 270), portrait 445k / 236; desktop front 456k / 242, along 494k / 274; title 454k / 250. Headless game ms 7–15 (info only). Shots in reference/baseline/ |
| 2 | Clean up known loose ends | DONE | see git log | HANDOFF wave formula fixed (real one is 6 + 4n, +n on big waves); turn-your-phone div and spine_01 leak were already fixed by earlier chats (reactions.ts bends spine_02, Body.update() resets bends); no console.log / TODO left in src; tsc with unused-locals flags is clean |
| 3 | Test runner for game logic | DONE | see git log | npm test = tools/run-tests.mjs (runs every src/**/*.test.ts); wave makeup moved to pure src/game/rules/waves.ts (WAVES table) with waves.test.ts; game unchanged (wave 1 = 10 checked in headless phone run). No tests/ folder: tests sit next to their code |
| 4 | Game modes and a game state machine | NEEDS PHONE TEST | see git log | state.ts + state.test.ts; mode screen; ?mode=hold/stand. Checked headless: mode screen desktop+phone, pause > resume returns to break, game over. PHONE: tap Play, check the mode screen fits and Hold the Line starts |
| 5 | Save system | DONE | see git log | save.ts (SaveFile, SafeStore, migrate, wipe) + save.test.ts (round trip, no save, old key, broken JSON, blocked storage). Best score moved onto it (old fogline.best read in, checked headless). Settings kept on their own key, which already falls back safely: moving them would have broken nothing but gained nothing |
| 6 | Game events and noise events | DONE | see git log | events.ts bus + NOISE table + events.test.ts; emits shotFired, zombieHit/Killed (player + squad), waveStart/End, playerHurt, noise (guns, mounted guns as 'hmg', flares, shells). Checked headless: shotFired, waveStart, noise seen; nothing visible changed |
| 7 | Debug overlay | DONE | see git log | debug.ts overlay + N/K/Y/F keys and phone buttons (debugKey() for later steps); Horde.debugNextWave/debugKillAll. Only built with ?debug. Mid-wave 3 baseline shot added: phone 494k tris / 293 draws (with debug panel 538k / 303 in a busier moment) |
| 8 | Performance check script | DONE | see git log | npm run perf passes: front 468k/256, along L 498k/282, along R 494k/277, over-top 458k/243, mid-wave 5 514k/317 (budget = baseline +3% until Step 9). Game ms info only |
| 9 | Back under the phone budget | DONE | see git log | Budget now 480k/270 for every view (reference/perf-budget.json). Worst view 498k/282 -> 443k/223: skinned bodies get real frustum culling (roomy bind-pose spheres), gear casts shadows only with its body. areas.ts + rules/areas.ts (tested) ready for Steps 23-25; nothing registered yet. Screenshots match the baseline |
| 10 | Stamina | NEEDS PHONE TEST | see git log | stamina.ts (+test: sprint lasts ~7.2 s). PHONE: sprint (push stick to the edge) until it stops; check the thin bar under health, the breathing and the aim shake feel right, and that normal play without much sprinting feels the same |
| 11 | Melee | NEEDS PHONE TEST | see git log | melee.ts + rules/melee.ts (tested). Headless: a crawler dies to 2 strikes, events fire. PHONE: tap MELEE next to a zombie on the fire step; check the swing reads in both views and the button is easy to reach |
| 12 | Crouch-walk and movement noise | DONE | see git log | footnoise.ts: noise events from footsteps (sprint 14 m / walk 6 / crouch 2 / land 8 / ladder 5, checked headless), debug ring + panel line; crouch 1.5 -> 1.8 m/s |
| 13 | Vaulting | NEEDS PHONE TEST | see git log | rules/vault.ts (+test: crate, wall, bank, arc) + FpsPlayer.startVault. Headless: fire step -> parapet works; walking back drops into the trench. Third-person pose is a tuck (crouch) through the vault, not a hands-on-top IK pose. PHONE: face the parapet on the fire step, tap jump: you should go up and over; try a crate in the supply area |
| 14 | Camera and aiming polish | NEEDS PHONE TEST | see git log | Shoulder swap (X / phone ◧ / d-pad), per-gun aim zoom in third person, 3 new look-speed sliders + shoulder toggle (saved). Headless: left shoulder along the narrow trench stays out of the walls. Desktop key is X (C is already crouch). PHONE: tap ◧ in the trench and on the fire step; try the aiming look-speed slider (touch aiming is now x0.7 instead of x0.5) |
| 15 | Downed and revive | NEEDS PHONE TEST | see git log | Headless: downed -> Mercer ran over and revived in ~4 s (40 hp); with the whole squad dead: bled out -> game over card with Times downed. PHONE: let zombies get you; check the red-grey screen, muffled sound and that crawling with the revolver feels right |
| 16 | One interaction system | NEEDS PHONE TEST | see git log | MG and pick-ups go through game.interact; checked headless (MG mount/leave, Lewis gun taken). Controller use stays LB (X is reload). |
| 17 | Controls check and phone haptics | NEEDS PHONE TEST | see git log | Key remapping (swap on clash, saved), stick-on-the-right mirror, button size, controller prompts (LB...), grenade on G / RB. npm run touch-layout: all 16 layouts at 360x640 and 430x932 clear. Haptics capped at 8/s (headless: 30 hits -> 8). Upright: crouch moved under the left thumb, context button above R. PHONE: feel the vibration (Android; iPhone Safari has none), try mirrored + large |
| 18 | First-time tutorial | NEEDS PHONE TEST | see git log | Headless: fresh save shows the move tip, walking clears it and saves it; fire tip at wave 1 (landscape and upright, clear of the crosshair, banner and buttons); with all tips saved nothing shows. Replay button on How to play. PHONE: first game on a fresh browser: do the tips come at sensible moments and read well? |
| 19 | Pay (points) | DONE | see git log | Wallet + PAY table + wirePay (tests). Headless ?debug: melee hit +10, melee kill +130 (500 -> 640). Debug key M = +5000 Pay (P is pause). |
| 20 | Pay on the HUD | NEEDS PHONE TEST | see git log | Pay readout + grouped floating +/- numbers; wave report and game-over rows. touch-layout (now also checks Pay vs ammo/health) clear in all 16 layouts. Fixed: Step 18's tip box had taken the HUD's .tip class (Reloading... was invisible); renamed .coach. PHONE: is Pay readable at a glance? |
| 21 | Sandbag barricades | NEEDS PHONE TEST | see git log | Headless: a tank tore barricade 3 down layer by layer and climbed through; holding E on the fire step rebuilt 3 layers for +30 Pay. npm run perf passes (front 381k, mid5 428-477k over 4 runs: busy waves are close to the line now that zombies gather at barricades). Sandbags dropped to 80 triangles to pay for it. PHONE: hold FIX to rebuild; do barricades read clearly in the dark? |
| 22 | Locked areas you buy open | DONE | see git log | Gate across the fire trench at x=-52 (750 Pay): headless, walking west stops at -51.5; with 500 Pay it refuses and takes nothing; with 1500 it opens (750 left), the planks fall and you walk through. Zombies spawn only in front of open parts. |
| 23 | New area 1, the communication trench and support line | NEEDS PHONE TEST | see git log | Zig-zag comm trench (x 6 -> 1 -> 7 -> 2) to a 60 m support trench at z 40; gate 1000 Pay. Headless: bought it, walked in; zombies from behind come through the breach, down into the support trench and along the zig-zag to the fire trench. perf passes twice (front 388-434k, mid5 433k, support 285k, comm 333k) after splitting sandbag chunks to 10 m. Inside: ammo box; slots kept for rack/tonic/generator. PHONE: walk it; is it too dark; do the corners feel tight? |
| 24 | New area 2, the HQ dugout | NEEDS PHONE TEST | see git log | Stairs off the support trench's back wall, door + blanket (1250 Pay), room with frames, bunks, map table, candles, telephone, gramophone, one warm lantern. Headless: blocked at the door, bought it, walked down to the room floor; enclosed sound 1.0; no rain inside; perf hq view 196k. PHONE: does the dugout read well (light level, the stairs)? |
| 25 | New area 3, the ruined farm in no-man's-land | NEEDS PHONE TEST | see git log | Walled farm compound (two rooms, barn, cellar hatch, chimney, beams) at x -42..-20, z -66..-55, built into the field's meshes (no new draw calls); wire coil on the door, 1500 Pay to a sapper; very dark inside; zombies spawn all round and climb in over 5 breaches, go round inside walls. Headless: blocked at coil, refused at 500, bought, walked in, darkness 1.0; a shambler climbed the west breach and came through both inside doorways to the player. Perf ruin 303k, mid5 462k. PHONE: is the ruin too dark to fight in? |
| 26 | Weapon racks | NEEDS PHONE TEST | see git log | Racks: rifle 600 (x -9) and shotgun 1200 (x 21) in the fire trench, revolver 500 in the support line, Lewis gun 1800 in the ruin; ammo half price; carry 2 (buying swaps out the held gun); free Lewis/shotgun gone from Hold the Line; ammo boxes 50 Pay. Headless: refused at 500, bought shotgun (rifle swapped out), bought a refill for 600, box took 50. Perf mid5 426k. PHONE: can you read the chalk outline and the price prompt? |
| 27 | The Quartermaster's Crate | NEEDS PHONE TEST | see git log | Crate at x 36 in the fire trench (then the support line or the ruin): 950 Pay, guns flick past 3 s, take within 10 s, moves after 4-9 uses (slam, whistle, gurgle, sinks, rises elsewhere); red flare marks it; odds unit-tested. Headless: refused at 500, rolled a shotgun, took it (rifle swapped out), forced a move: it came up in the support line. PHONE: can you find the crate by its flare, and see the gun over it? |
| 28 | The field generator (power) | NEEDS PHONE TEST | see git log | Generator in the support line: hold use 3 s, coughs twice, runs (engine loop made in code), 17 lamps come on outward from it, nearest 2 cast light; HUD objective 'Start the generator' until done. Tonics/bench/traps (29, 30, 32) will check power.on. Headless: objective shown, held E, started, all 17 lamps lit, objective gone; touch layouts clear; perf mid5 431k. PHONE: can you see the objective line and the lamps? |
| 29 | Field Tonics (perks) | NEEDS PHONE TEST | see git log | Four tonic posts (fire trench x -38, support line, HQ dugout, ruin), each rolled per game from six: Iron Ration, Quick Hands, Second Wind, Long Legs, Pack Mule, Steady Hand; 'no power' until the generator runs; drink animation + cork, gulp, breath; HUD badges; all lost when downed. Headless: no power refused, drank Pack Mule (carry 3), all six: reload 0.5, sway 0.45, stamina drain 0.6, a 10 hit took 4, Second Wind got up; downed lost them all. PHONE: are the badges readable beside the health bar? |
| 30 | The Armourer's Bench (weapon upgrade) | NEEDS PHONE TEST | see git log | Bench in the HQ dugout: 5000 Pay with power, 4 s of work (wheel, sparks, scraping), take it back within 15 s or it's gone; won't take your only gun. Upgrades: Kingsman's Rifle, Widow Maker, The Gravedigger, Hellfire Lewis (about 2x damage, bigger magazine and spare, deeper report, dark finish, glowing sight); lost when the gun leaves your hands. Headless: 'no power', bought, rifle on the bench, took back Kingsman's Rifle (15 rounds, torso 220). Perf mid5 423k. PHONE: is the upgraded gun's dark finish too dark to read? |
| 31 | Drops (power-ups) | NEEDS PHONE TEST | see git log | Drops: 6 kinds, emblems, HUD rings; headless pickup/effects ok; phone: rings under objective |
| 32 | Traps | NEEDS PHONE TEST | see git log | Traps: live wire, petrol trench, spring mines; headless kills/hurt/cool-downs ok; phone: placing mines by button |
| 33 | Rules core and simulator | DONE | see git log | Rules core (guns/zombies/squad/pay/player/waves timing) + npm run sim; idle 6 (Dec 10: 4-5), steady 37-40 |
| 34 | Round scaling | DONE | see git log | rules/rounds.ts ROUNDS (health +0.5%/+1.2%, counts +4/+1.5 after 10, specials slots); tests; sim: steady 45 = Step 33, idle 6; reference/balance.md |
| 35 | The Signal Quest (hidden story objective) | NEEDS PHONE TEST | see git log | Signal Quest: 4 parts (shuffled), glints, hints by call-out, telephone, hold a round, barrage + dawn, medal; ?debug I; phone: finding parts, the ending |
| 36 | Weapon data and ammo types | DONE | see git log | GUNS holds every gun number; racks/Crate/noise read it; guns.test.ts |
| 37 | Bullets go through zombies | DONE | see git log | pen per gun, -35% per body, ShotPay caps hit awards at 3 |
| 38 | Semi-auto pistol and trench submachine gun | DONE | see git log | semi + smg; racks x -27 line / x -16 support; Crate; box-mag reload; perf ok (mid5 471k/263) |
| 39 | Scoped sniper rifle | DONE | see git log | scoped rifle, Crate-only (w 6); scope overlay, 15 deg, breathing sway + steady spell |
| 40 | Grenades | DONE | see git log | frag + stick, cook/arc/bounce, blast kills a huddle of 5; RB not LB (LB is use); perf ok |
| 41 | Flamethrower | DONE | see git log | perf burn view 410k/229; NEEDS PHONE TEST (flame light cost) |
| 42 | Melee weapons | DONE | see git log | club/bayonet/spade; perf mid5 467k/259; third person shows butt jab only |
| 43 | The Storm Coil (wonder weapon) | DONE | see git log | chains 5 (8 upgraded); perf coil 400k/219; Signal Quest reward not done (plan says or) |
| 44 | Weapon mods | DONE | see git log | 5 mods at the HQ shelf; stack test; perf ok |
| 45 | Loadout and carrying | DONE | see git log | wheel + ground drops; NEEDS PHONE TEST (wheel drag); touch-layout 0 FAIL |
| 46 | Sight | DONE | see git log | sight cone + range; sneak/flare checked headless; no scene change (perf not rerun) |
| 47 | Hearing | DONE | see git log | louder-wins hearing; shot turned all zombies 49-95 m; flares/shells ignored |
| 48 | Hordes | DONE | see git log | Packs of 4-15 walk in formation behind a leader; loud noises pull nearby packs |
| 49 | Paths in the trench network | DONE | see git log | One route graph over all trenches + dugout; cached routes; climb out after players in no-man's-land |
| 50 | The Howler | DONE | see git log | Howler from round 8: hangs back, screams (pulls packs, stuns within 8 m, calls 3-6); head always bursts; committed with Step 51 |
| 51 | The Gasbag | DONE | see git log | Gasbag from round 6: bursts on death or on reaching you, 10 s cloud, cough, tint; zombies immune; committed with Step 50 |
| 52 | Gas rounds (special rounds) | DONE | see git log | committed together as Step 52-54 |
| 53 | The Stalker | DONE | see git log | committed together as Step 52-54 |
| 54 | The Brute (tank upgrade) | DONE | see git log | committed together as Step 52-54 |
| 55 | The Mudborn (boss) | DONE | see git log | Mudborn boss; perf passed; sim median 46 |
| 56 | Last Stand, bare bones | NEEDS PHONE TEST | see git log | rules/campaign.ts (+test), steady flow, day screen, Continue, ?debug J; headless: night > J > day > Stand to > reload > Continue. PHONE: Play > Last Stand, hold a while, pause > Main menu, Continue; check the day screen fits upright and sideways |
| 57 | Night, dawn and weather in Last Stand | NEEDS PHONE TEST | see git log | rules/night.ts (+test, light never jumps); dusk/night/small hours/dawn looks, 4 weathers, lightning, dawn retreat; headless shots at 4 times. PHONE: play a Last Stand night (?debug, J skips): check the dusk and dawn light look right on the phone and a storm's flash isn't too harsh |
| 58 | Inventory with weight | NEEDS PHONE TEST | see git log | inventory.ts (+test), screen (I / Tab / Pause > Inventory), use / load / wear / equip / drop (sack), weight slows; saved in the campaign; touch-layout clear. PHONE: Pause > Inventory in Last Stand: rows easy to tap, list scrolls, Drop leaves a sack you can TAKE |
| 59 | Searching | NEEDS PHONE TEST | see git log | 18 spots (crates, dugout shelves, packs on the dead, farm cupboards); hold SEARCH, crouched = careful/quiet, standing = quick/loud; marked open + dark till dusk; Last Stand opens all gates; perf ok incl. new stand views. PHONE: in Last Stand find a crate on the back wall, hold SEARCH standing and crouched; check the ring and the opened lid read in the dark |
| 60 | Loot tables | DONE | see git log | loot.ts (+test: 10,000 rolls a table, nights 1 and 14); 6 tables by place and rarity, rarer later; guns found are laid on the ground; from night 5 a special may guard field / farm spots (checked headless: none night 1, 7 on night 14 over 108 searches) |
| 61 | Five supplies | DONE | see git log | rules/supplies.ts (+test); food, medicine, ammunition, materials, fuel spent at each dawn by men alive, kills and wounded; running out slows the squad's fire (ammo) or starts the night hurt (food); day screen supply bar + Supplies tab + hand-in of finds (checked headless desktop + portrait: 60 food → 35 after night 1, hand-in adds and empties the pack, saved) |
| 62 | Crafting | NEEDS PHONE TEST | see git log | crafting.ts (+test: 12 recipes, each made from exactly its items, facilities and levels gate them, makeable first); Make tab in the Kit screen and the day screen; facility recipes wait for Step 64. Headless: bandage made mid-night, wire coil on the day screen (saved), Hold the Line too; touch-layout clear. PHONE: Pause > Inventory > Make, and the day screen's Make tab: rows and Make buttons easy to tap |
| 63 | Base storage and packs | NEEDS PHONE TEST | see git log | rules/dump.ts (+test) + supply dump model in the support trench (1 draw, Last Stand only); DUMP drops off: supplies into stock, other finds into the dump's store, own kit + worn pack kept; day screen lists the store (Take) and crafts from it; packs already in the loot tables. Headless: +5.5 food +20 rounds at night, cloth/explosive stored, Take works, saved; perf ok (support 293k/192). PHONE: in Last Stand walk back down the comm trench to the dump (left along the support trench), tap DUMP; check the pile is easy to find in the dark |
| 64 | Facility slots | NEEDS PHONE TEST | see git log | base.ts (+test: costs, sizes, levels 1-3, upkeep, beds, slot limits, save); day screen Base tab; work party of 2 men a job hammers at a timber frame through the next night, finished at dawn; models merged (1 draw); facility recipes unlock. Headless: Workshop + Kitchen ordered (20 -> 4 materials), 4 men at the sites, both level 1 at dawn, saved; perf ok. PHONE: day screen > Base: build a Field Kitchen, Stand to, walk to the support trench and watch the men hammer; check the slot buttons are easy to tap |
| 65 | Aid Post | NEEDS PHONE TEST | see git log | rules/aidpost.ts (+test: heals 30% of a wound a day with none, 60/80/100% by level, nothing without medicine); wounds now carry over between nights (saved); Squad tab lists the wounded; serum at level 2, splints at 1 (recipes); model: stretchers, plain chest, lantern posts (lamp glass is 1 unlit mesh). Headless: 30 hp -> 51 without, -> 72 with level 1; serum made at level 2; perf ok. PHONE: build an Aid Post, look at it at night: lanterns read as lit, nothing looks like a real-world emblem |
| 66 | Workshop | NEEDS PHONE TEST | see git log | rules/workshop.ts (+test); guns and blades wear in Last Stand (shots, blows); day screen Make > Workshop: repair (materials, cheaper by level), mods from level 2 (materials + scrap/cloth); repair kit mends the gun in hand anywhere; carried guns, mods, blade and wear now saved (Continue restores them). Jams from wear wait for Step 73. Headless: one shot = 99.75%, kit 42 -> 82%, repair 50 -> 100% for 4 materials, muzzle cap fitted and back after reload. PHONE: day screen > Make, scroll to Workshop: rows and buttons easy to read and tap |
| 67 | Field Kitchen, stores and bunks | DONE | see git log | rules/kitchen.ts (+test: less food by level, beds, rum); dawn food cut by the kitchen (25 -> 16.3 a night at level 2 for 25 men, checked headless); ration tins packed from food; rum store (a tot a day into the dump); 10 beds in the line's dugouts + bunks/shelters, shortage shown at the top of the day screen. Tired/shaken effects wait for Steps 70-71 |
| 68 | Wounds and bandages | TODO | | |
| 69 | Trench Rot (infection) | TODO | | |
| 70 | Hunger, thirst and tiredness (Last Stand only) | TODO | | |
| 71 | Nerve (morale and panic) | TODO | | |
| 72 | Status icons | TODO | | |
| 73 | Durability and jams (Last Stand only) | TODO | | |
| 74 | The squad as a community | TODO | | |
| 75 | Skills by doing | TODO | | |
| 76 | Squad orders | TODO | | |
| 77 | Play as someone else | TODO | | |
| 78 | Turned squad men | TODO | | |
| 79 | Lookout post and searchlight | TODO | | |
| 80 | Defences you place | TODO | | |
| 81 | Raids over the top | TODO | | |
| 82 | Field map and compass | TODO | | |
| 83 | Nests | TODO | | |
| 84 | Orders from HQ (daily missions) | TODO | | |
| 85 | Last Stand campaign loop | TODO | | |
| 86 | Medals and unlocks | TODO | | |
| 87 | Difficulty | TODO | | |
| 88 | End screens | TODO | | |
| 89 | Hold the Line extras | TODO | | |
| 90 | HUD pass | TODO | | |
| 91 | Menus | TODO | | |
| 92 | Accessibility | TODO | | |
| 93 | Phone layout pass | TODO | | |
| 94 | Sounds for the new systems | TODO | | |
| 95 | Music that follows the fight | TODO | | |
| 96 | Fog and light pass | TODO | | |
| 97 | Performance pass | TODO | | |
| 98 | Balance and bug bash | TODO | | |
| 99 | Tests and docs | TODO | | |
| 100 | Release candidate (no deploy) | TODO | | |
Done: 67/100

## Notes
- Step 1: `npm install`, `npm run check`, `npm test` (move tests passed), `npm run build` all exit 0 on Dec 11. `tools/shots/shot.cjs` was missing and is now written (usage at its top). Mid-wave screenshot waits for Step 7.
