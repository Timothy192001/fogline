# Fogline • Look, sound and feel

**Creative lock · Pillar 0 · Bodycam Trial and WW1 trenches**

## Vision

**You hear someone put their weight on the other end of the boards. You have to turn your whole chest to see who.**

The player should know what is underfoot, where the last sound came from and which patch of darkness they have just left unguarded. Every reveal costs a look away from something else. The camera rides the person carrying the weapon. The microphone is close enough to pick up their coat. A room, a trench and an open field each answer a shot differently.

In the asylum, turn from a partly open door to a scrape above the rail. The partner's beam stays on the door. In the trench, turn from a warm dugout to a scrape above the parapet. A flare burns down before the second figure clears the wire. **Keep the same physical order in both places** — contact, reaction, aftersound, the next decision. If a flourish obscures the player's decision, cut it.

## Pillars

The numbers follow `MASTER_PLAN.md`. Trial requirements are locked. The trench column directs future first-person work. Existing WW1 controls, sights, progression, HUD options and third-person play stay intact.

| # | Bodycam Trial • asylum | WW1 • trench | Failure to catch in review |
|---|---|---|---|
| 1 | Chest sweeps a figure eight, rolls into a turn and takes the pistol kick. | Carry the rifle with the same weight. Brace against the stock to aim. | A stopped player still walks in place. |
| 2 | Wide barrel warp, dark corners, fine moving grain and fringing out at the lamps. | Hold the horizon in the middle and let revetments curve near the edge. | Two grades crush the same shadow or the aiming point swims. |
| 3 | Cool cone finds dust, bars and faces. Small tungsten pools mark bearings. | Cold sky through smoke, lantern below the lip, flare above it. | Every plane gets lighter when a local light moves. |
| 4 | Follow worn parquet to tile, then read a landing by its broken rail. | Follow duckboards to a junction, then read the fire step by the sandbag lip. | Removing the waypoint makes two exits indistinguishable. |
| 5 | One low inward pistol, both wrists visible, support hand leaves to reload. | Fore-end rests in the palm. Wood, steel and a working bolt set the rhythm. | Floating grip, second gun or generic reload at the wrong time. |
| 6 | A hunched body checks its stride, surges, flinches and folds against the room. | A silhouette clears wire, takes weight on uneven ground and falls across it. | The feet skate or a corpse falls through the step. |
| 7 | One thin green recognition box and white radio captions. | Preserve tactical information. Frame new threats through light and movement. | A marker gives away a threat behind cover. |
| 8 | A partner covers a different opening and calls a change in danger. | A nearby soldier's turn, voice or muzzle discloses a second lane. | The companion copies the player's aim or speaks from the wrong side. |
| 9 | Boots, breath and metal up close, long hard returns beyond the doors. | The same close detail against mud, timber, wind and distant guns. | The listener cannot tell a passage from open ground. |

## Tone

Restrained, exhausted, competent. Horror comes from having a job to finish while sight and sound disagree. Leave enough quiet to hear the mistake. Give an actor a task before giving them a line. Keep the dead heavy and inconvenient. A kill ends a sound and leaves a body where someone has to step.

**Direct a 12-second passage** at walking speed. Use the beats to stage a playtest. Let player input interrupt any beat.

| Time | Asylum | Trench |
|---|---|---|
| 0–3 s | One steady sconce. A heel ticks on tile beyond the door. | One lantern under cover. A loose board knocks beyond the traverse. |
| 3–6 s | The partner checks left. The player can hold the gate or look up. | The sentry looks up. The player can watch the junction or climb the step. |
| 6–8 s | A shoulder crosses the rail gap. A drag becomes two fast contacts. | A flare separates a shoulder from a stake. Another shape stays in fog. |
| 8–12 s | One shot lights the rail below. The hall rings. Let the falling weight interrupt it. | One shot catches wet sacks. A bolt closes close to the ear. Wind fills the gap. |

One short observation per breath. Put the bearing or object first. An asylum partner might say “Left door moved.” A soldier might call “Wire, by the stump.” No victory bark, score sting or running commentary. If a player turns before a directional warning is delivered, recompute it or drop it.

## References

Use the supplied 53-second recording and the numbered JPEGs in `/workspace/fogline-overnight-loop/reference/` as observation material. The delivered `frames/` examples are 402 × 874 and `crop/` examples 603 × 280. The latter are half-size samples of the 1206 × 560 band beginning at source y = 1030. Compare the full frame for vertical context. The band cuts off some captions and wrists. Exclude phone controls, notifications, black bars and clipped text from art direction. Use original geometry, performances, wording, markings, textures and sounds.

| Look at | Read this relationship | Translate to the trench |
|---|---|---|
| `frames/f_004.jpg`, `crop/c_004.jpg` → `c_005` | A dark two-hand wedge against pale faces drops below the lit wall. The desk lamp stays put. | Track a post past the rifle to judge how quickly the lane reappears. |
| `c_006` → `c_007` | A high figure breaks the rail rhythm. The light travels down to the underside as the weapon clears. | Keep the lip readable under a rising silhouette. |
| `c_010`, `c_012`, `c_014` | Tilted uprights, meshes catching light, a thin rectangle disappearing into deep shadow. | Use stakes and wire for parallax. Preserve the holes between strands. |
| `c_019`, `c_035`, `frames/f_049.jpg` | A small bright opening beyond almost black bars. Enough floor to choose the next step. | View the exit from inside the dugout. |
| `c_021`, `c_039`, `c_045` | A fixed object can resemble a person until a moving beam separates its folds. | A hanging coat resolves against a wall when the flare moves. |
| `c_052` | A broader hall briefly opens up. Floor reflections point deeper than the desk lamp. | Open the view down the support line between two dark traverses. |

These are one-second samples. They establish composition and changes of pose. For timing review scrub the source between samples at native cadence. Values below come from named Fogline code or are studio targets unless explicitly marked measured. The clip supplies no WW1 footage.

## Color and grade

Keep neutral blacks, dirty brown middle values and a little yellow-green in worn plaster or khaki. Warmth belongs to a source. Cool white belongs to the roving light or the sky. A face gets its shape from a cheek catching light beside a dark eye socket. Never lift the whole room to show the face.

| Display swatch • sRGB | Asylum use | Trench use |
|---|---|---|
| `#070707` | Unlit door recess | Gap under a plank |
| `#30271F` | Scuffed oak | Wet earth in shelter |
| `#65634C` | Old paint under spill | Dry sack or wool |
| `#858E90` | Cold iron edge | Smoke against the sky |
| `#E1E6E9` | White beam on clean enamel | Flare on wet steel |
| `#FFE2AE` | Edge of a shade | Lantern glass |

These are final picture anchors. Keep material albedo and linear light inputs separate. Use the trial's `postfx.ts` starting values of 0.56 saturation and 1.04 exposure. With `modules/shadowBalance.ts` active the linear pedestal is 0.002 per channel and middle gains are (0.96, 1.045, 0.86). Judge the composite after recording. WW1's `src/engine/post.ts` already grades toward cold green-grey and blooms warm highlights. Tune a single final image per mode. Do not multiply these two recipes.

### Exposure checks

Measured on the supplied crops. For each 8-bit RGB pixel compute Y′ = 0.2126R + 0.7152G + 0.0722B directly on display values. Use all 603 columns and the first 252 rows to avoid the caption strip. For game stills center-crop to 603:280, resize to that grid, then apply the same cut. Keep brightness at default and exclude transitions, shots and damage effects. Round once at the end.

| Composition | Measured median / 95th percentile / fraction below 24 | Acceptance window for a comparable still |
|---|---|---|
| Two lamps, face in beam • 004 | 17.3 / 123.9 / 67.0% | Median 13–22, P95 100–150, dark 58–75% |
| Gate beyond shadow • 019 | 8.0 / 74.2 / 89.9% | Median 6–12, P95 55–95, dark 83–94% |
| Open lobby • 052 | 28.0 / 139.9 / 45.1% | Median 22–35, P95 115–170, dark 36–55% |

In these three compositions keep the fraction above 240 Y′ under 2% of pixels. A readable gate latch and two distinct vertical bars must survive the dark test. Never target a constant histogram during play. For the trench at night use the gate test **inside** shelter. Outdoors keep the sky separate from the ground. At 15 m aim for at least 18 Y′ levels between a head and adjacent fog during reveal, falling below 10 at 40 m in dense fog. Compare median 5 × 5 patches on either side of the contour. A lantern must leave the next bay in shadow.

## Lens and motion

Use metres, seconds, radians and vertical FOV in degrees. Measure screen positions from the upper left of the full gameplay image. The center of projection stays fixed. Distortion is strongest at the perimeter. Look at a row of uprights during a turn. They should bow at the edges and pass straight through the center. Stop on a post and check that it holds still.

| Control | Trial lock | WW1 direction |
|---|---|---|
| Mount | 1.46 m above feet, 95° landscape, `fitFov` up to 98° in portrait. Barrel coefficient capped at 0.38. | Keep eye clearance over sacks and existing 72° base in `src/engine/fps.ts`. For a future chest view, test 86° and barrel 0.22 at hip, fading distortion to zero at full aim. |
| Gait | At 1.85 m/s, one 1.80 m cycle takes 0.973 s. Side ±61 mm, vertical fundamental 43 mm at twice the frequency, roll amplitude 0.041 rad. Sprint 3.6 m/s. | Keep the existing 28 mm vertical amplitude as the rifle baseline. Reduce to 25% in aim. Tie sling sound to stride distance. |
| Turn | `cameraMotion.ts` uses critically damped yaw/pitch at 23/31 rad/s. Lag caps 0.20/0.115 rad. Turn bank alone caps at 0.18 rad. | Target ≤0.10 rad bank when carried, ≤0.02 when braced. Preserve lean input and true sight alignment. |
| Shot | Upward kick 0.078 rad at 18 ms, high-frequency shock gone by 105 ms, return complete by 320 ms. | Let weapon data drive kick. Read weight in shoulder translation, bolt travel and recovery before the next round. |
| Comfort | Reduced motion scales primary camera offsets to 16% and impact shake to 6%. Keep shot and footfall times. | Carry those limits into any new chest effects. Keep aim response, audio location and player velocity intact. |

**Sensor finish.** In `postfx.ts` the vignette starts at radius 0.21 and removes 96.5% of linear input at the corner before the final grade. Red and blue separate in opposite directions with a per-channel limit of 1.2% of picture height at the corner, power 3.2. Fine grain peaks at 0.024 in display space. Turn smear uses a 1/48 s shutter capped at 8.5% of height. Bloom starts at 0.32 linear, strength 0.085, sigma 2.8% of height. Look for a soft rim around the shade with an intact stem. At rest, the grain moves and the latch stays sharp. Keep text outside the optical pass.

**Motion check.** Simulate a straight 3.60 m walk after settling to speed, stop, then pan 90° over 0.45 s. Compare 30, 60 and 120 Hz. Expect four alternating contacts at the two low points per cycle, zero new contacts standing, residual yaw error under 0.5° after 0.30 s at rest. Compare with idle drift disabled. A long frame of 75 ms must still show the first kick. Use `src/engine/camfeel.ts` for its distance phase, capped lag and reset pattern. Stacking its third-person offsets onto the trial would double the gait.

## Lighting and materials

**Asylum.** Start at (0, 0, 0), facing −Z. The hall in `asylum.ts` spans 4.50 m between walls, ceiling 3.50 m, dado 1.12 m. Use the ajar left door at z = −3.9 m, the right sconce at −3.25 m and double doors at −8 m as stable bearings. The current walking limit is −7.2 m. Stage the future stair, balcony and high threat beyond a believable connection. Keep a clear view through a gap in the railing from below and a foreshortened view of the entry lamp from above.

- Start from `lighting.ts` at 148 cd, 0.41 rad half-angle, 19 m reach. At 4 m the outer radius is about 1.74 m. The useful hot center is smaller. Feather into irregular spill. `coolBeam.ts` uses a linear 0.48 / 0.61 / 1 ratio at preserved luminance. The result on plaster should still read as white.
- Cross a door jamb at 0.5 m, 2 m and 6 m. The leading edge should stretch a shadow across the wall. Dust appears in the cone and vanishes behind solid wood. Reject an opaque triangle, blue wash, glowing wall back or white disc stuck to the screen.
- A shot lights the nearest glove, wall relief and floor on the first drawn frame. Hall flash duration is 65 ms. A shaded lamp still owns its own pool after recovery. Start low quality at 256 shadow texels, 8 haze layers and 768 motes. Preserve the moving shadow before spending on extra motes.

**Trench.** In `src/game/map.ts` the boards sit at y = −1.66 m, the fire step at −0.98 m and the parapet top at +0.42 m. From the boards, timber and a strip of sky enclose the wearer. From the step, separate the wire runs at z = −7, −13 and −22 m with drifting fog. A flare reveals the nearest strands first against shifting smoke. Keep one warm lantern low in cover. Use the instanced banks and near fade in `src/game/atmosphere.ts` as a model for moving air. No modern weapon light on a period rifle.

**Surface brief.** Start dry plaster, chalky mud and wool at roughness 0.78–0.95, worn wood at 0.48–0.72 and small wet patches at 0.16–0.32. Exposed steel alone gets metallic response among these materials. Restrict wet highlights to roughly 5–15% of a floor patch. Break them at grout, parquet seams, slat gaps and boot tracks. Put peeling paper at the damp line, polish at latch height, blood at the contact point and mud in board recesses. Sweep across twice. A highlight travels while a stain stays put. A gore-off pass must retain the hit through cloth motion, breath and weight.

## Weapons and bodies

**One silhouette.** Check the visible rig selected by `modules/singlePistol.ts`. In `weaponAnim.ts` the ready grip is at NDC (0.06, −0.44), about 53% across and 72% down before warp, rolled inward 0.17 rad. Extension lifts that grip to 65% down. Above 2.6 m/s the muzzle drops. The beam is the aiming cue. Leave the face visible during a follow-up without snapping to iron sights. Check the alternate pistol with `&skip=weapon` and the primary with `&skip=pistol`.

**Hands tell time.** Host pistol capacity 12, cooldown 150 ms, reload 1.25 s. On a tactical reload release at 200 ms, guide the fresh magazine up from below frame, seat at 875 ms, regrip at 1050 ms. On empty, the primary rig releases at 125 ms, seats at 688 ms and racks at 900 ms. The generic `foley.ts` seat at 70% trails that empty seat by about 188 ms. Review both rigs against the visible contact. The target is one click within 33 ms of each contact, including across a frame skip. One dropped magazine, no ghost round, no slide cycle with a chambered round during a tactical exchange.

**Period weapons.** Use `src/game/rules/guns.ts` and `src/game/viewmodel.ts` as authority. The service rifle takes ten rounds, cycles on a 1.05 s firing interval, has a 2.9 s base reload and 40° aimed FOV. The six-shot revolver uses its cylinder and 2.4 s base reload. Give the stock a heel against a shoulder and let the support fingers cradle the wood. Use `src/engine/hands.ts` grip, cradle, trigger and limp shapes, bind-pose axes and reach targets as posing references. Inspect from the side as well as through the camera. Thumb through steel or fingers fixed in space during cycling fail review.

**Threats.** In the trial start from `zombieBrain.ts` at 0.72 m/s shamble and 3.7 m/s burst inside 4.2 m. Sell the change with a planted sole, leading sternum and late elbow. Leave one torn cuff or crooked shoulder readable against the beam. No outline or glowing eyes. Flinch on the accepted hit frame. On lethal contact immediately transfer momentum to the fall. In WW1 allow the existing directional death clip to lead into simulation. Preserve a convincing clip fallback at lower quality.

Use the tracked joints, fixed lengths, braces and sleep behavior in `src/engine/ragdoll.ts`. `modules/zombies.ts` substeps at most 1/60 s and uses the elevation of the player’s feet as a flat ground plane. A future stair needs floor height per joint. Test a wall, a tread and the edge of a duckboard. Accept a settled hip within 3 cm of support after accounting for collision radius, no limb tunneling through a solid riser, and less than 1 cm drift in the last half-second of rest.

## Sound palette

The microphone rides between the hands and the chin. Keep cloth, breathing and mechanism close and dry. Pan the room around them. A foot beyond the door, the instant a latch moves and the direction of the next attack carry information. Protect them from the ambience.

| Layer | Asylum | WW1 |
|---|---|---|
| Body | Heel weight, sole scrape, webbing 40–90 ms later. One gear response per plant. | Hollow double knock on timber, suction on exit from mud, sling against wool. Keep the two knocks inside one step. |
| Action | Short pressure crack, metal return, loose brass with its own bounce. One dry catch and a separate magazine impact. | Deeper report, bolt lift, travel and hard close. A revolver retains its cases until the cylinder is emptied. |
| Space | Early wall reflections, then corridor decay around 1.9 s RT60 and a quieter remote wing around 3.4 s per `audioSynth.ts`. | Target 0.4–0.7 s diffuse decay in open mud, 1.0–1.4 s under dugout timbers. Use a separate distant report across the field. |
| Threat | A dragged shoe, then irregular aspirated vowels and a short effort at contact. End the voice on collapse. | A wire tick, cloth snag and wet plant. Keep far calls dull enough to locate the closer threat. |
| Bed | Pipe tick, faulty lamp hum and an occasional board settling beyond view. Let 3–6 s pass between isolated details. | Steady air at the lip, rain on canvas, distant artillery clusters with gaps. Wind loses high frequencies below cover. |
| Speech | Short squelch, a narrow 380–3300 Hz vest speaker with presence near 1.8 kHz, then clean cutoff. | Nearby unfiltered shout from a visible or plausible position. Reserve line noise for a field telephone. |

**Space check.** Follow `shotReflections.ts` with round trip delay 2d / 343 seconds. At the hall center both side returns arrive around 13.1 ms. Move 1 m right along a section with no door and expect the right return near 7.3 ms, the left near 19.0 ms. At an open jamb attenuate the corresponding return. A distant flash 103 m away leads the sound by about 300 ms. Keep the player's own report immediate.

**Mix targets.** At default settings, compare isolated peak levels in the same capture against the dry local shot. Start nearby threat and urgent speech 6–10 dB below it, boots 12–18 dB below, kit 20–26 dB below and room bed at least 30 dB below. Duck the bed 6 dB on discharge and recover within 350 ms. Keep the final digital sample peak at or below −1 dBFS in a three-shot overlap. Intentional capsule saturation belongs upstream. Check headphones, mono and muted voice. An urgent cue must survive in text. No continuous combat score over these beats.

**Ownership.** `modules/foley.ts` handles close action when present. `modules/audio.ts` adds the building, radio, kit and long return and supplies the procedural fallback with `&skip=foley`. Follow the seeded variation in `audioSynth.ts` and the generated buffer fallback in `src/engine/sfx.ts`. Audition three successive shots with and without recordings. Fail doubled transients, missing dry shots or identical repeated bounces. Respect the player's individual mix controls and stop all sources on exit.

## HUD and partner

- **Trial picture.** Allow one 1 CSS px green border, rgba(78, 170, 82, 0.52), with a small 8–11 px `LOCK` tag. Keep it on the nearest relevant visible living threat. Project head, chest and feet through the same lens using `barrelNdc`. Acquire in one frame. Drop on death or blackout and within one 50 ms visibility interval plus one frame of full cover. Never target the partner. No health, ammo, crosshair, kill feed or recording ornaments.
- **Radio.** Bottom left, plain white, one `>> ` prefix, 4.15% left inset and 1.6% bottom minimum adjusted for safe areas and controls. Use the current 14–26 CSS px range and 1.22 line height. Limit to two active transmissions, 1.4–7 s each. In a silent phone check, neither thumb may cover the bearing.
- **Partner.** Start 1.6 m ahead, offset enough to leave the player a firing lane. Let the partner check an ajar door for about 2.1 s while the player holds forward. Make the partner's beam cross the player's beam once, then separate onto another surface. If the player backs away, leave room to pass. In `partnerRadio.ts` routine lines have a 2.4 s shared gap, contact can cut in after 0.9 s and rear danger takes priority. Test a 180° turn and an interrupted call.
- **Trench.** Keep existing objectives and accessible HUD settings. Give each new environmental cue a physical origin. A nearby ally can lower a shoulder before firing down the lane. A distant lantern marks a shelter. Keep electronic tracking, vest radio and contemporary labels in the trial.

## Do

- Block a shot in grayscale at phone size. Find the opening, nearest hand and moving threat before adding surface detail.
- Give each practical a surface it lights and an obstruction that breaks its pool. Carry warm light in short patches between long stretches of dark.
- Make one foot plant explain the shoulder dip, coat movement and boot sound. Let the weapon settle after the body.
- Leave evidence of the last action in the world. A fallen magazine on tile and a spent case between boards should each explain their own sound.

## Do not

- Do not fill the blacks with uniform blue fog, color every shadow teal, bake a white spot into plaster or make the whole floor a mirror.
- Do not hide sliding feet, wrist gaps, late recoil or a weak fall behind blur, shake, blood or a cut to black.
- Do not copy a phone overlay, a reference line, a distinctive prop, a logo, a sound or a game asset. Keep captures out of the repository.
- Do not put the trial flashlight, recognition box or pistol cadence on every period weapon. Do not let a new system emit a second version of an existing event.

## Quality bar

Every PR names its pillar, affected mode, intended player observation and one regression it could cause. Record pass, fail or a specific reason a check is inapplicable. Provide evidence for the changed behavior. A technical pass alone cannot approve a look or a sound.

1. **Scope and ownership.** Trial work creates files under `src/modes/bodycam-trial/` only. Follow the lazy boundary exemplified by `src/blight/mode.ts`. Use `modules/<name>.ts` with synchronous `registerBodycamModule`, pure helpers and tests outside that glob. Leave the host, registry, shared entry points and packages untouched. Tolerate a missing sibling. Respect the first successful render owner. Follow `src/blight/post.ts` for tier choices and resource disposal. Exercise skip, resize and exit twice. No leaked listeners, sound tails, global tuning or extra draw after disposal.
2. **Technical gate.** Use Node 22 and run `npx tsc --noEmit`, `npm run build`, then `npm test` serially through `/workspace/eb-overnight-loop/with-lock.sh`. Keep tests free of Three and DOM imports. Protect WW1, Blighthold, Holdfast, Chronicle, Endure and Swarm. A shared behavior change needs its own authorized scope and regression evidence.
3. **Picture.** Capture matched before/after at default brightness, 1280 × 720 and 844 × 390. Check safe areas at 390 × 844. Record route, pose, quality, motion setting and reference IDs. For headless comparisons use locked Chrome with ANGLE and SwiftShader. Open the stills at native size and again at 603 × 280. Compare a matched composition against the exposure table, then inspect silhouettes, occlusion, hand contact and text by eye. Report mismatches.
4. **Motion and sound.** Review a continuous 12 s take at speed and quarter speed. Include a stop, fast turn, shot, reload and occlusion. Scrub the contact frames against the audio transients. Repeat with reduced motion and without voice. One physical cause gets one result. Test interrupted actions, frame skips and overlapping threats.
5. **Routes.** Trial `?mode=bodycam-trial` from spawn to the left opening, back to the gate, then up to the ceiling. Trench `?mode=hold` from the boards along the line, up the step toward the wire and back into shelter. Compare both for changes to the common style. Use a named substitute if the desired location is still in design.
6. **Cost.** Compare the same route and tier on the same hardware after warm-up. Record draw calls, triangles and p95 frame time over three 30 s runs. Investigate a median p95 increase above 5% before approval. Keep low-tier threat and direction cues intact. Use software rendering for appearance and counts only. Never infer device frame rate from it.

## NEXT_STEPS

Queue in order, trench first. All paths below are new files relative to `src/modes/bodycam-trial/`. The first four are standalone WW1 review tools and fixtures for the existing game. They take numeric samples or saved poses as input and need no live WW1 imports. Wiring changes in the WW1 runtime require a separately scoped task. Keep the helpers outside `modules/` so discovery cannot activate them in the wrong mode.

| Slug | Title | Files | Acceptance test |
|---|---|---|---|
| `trench-wire-contrast` | Measure a head against fog | `studio/wireContrast.ts`, `studio/wireContrast.test.ts` | Read two 5 × 5 RGB patches per range. A single white outlier cannot flip the median. Pass 18 levels at 15 m, reject 17. Pass 9 at 40 m in dense fog, reject 10. Verify on a paired flare and fog capture. |
| `trench-sight-transition` | Preview the carry-to-aim lens | `studio/sightTransition.ts`, `studio/sightTransition.test.ts` | Project a nine-point grid through a smooth hip-to-aim blend. At 0%, 50% and 100% the center stays within 1 px at 1280 × 720. Reach 40° and zero warp on the service rifle, 58° and zero warp on the revolver. Check both directions. |
| `trench-board-contact` | Check foot and sack clearance on the fire step | `studio/stepContacts.ts`, `studio/stepContacts.test.ts` | Compare sampled boot soles against the two support planes at −1.66 and −0.98 m. Accept a planted sole within 3 cm, flag 4 cm penetration, ignore a lifted foot. Include a stride spanning both planes. |
| `trench-report-distance` | Time the flash across the wire | `studio/reportTiming.ts`, `studio/reportTiming.test.ts` | Score flash and report timestamps for 0, 22 and 103 m at 343 m/s. Accept 0, 64 and 300 ms within one 60 Hz frame. Flag a 103 m report heard on the flash frame. |
| `trial-grade-stills` | Score the three reference compositions | `studio/gradeStills.ts`, `studio/gradeStills.test.ts` | Given 603 × 280 RGB data, report median, P95, dark and bright fractions. A white bottom 28 rows cannot change the result. Run against local 004, 019 and 052 within one luma level and one percentage point. Keep JPEGs outside tests and source control. |
| `trial-reload-sync` | Locate late catches and seats in both pistol rigs | `studio/reloadSync.ts`, `studio/reloadSync.test.ts` | Compare `weaponAnim.reloadEvents` with `foley.reloadCues` on the same normalized clock. Detect the current 187.5 ms empty seat gap, pass the tactical seat and a corrected empty fixture within 33 ms. Cross two events in one update without duplicates. |
| `trial-jamb-shadow` | Catch light leaking past the ward door | `studio/jambSweep.ts`, `studio/jambSweep.test.ts` | Define three repeatable poses facing the left jamb at 0.5, 2 and 6 m. Score paired beam-on and beam-away samples. Require lit trim to rise by ≥25 Y′ and the occluded patch by ≤5. Inspect all three poses on low and medium. |
| `trial-rail-fall` | Validate a crumple across two stair treads | `studio/treadSupport.ts`, `studio/treadSupport.test.ts` | Resolve hip and shoulder support independently across two 0.17 m rises. Moving the observer to a different tread cannot change either height. Flag more than 3 cm penetration or 1 cm of late drift in a half-second fixture. |
| `trial-door-latch-wear` | Put a hand-polished patch on the ajar left door | `modules/latchWear.ts`, `latchWear.ts`, `latchWear.test.ts` | Attach one irregular 9 × 14 cm patch near the latch in door-local space. Test alignment at 0 and 1.15 rad. A light sweep moves the glint across fixed scratches. No shimmer at 6 m, no patch without the hall, no residue after disposal. |
| `trial-ward-coat` | Hang an ambiguous coat beyond the double doors | `modules/wardCoat.ts`, `wardCoat.ts`, `wardCoat.test.ts` | Place the hem off the floor against a side wall beyond z = −8 m. Test bounds outside the central 1.72 m opening. Read a shoulder at 6 m and an empty sleeve under direct light. The coat casts a shadow, never earns a box and disappears with the hall. |
