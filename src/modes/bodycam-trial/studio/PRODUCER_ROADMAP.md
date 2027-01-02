# Fogline production roadmap

**Decision for the next wave · 29 December 2026 · Pillar 0**

Give the first integration slot to the WW1 service rifle. Let a player step up, pick a gap in the wire, fire, work the bolt and find that same gap again. In parallel, finish one short asylum run in which turning to cover a reload costs sight of the door. Hold the other weapon and wing integrations until those two decisions survive on a phone.

## Milestones

These are proposed review windows measured in working days from an integration base with an assigned reviewer. Reforecast at each exit. A window slipping by two days triggers the cuts below. A blocked dependency stays visible even when the prototype passes.

| Review | Time box | Accountable lead | Evidence required to advance |
| --- | --- | --- | --- |
| M1 · Vertical slice | Days 1–5 | Gameplay lead | One repeatable 12 s trench take and a complete short Trial from brief to exit, including a failed attempt and retry. |
| M2 · Trench alpha | Days 6–13 | WW1 lead | Rifle and revolver work through the existing WW1 inventory. A separate playable Cut line rehearsal supports both approaches and crossings. |
| M3 · Polish | Days 14–18 | QA lead | Signed picture, motion, mix, device cost and return-to-menu checks on the same candidate. Last two days reserved for fixes and retest. |

**Control the queue.** At most two active integrations, one for WW1 gear and one for the Trial. Give shared files to one reviewer at a time. Each morning the producer checks the base revision, outstanding diffs and lock failures. Each evening attach the candidate SHA, route, settings, failure reproduction and reviewer decision to the review record. Keep media outside the repository. Promote only a combined build. Timothy judges visual fidelity. A failed exit keeps the last accepted build available and takes the next integration slot.

**Basis for the call.** The master plan sets nine pillars and trench-first scheduling. Its working queue lives beside it in `queue.json` and `STATUS.md`. At 22:56:14 ET those listed 64 items, 48 done, 10 running including six studio drafts, two gating, four pending and zero failed. “Done” can mean a gated open PR. This checkout at `b043d80` includes partner resolution #137, a bounded hall and a working pistol. It lacks the shared arsenal, trench adapter and playable starter. Recheck main before dispatch.

Five studio drafts were available in sibling worktrees at review. Use `CREATIVE_BIBLE.md` for exposure and joint reviews, `GAME_FEEL_SPEC.md` for clocks, `RESEARCH.md` for the limits of the footage, `LEVEL_DESIGN.md` for coordinates and `NARRATIVE_SCRIPTS.md` for cue eligibility. Their proposed routes and tuning still need player evidence.

## Vertical slice

**Start together.** Engineering reviews the shared core while level design stages the fire step with current WW1 gear. Gameplay validates the existing short-run work in #218. A take using the stock rifle can establish the baseline while the port waits. Mark the port blocked until the new rig is visible and its fallback tested.

| Time in the take | Trench first person | Trial during the sweep |
| --- | --- | --- |
| 0–3 s | Hear timber underfoot and look down the boards. Verify the parapet hides a level torso. | Move 3.60 m at a settled 1.85 m/s, stop with the warm lamp still visible. Count four alternating plants. |
| 3–6 s | Rise onto the step. A near shoulder separates from wire before the farther shape. | Turn 90° in 450 ms. During the partner's 2.1 s door check, reload from partial in 1.25 s. The beam stays off the player's line. |
| 6–8 s | Brace to 40° vertical FOV and fire once. Keep the stake in frame while the right hand leaves the grip. | A planted foot precedes a rush. Fire over a low inward grip, no zoom. Show near-wall flash and flinch on the first draw. |
| 8–12 s | Hear the lock, recover the gap within 2 CSS px at rest and drop into cover. | Break sight behind the jamb, hear the room decay, then reacquire. No lock on the partner, corpse or solid door. |

Interrupt freely. Repeat at normal and quarter playback speed. In the Trial a 4.2 m rush to 0.95 m at 3.7 m/s gives only 0.88 s. A compulsory reload after that cue makes a hit unavoidable. Move the warning earlier if all five testers take that hit.

**Short-run exit.** The current generator in #86 is scenery. In a corridor-only build allow A01–A02 only with a real lamp and clear view. Review `bodycam-trial-level-flow` (#218) for the playable build. Start near (0.2, 3.45) in x,z metres, sweep, hold the starter for 3.4 uninterrupted seconds, defend through the surge and reach z = −6.45. Replace the inspection brief with A03–A04. The walk limit in `asylum.ts` is −7.2, short of the leaves at −8. Never direct the player to walk through those leaves here.

Require three consecutive completions each on mouse and touch, one interrupted start, one down during defence, one retry and one menu return per input type. No repeated brief on rescue, live attack during blackout, duplicate sign-off or stranded player. A solo player can finish. If level flow stalls, show the inspection as a preview and keep M1 open.

**Combat exit.** At 30, 60 and 120 Hz with a 75 ms hitch, a pistol press at 149 ms after a shot is refused and one at 150 ms succeeds. One accepted shot spends one round, gives one dry report and one flash. A door at 1 m protects a target at 3 m. A tie within 1 mm goes to the solid. Open the door and three fresh torso hits give two staggers then one immediate collapse. Check with sound and gore disabled. Lock disappears on death by the next draw and on cover within 50 ms plus one frame.

## Trench alpha

**Two deliverables with separate entry points.** Evaluate live first-person handling from the normal WW1 menu and `?mode=hold`. Evaluate The cut line only in an explicitly enabled, isolated rehearsal. The existing Hold the Line wireless still requires four parts, a 0.6 s telephone interaction and play through the following round. Keep its H cues separate from T cues. A preview cannot certify the live port.

1. **Days 6–8, weapons.** After #198 is present, run `bodycam-trench-shared-arsenal-port` under its own approved scope. Demonstrate lazy load, missing override and failed load with existing controls and a usable original gun throughout. Then take `bodycam-trench-period-rifle-revolver`. Inspect wood, steel, bayonet, wool cuff, both grip anchors and the sight after a bench modification, swap, drop, pickup and save reload. Preserve third person. No Trial light, electronic box or second kick in WW1.
2. **Days 9–11, crossing.** From HQ (−12,48) take the 82 m west or 112 m east approach to the relay (−17,5). Hold within 1.2 m and 45° for 1.5 s. Cross the three 3.60 m gaps at z −7, −13 and −22. From the fork, the 21.5 m cable route takes about 6.5 s at walking speed. The 36.4 m crater detour buys three stops for about 4.5 s extra. Check both approaches × both crossings in both directions with a 0.30 m radius. Wire can slow and sound, never stop a bullet.
3. **Days 12–13, proof.** Visit the farm first and get one dead-key cue, then return and patch. Release at 1.99 s on the farm key, earn nothing. Complete 2 s, hear two 70 ms clicks starting 320 ms apart and see the flag rise on the second. Preserve the final quiet second. Complete with no living ally and no kill quota. Cap active pursuers at two. In five blind runs require four players to find the relay turn within 10 s of the decision and a median completion of 150–240 s. Count abandoned runs separately and investigate any blocker.

**Rifle clock.** Keep `src/game/viewmodel.ts` in charge. One case at 472 ms, lock at 659, regrip by 940. Reject a second shot at 1049 and accept at 1050 ms. Ten-round rifle, one or two reserve-limited clips. Use the live 550 + 800 per clip + 500 ms timeline (1850 / 2650), even though `src/game/rules/guns.ts` lists 2900 nominal. For the six-round top-break use the WW1 pistol ID, 58° sight and 2400 ms reload. Cases stay until opening. Preserve ammo plus reserve across a canceled transfer.

**Exposure and sound.** At T2 near x = −14 test eye Y −0.04 on boards, +0.64 on step and +0.10 crouched against the +0.42 lip. Expect hidden, visible, hidden for a level torso. Trace muzzle clearance independently. Compare a 12 m shoulder and a 35 m flank after turning about 35°. Separately measure head against fog using adjacent 5 × 5 median luma patches. Require ≥18 levels at 15 m during reveal and <10 at 40 m in dense fog. Keep wind muffled under timber. At 103 m the report follows the flash by about 300 ms, local fire is immediate. A straight sight line and a quiet bolt take priority over stronger lens effects.

## Polish

Freeze features on entry. Review the short Trial and live trench on the same revision. Include reception only if it cleared the expansion checks below. Label missing compositions “unavailable” and withhold any full-asylum fidelity claim.

**Where to look first.** In the 28 December archive (`audit/pairs-corridor.jpg`, base `0c64f1c`), the walking pistol and wrists occupy a much narrower wedge than in 004. The radio view has a warm sconce but lacks the separate left light in 033. Recheck with the merged partner before raising exposure. In `reference/realism/29-first-person/aimed-day.jpg` there is daylight between the bolt stem and knob. Inspect that joint through the whole cycle before approving new metal finishes. These historical stills identify inspection points only.

| Pillars | Review evidence | Fail the candidate if |
| --- | --- | --- |
| 1, 5 · chest and hands | Match `c_004` → `c_005`. The pistol drops about 54 of 280 rows while the desk lamp stays put. Then look up as in `c_006` → `c_007`. Inspect one pair of connected wrists and a clear rail. | Slide descent relative to the lamp falls outside 15–24% of image height on the matched move. A held point changes the 95° lens. Residual yaw exceeds 0.5° after 300 ms at rest with idle off. |
| 2–4 · lens, light and place | Compare the warm pool and cool face in 004, bars and latch in 019, two separated lights in 033 and broken floor sheen toward the desk in 052. Check jamb shadows at 0.5, 2 and 6 m. | Beam leaks through wood, the floor reads as a mirror, the bars merge, or a second grade crushes the path. |
| 6, 8 · threat and partner | A 0.72 m/s shamble changes to a 3.7 m/s burst. A rear threat halfway through the partner check cancels the stale line. Inspect the fall on a wall and tread after the player changes floor. | The same attacker spawns upstairs twice, strikes through a slab, or drifts ≥1 cm in the last 0.5 s. Settled hip error must be ≤3 cm after radius. |
| 7 · information | Use `f_004`, `f_015` and `f_052` for the full lower edge. One 1 CSS px green frame on a visible living threat and plain white lower-left `>> ` captions. Keep rescue text legible during blackout. | Any permanent new indicator, doubled prefix, clipped bearing, lock on black, or warning about a missing room. Keep WW1's HUD options intact. |
| 9 · microphone | Three overlapping reports peak ≤−1 dBFS. Test headphones, mono and voice off. Three listeners each identify ≥8/10 distances at 3, 18 and 70 m, and ≥9/10 warning first words in a separate test. | Double dry attack, late seat by more than 33 ms, stale speech after quitting or a muted voice removes text. |

**Picture protocol.** Keep the original 53 s clip for timing review. The one-second samples establish pose order. Exclude phone overlays and use original work throughout. At default brightness center-crop a matched still to 603:280 and resize to 603 × 280. Use the first 252 rows, display RGB8 and Y′ = 0.2126R + 0.7152G + 0.0722B. Apply the bible's median / P95 / share below 24 windows. Face 004 needs 13–22 / 100–150 / 58–75%, gate 019 needs 6–12 / 55–95 / 83–94%, lobby 052 needs 22–35 / 115–170 / 36–55%. Keep <2% above 240 in each. A spawn view is a baseline only. Judge outdoor WW1 by sight and contrast tests, since the clip shows interiors.

**Device and regression gate.** Open matched before/after captures at 1280 × 720, 844 × 390 and 390 × 844 with both thumb layouts. Use locked Chrome with ANGLE SwiftShader for composition. Measure on the same physical device per tier over three warm 30 s runs. Record draws, triangles and median of the three p95 frame times. Investigate >5% regression before accepting. Keep low-tier arsenal textures ≤512 px, pool effects and add zero shadow lights. Retest reduced motion at 16% main movement and 6% shake with identical event counts. Skip pistol, weapon, partner and foley individually, then skip asylum and postfx together. Resize, exit during a reload and re-enter twice. Check WW1, Blighthold, Holdfast, Chronicle, Endure and Swarm for clean start, controls, audio, saved options and exit.

## Prioritized backlog

Rank within each priority from top to bottom. Pull the first unblocked item. Estimates are reviewer and implementation effort in person-days, conditional on reuse of existing branches. The optional work carries no commitment in the 18-day window.

| Rank | Owner · effort | Work and dependency | Acceptance / handoff |
| --- | --- | --- | --- |
| P0.1 | Rendering · 2 | Reconcile #198 with #217. Confirm the shared export on main before the queued trench port. | One visible rig receives one light response. Loading failure keeps sights and ammo intact. Hand the interface to WW1. |
| P0.2 | WW1 · 4 | Port, then rifle/revolver. Commission `trench-bolt-clock`, `trench-sight-transition` and `trench-bolt-clearance` from the existing briefs while waiting. | Pass M2 clock, at most 5 mm palm slip during full bolt contact and both phone sight checks. |
| P0.3 | Level · 5 | Start `ld-trench-network` and `ld-trench-section`, then crossing, signal and preview from the level brief. Pair `trench-lip-rays` with the section and `trench-relay-lines` with signal. | Walk T1–T4. One floor owner and one answer pair. With preview off, no trench geometry or objectives appear in the Trial. |
| P0.4 | Gameplay · 3 | Validate #218, reconcile actor branches, commission `trial-impact-order` before expanding the map. | M1 loop and closed-door check pass together. A miss cannot replay the previous hit. |
| P0.5 | Audio and animation · 2 | Use `trial-reload-contacts` for timing and `trial-reload-sync` as its independent audit. Review #189 and the existing gun audio job together. Its mute gate must restore the old voices on exit. | Primary dry seat 687.5 ms, tactical 875 ms, refill at 1250 ms. Only empty racks. Repeat on the alternate rig using its own track. |
| P1.1 | Level and AI · 5 | After #138 and #181 agree, prove reception, gallery #187, wards #192 and court #193 in that order. Use the portal audit before circuits, then encounters. | Pass the expansion checks below. Admit #210 only if still one encounter owner. |
| P1.2 | Sound and writing · 2 | Add local sentry warnings, wind cover and distance listening. Route partner and spotter candidates through `trial-speech-priority`. | Rear threat wins in all six orderings of rear, dry and routine. No directional call after a turn invalidates it. |
| P1.3 | Performance · 1 | Review the running `bodycam-phone-static-beam-shadows` only after profiling the combined lighting stack. | Save ≥50 of 60 stationary shadow passes. Refresh on the first frame of motion, shot, caster change or hall swap. Reject a trailing silhouette. |
| P2 | Weapons and art · re-estimate after alpha | Period shotgun/MG, period additions and sound, Trial switching #174 with #182/#211/#216, basement #196 and dressing. | Each weapon must be obtainable, swap safely and have a phone fallback. No new progression dependency. |

**Expansion checks.** Night circuit is the next content release after the short loop. Freeze reachable destinations at run start. After the surge hand off once, move the bed east and prove 1.48 m clear at the doors. From A2 at (0,−23.8) see the high head above the rail and hide the feet. Return past A3 with lamp and moving figure at least a quarter frame apart. The 22-riser gallery reaches +3.8 m. The service stair must rejoin before the powered grille at z −40.32.

Operate ward and gallery in either order, within 1.2 m and 40° on the correct floor for 1.25 s. Cancel at 1.24 s. Keep flags on rescue, clear on retry. Wait 1.2 s and confirm grille clearance before inviting movement. Omit disconnected switches, seal their openings and suppress their lines. No court means passage ending. No reception means short ending. With both wings and court, finish between the lamps facing north for 1 s. Require four of five new players to read the remaining flag within 10 s with voice off, median run 4–6 minutes, at most three active attackers and one burst at a time.

## Duplicated or stalled work

These are review actions against the queue snapshot. Recheck the branch diff and latest gate before reassigning any item.

| Finding | Producer action |
| --- | --- |
| #198 and #217 both add `modules/realGunLight.ts`. The first binds the primary pistol asynchronously. The second chooses the visible rig, including alternatives. | Keep one registration. Preserve the shared anchors, late-load disposal and visible-rig selection. Review #186 shape, #197 handling and #143 discharge against that same gun. Do not dispatch another reflection pass. |
| #39 remains listed open despite #137 on this base. #15 → #138 and #14 → #139 are original/resolution pairs. The #138 naming cleanup is running in its own worktree. | Treat #137 as the partner baseline. Compare missing deltas only. Finish the naming gate against #138 before choosing the corridor base. Never count each pair as two deliveries. |
| #138 and #181 both include gallery, layout and surface files. Both touch `modules/zombies.ts`, as do #139, #209 and #174. #160 and #209 also overlap partner work. | Serialize reviews on the resulting base. Resolve #139 actor split, #209 reactions and sound, then #138 hall and #181 connections. Recheck #160 partner shading against #137. Defer #174 pellet changes to the agreed hit path. Compare #210 investigation with the existing director before enabling it. |
| #209 emits a damage result at order 10 for later foley. Impacts and wounds already run at 5. Current zombie selection checks capsules without comparing solid depth. | Establish a pre-reaction solid/actor result for all four consumers. A later sound event alone cannot protect the earlier decals. Keep cover fire separate. Require the M1 door fixture before branch acceptance. |
| The level-flow worker timed out at 22:54:56 ET. Its draft then passed the gate at 22:57:19 as #218 with 204/204 tests. The review summary contains no full playthrough evidence. Gun audio repair 2 entered the gate at 22:56:14. Its previous gate recorded 204/204 tests and a 90-minute lock timeout before type checking. Fade and sparks also report lock waits. | Supervisor checks process, worktree changes and latest output before retry. Require a recorded retry on #218. Preserve the audio work. Retry infrastructure failures on unchanged input, investigate actual diagnostics separately. After two repair turns escalate with the failing command. Park fade and sparks behind gameplay. |
| Four pending trench tasks depend directly or indirectly on a core marked done but absent here. The port requires paths outside the Trial. | Confirm the prerequisite on the integration base and validate the specific task's allowed paths. If blocked, report the path and continue local fixtures. Never create a substitute shared library under the Trial or mark a model preview as a shipped port. |

## Risks

| Risk and trigger | Owner | Response and proof |
| --- | --- | --- |
| High · shared load finishes after a swap or exit | WW1 engineer | Keep stock rendering until a complete replacement is ready. Reject late callbacks by session and equipped ID. Swap twice while loading and dispose once with zero orphan roots. |
| High · second clock moves the sights or credits ammo | Animation lead | Read host shot sequence and reload time. Borrow distance phase and reset from `src/engine/camfeel.ts`, grip, cradle and reach targets from `src/engine/hands.ts`. Do not layer a second gait or spring. Compare 30/120 Hz traces including refused shots. |
| High · visual floor differs from combat floor | Level lead | Bind portal, contact, muzzle and sight queries to the same floor ID. Use per-joint support as in `src/engine/ragdoll.ts`. The trial currently uses player height for ground. Hold stair combat until a moving observer leaves settled bodies still. |
| High · missing wing strands the run | Gameplay lead | Validate a return path before offering a switch. Rescue on a clear landing with 1.5 m free and no threat within 5 m by path. Fall back to the previous cleared landing. Test reverse service entry and retry with each wing absent. |
| Medium · doubled room or warning | Audio lead | Keep nearby steps with `modules/foley.ts`, building response and fallback with `modules/audio.ts`. When realGunSound owns a report, mute only that report and its matching action cues in older paths. Follow `src/engine/sfx.ts` generated fallback when a take is missing. One radio event per line. Check a rear interruption and a missing recording in mono. |
| Medium · thermal cost or leaked pass on return | Rendering lead | Follow lazy entry and explicit teardown in `src/blight/mode.ts`, tier selection and target disposal in `src/blight/post.ts`. One successful render owner. Restore prior light and ragdoll settings on exit. Repeat device route after two quits. |

## What to cut

1. **At the first two-day slip** freeze fade, sparks, extra latch wear, extra coat props and decorative debris. Keep the cable, warning lens, switch emblems, working shadows and foot sounds. They tell players where to go.
2. **If rifle recovery or phone cost still fails at day 8** defer the shotgun/MG visual overrides, cavalry carbine, officer pistol and extra asylum loadouts. Keep existing inventory functional. Restore one at a time after the sight, swap and cost gates pass.
3. **If a portal or rescue fails at feature freeze** remove the optional basement first. With no court, end at the passage. With a broken reception connection ship only the short run. Suppress all cues for removed spaces. Do not shrink the trench rehearsal to a single route and call the alpha complete.
4. **If the mix fails** drop alternate readings and the overhead set piece before directional warnings, mechanism contacts or silent completion feedback. Keep original performances and art. Never fill gaps with material from the recording.

Protect input, accessibility, accurate hits, the single visible weapon, readable cover, rescue, exit and existing mode behavior at every cut. A failure here blocks promotion. The producer records the failing check and the owning lead reruns it on the next combined build.

## NEXT_STEPS

Queue top to bottom, trench first. These are new, independent tasks under `src/modes/bodycam-trial/`. Use synthetic snapshots in tests and accept captured values for review. Keep the checks independent of unfinished siblings. Reuse the studio tickets above for the underlying simulation. Only runtime modules belong under `modules/`. They register synchronously via `registerBodycamModule`, tolerate skipped siblings and clean up after partial initialization. Leave host, registry, shared files and packages untouched.

With Node 22, run `npx tsc --noEmit`, `npm run build` and `npm test` serially through `/workspace/eb-overnight-loop/with-lock.sh`. Tests use no Three or DOM. A fixture passing earns a review tool. Require a live take for milestone credit.

| Slug | Title | Files | Acceptance test |
| --- | --- | --- | --- |
| `trench-swap-race` | Reject obsolete weapon loads | `studio/swapRace.ts`, `studio/swapRace.test.ts` | Feed request A, swap to B, resolve B then A. Keep only B visible. After quit, a late success releases its root exactly once. Failure leaves the stock rig visible. |
| `trench-stock-ledger` | Audit ammunition through a pickup | `studio/stockLedger.ts`, `studio/stockLedger.test.ts` | Start rifle at 2 loaded and 8 spare. After one clip drop at 7/3, pick up with the same modification IDs and complete at 10/0. Reject a duplicated transfer or missing modification. |
| `trench-return-to-stake` | Measure post-shot sight recovery | `studio/stakeRecovery.ts`, `studio/stakeRecovery.test.ts` | Compare sight minus stake in CSS pixels before fire and at 940 ms on a fixed-input take. Accept 2 px, reject 3. Repeat at device scale 2 and reject a hidden stake as unscorable. |
| `trench-traverse-matrix` | Check all eight route walks | `studio/traverseMatrix.ts`, `studio/traverseMatrix.test.ts` | Accept west/east × direct/craters × outward/return traces with ordered belt crossings. Reject a skipped belt, wrong reverse order or duplicate run masking a missing route. |
| `trench-receiver-prop` | Build the farm reply flag | `levels/trench/receiverProp.ts`, `levels/trench/receiverPose.ts`, `levels/trench/receiverPose.test.ts` | Provide a local mesh factory for the opt-in preview. Drive a 60 mm flag lift from the second click event only. Test idle, first click, second click and reset as pure poses. Inspect from standing and crouch. No event source means a still flag. |
| `trench-flag-reply` | Match the mechanical flag to the answer | `studio/flagReply.ts`, `studio/flagReply.test.ts` | Feed timestamped key, click and flag events. Require silence after a canceled hold. On completion accept 320 ms between starts and flag within one 60 Hz frame of click two. Reject a flag on click one. |
| `trial-shot-audit` | Catch disagreement between hit consumers | `studio/shotAudit.ts`, `studio/shotAudit.test.ts` | Group observed damage, wound, decal and sound by shooter and sequence. Reject a wound after a solid result, stale flesh audio on a miss and a partner hit charged to the player. |
| `trial-short-run-replay` | Check the short ending across retries | `studio/shortRun.ts`, `studio/shortRun.test.ts` | Score phase and caption logs. A failed starter at 3.39 s yields no surge. Rescue keeps completed power. Fresh retry permits one new brief. Reject duplicate exits and any gallery cue in the short route. |
| `studio-device-cost` | Compare paired phone runs | `studio/deviceCost.ts`, `studio/deviceCost.test.ts` | Require three warmed 30 s samples per side on matching device, tier and route. Compare median p95. Accept 20→21 ms, flag 20→21.1 ms. Reject mixed devices and software FPS evidence. |
