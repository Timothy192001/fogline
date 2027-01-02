# Fogline | Bodycam Trial and the WW1 fire step

Research lead · Pillar 0 · 29 December 2026 · code snapshot `b043d80`

**Build the trench around the cost of looking up.** Down on the boards, a player should hear which side is busy and see the bolt close. Rising just far enough to see the field should also open the sound. A shot briefly costs the sight picture. The next readable event is the case leaving the rifle. If a tester needs a HUD ping to decide where to look, fix that sequence first.

**Build the asylum around the cost of looking away.** The lamp marks the way back. The partner's beam buys a moment to reload. Looking up at a balcony takes light off the floor and makes the next footstep matter. Preserve the uncertainty between these events. A permanent wash of fog, a second recoil spring or a louder score would conceal the useful cues.

The master plan governs the trial. Use the studio's CREATIVE_BIBLE.md for exposure, GAME_FEEL_SPEC.md for motion and LEVEL_DESIGN.md for layout as those companion drafts land. The asylum recording supplies visual evidence only for that setting. The WW1 proposals below are experiments for the Architect, isolated from the live WW1 mode. Numbers marked **measured** come from the supplied JPEGs, **baseline** means the checked-in code, and **target** means an initial design hypothesis. No competitor's internal camera, physics or mix settings are assumed.

## Reference footage

Source directory `/workspace/fogline-overnight-loop/reference/`. The plan specifies a 1206 × 560 band starting at y=1030. The supplied `crop/` JPEGs here decode at **603 × 280**. Measure in their own pixels. Compare `frames/f_015.jpg` and `f_052.jpg` for context. Both show more image below the crop, including text or the bottom of a box. Exclude phone chrome, notifications, letterboxing and playback controls. Keep captions inside the playable safe area.

**Measured** on the first 252 rows of each crop to reduce caption contamination. Decode RGB8, evaluate `Y′ = 0.2126 R + 0.7152 G + 0.0722 B` before rounding, and count pixels strictly below 24 and above 200. These are display values affected by capture and compression. They cannot specify lamp power. Columns give percentiles and area percentages.

| Crop | P50 / P95 / P99 | Dark % | Bright % | What has to survive |
| --- | --- | ---: | ---: | --- |
| c_004 | 17.3 / 123.9 / 232.2 | 67.0 | 1.91 | Warm desk light at right stays separate from the cool patch behind the left figure. Hands form one dark mass. |
| c_006 | 27.8 / 203.2 / 245.9 | 43.4 | 5.31 | A bright upper wall frames the upright figure. Railing gaps and one dark pistol remain legible. |
| c_014 | 10.1 / 70.1 / 204.6 | 80.2 | 1.03 | A chair edge and the lamp bracket a nearly black moving torso. |
| c_015 | 11.1 / 51.5 / 108.8 | 83.9 | 0.10 | A small reflection on a pack carries depth through the turn. |
| c_018 | 8.0 / 60.0 / 193.0 | 92.0 | 0.88 | Only the bars, door panel and a sliver of railing catch the beam. |
| c_019 | 8.0 / 74.2 / 202.4 | 89.9 | 1.05 | The far opening lights the gap between almost black verticals. |
| c_022 | 13.9 / 160.0 / 236.0 | 67.8 | 2.46 | Chandelier silhouette above a lit plinth and broken floor reflection. |
| c_033 | 13.4 / 166.0 / 248.8 | 69.9 | 3.48 | The gate is now bright and frontal. A second beam faces the viewer from the left, below the sconce. |
| c_052 | 28.0 / 139.9 / 215.7 | 45.1 | 1.55 | Floor sheen leads past the counter into distant bars. The left doorway stays dark. |

**Motion read** from consecutive one-second samples. In c_004 → 005 the pistol top drops from roughly y=133 to 187 while the desk lamp barely shifts. At 006 the gun rises to y≈116 against the balcony. At 007 the railing is still high in frame as the gun falls almost entirely away. At 008 the lamp and counter sweep across the image. Key the arms, beam and torso separately. The first change needs motion relative to the camera. These samples establish order and framing. Use the original MP4 for any claim about subsecond timing.

**Recognition ambiguity.** At c_015 the thin green frame spans approximately x=294–378, begins at y=93 and runs below the crop. At c_036 the subject appears equipped and carries a pack. The recording alone cannot establish allegiance or the tiny label. Follow pillar 7 and select live visible zombies only. Keep the partner unmarked, write original callouts and avoid reproducing any identifying markings.

**Historical comparison.** In the 28 December audit (`audit/pairs-corridor.jpg`, base `0c64f1c`), compare the right-hand walking view with c_004. The rendered pistol occupies a narrower wedge below the figure, and the two wall lamps have much less glow than the reference desk lamp. The radio view has the right dark corners but lacks the sharp secondary light at left in c_033. Recheck these relationships against the present rig, partner and halos before adjusting exposure. The archive predates this snapshot.

## Shooter teardown

The linked material distinguishes advertised features, developer accounts and hands-on impressions. Each transfer below is a Fogline design choice. Compare the same action in both spaces before adopting a visual effect.

### Unrecord

[Drama's feature description](https://store.steampowered.com/app/2381520/Unrecord/) describes a body-mounted perspective, independent hand movement, aimed fire and mid-combat dialogue decisions. [Creative Bloq's trailer analysis](https://www.creativebloq.com/news/unrecord-is-an-optical-illusion) calls out subdued illumination and wide-angle distortion. Treat these as presentation evidence for a game preview.

- **Camera, lens and handling.** A hand can cross the picture while the architecture still has inertia. A curved door frame near the edge gives the eye a fixed reference for that motion. Keep the centre stable enough to place a shot. Take the arm freedom, leave sight alignment to the trench rifle.
- **Audio, pace and UI.** Dialogue can demand attention during a threat. Use one short directional phrase in a gap between reports. Let the player's turn answer it. The public material establishes dialogue choices, with no evidence here for a particular microphone filter or delay.
- **Target.** Pan 45° in 250 ms and stop with a jamb at centre. At 300 ms after the stop, torso yaw error should be below 1° with idle and steps disabled. The wrist can still settle. Reject a second drift in the architecture.

### Bodycam (Reissad)

[Reissad's design overview](https://www.reissad.com/bodycam) describes a wide lens, clipped windows, bodily movement, spatial reflections, occlusion and play without a crosshair or ammo counter. Its [weapon animation update](https://www.gamespress.com/de/Reissad-Studio-Releases-Locked-and-Loaded-Update-For-Ultra-Realistic-F) describes stress-dependent hand adjustments.

- **Camera, lens and handling.** A bright doorway can erase texture inside a very small area while its frame stays sharp. A slight grip correction after the light crosses it signals the mass of the weapon. Keep the local correction in the wrist so it cannot move the simulated hit.
- **Audio, pace and UI.** In short rounds and co-op, hearing a source travel behind a partition can replace constant markers. Separate the near mechanical click, direct report and delayed room energy. Preserve the empty slide and reload movement as ammunition feedback.
- **Target.** At the gate, closing a solid leaf should reduce a nearby actor's direct high-frequency component by 6–10 dB above 2 kHz over 80 ms. Keep a quieter tail audible. Test this as a mix proposal, with no extra noise over silent settings and no random reload delays.

### Ready or Not

[VOID's squad briefing](https://store.steampowered.com/news/app/1144200/view/3835439444392378669) details side selection at thresholds and officers reporting doors. [GamingTrend's preview](https://gamingtrend.com/previews/ready-or-not-preview-danger-around-every-corner/) describes leaning, optical inspection and magazine swaps.

- **Camera and lens.** A lean exposes a different slice of the room. A mirror changes the vantage point again. The useful information comes from parallax and obstruction. Keep the trial's lens fixed during a partner check so a sliver of floor beyond the jamb stays trackable.
- **Gun, audio, pace and UI.** Inspection creates time to change a magazine. A teammate calling the opening makes an otherwise invisible decision audible. Transfer that information to beam direction and one caption. Leave squad command menus out of the trial.
- **Target.** A 2.1 s check can cover a 1.25 s reload with 0.85 s left for recognition and recovery. Trigger a threat halfway through. The partner should abandon the sweep on the next update and suppress stale reassurance.

### Verdun / Tannenberg

[Verdun's Western Front description](https://www.ww1gameseries.com/verdun/) ties trench sectors to attack, defence, native voices, artillery, bullet physics and gas-mask obstruction. [Tannenberg's Eastern Front description](https://www.ww1gameseries.com/tannenberg/) stresses leading shots across open terrain. [Maneuver](https://store.steampowered.com/app/633460/Tannenberg/) spreads 64 players over sectors, while its [development changelog](https://steamcommunity.com/app/633460/discussions/0/2534848209929247175/) records distance treatment for voices and capture HUD changes.

- **Camera and lens.** Verdun constricts awareness at the mask and trench lip. Tannenberg rewards reading a distant break in a tree line. For Fogline, use the physical parapet as the first aperture. Preserve distant contrast at the centre when the rifle comes up. Avoid a permanent mask vignette.
- **Handling and pace.** One game concentrates danger on the next line, the other makes a flank plausible. Present one narrow gap ahead and a second, oblique approach. Give the player time to work the bolt behind cover and a reason to check the other gap before rising.
- **Audio and UI.** A short call along the boards and a more distant answer from the flank can explain a change in pressure. Keep the existing trench objective display. Avoid revealing every actor through smoke with a tracking rectangle.
- **Target.** Stage two original silhouettes at 12 m and 35 m. From low cover neither torso should show. From the fire step the nearer one should read immediately and the farther one should require turning toward the call. Test both approach orders.

### Hell Let Loose

[Developer briefing 84](https://store.steampowered.com/news/app/686810/view/2609223645216778361) separates first-person, close, medium and distant firearm layers. [Update notes](https://store.steampowered.com/news/posts/?appids=686810&enddate=1596215298&feed=steam_community_announcements) discuss calibre-specific shake and how suppression darkening could be confused with injury. [Windows Central's guide](https://www.windowscentral.com/hell-let-loose-guide) covers proximity chat and absent kill feed. [PC Gamer's review](https://www.pcgamer.com/hell-let-loose-review/) describes sudden deaths and questions the impact of distant gunfire.

- **Camera, lens and handling.** Preserve a readable foresight between shots. Give a nearby impact a brief peripheral disturbance and reserve longer loss of clarity for injury. A near miss should never make the camera adopt a new aim direction.
- **Audio, pace and UI.** Spend the quiet approach teaching distance. Strip the action and stock sounds out of the far report. A hit can remain uncertain while the direction of danger is clear. The review is a useful warning that multiple layers alone do not guarantee separation.
- **Target.** Blind-test matched-level samples at 3, 18 and 70 m in random order. Require at least 8 correct near/middle/far classifications in 10 trials per listener. If two bands merge, adjust onset and tail before adding volume.

### Battlefield 1

[DICE's audio team](https://www.asoundeffect.com/battlefield-1-sound/) describes environment-specific reports, weather and overhead movement. The [PC manual, pp. 13–17](https://eaassets-a.akamaihd.net/eahelp/manuals/battlefield-1-pc-en.PDF) documents spotting, the mini-map, bayonet charge and gas-mask limits. [War History Online's review](https://www.warhistoryonline.com/instant-articles/battlefield-1-review-powerful-emotional-campaign-fun-engaging-multiplayer.html) connects dynamic weather to close charges and discusses Operations.

- **Camera, lens and handling.** A mask changes both field of view and access to sights. Fog changes which distances matter. For Fogline, let weather obscure the distant gap first. Keep the outline of the near sandbags and sight blade intact so the player can commit to a crossing.
- **Audio, pace and UI.** A projectile passing overhead joins two spaces before the player sees the landing. Use a moving high sound, a short pause, then one heavy distant return. Borrow the collective surge into a new sector while retaining Fogline's own objectives and timings.
- **Target.** In a separate 12 s audio test, hold 4 s of wind and boots, sweep overhead for 0.6 s, land at 5 s, leave 2 s for the moving squad and recover the wind by 9 s. At 12 s the next foot placement must read clearly. Compare the same run from the duckboards and the step.

## Fogline reuse

Read paths below relative to `src/modes/bodycam-trial/` unless they start with `src/`. The WW1 code and Blighthold are study material. Keep work for this queue local. The host imports the mode lazily, then `registry.ts` discovers `modules/*.ts`. Put pure helpers and tests outside that glob. A runtime subscriber exports `registerBodycamModule`, registers synchronously, tolerates skipped siblings, removes listeners and disposes its own resources even after partial initialization.

### Trench first

| Baseline | Use in the next prototype | Failure to guard against |
| --- | --- | --- |
| `src/game/map.ts` has boards at −1.66 m, step at −0.98, parapet at +0.42 and wire at z = −7, −13, −22. | Use the level draft's fire step near x = −14. Standing eye height 1.62 m gives −0.04 on boards and +0.64 on step. Crouch at 1.08 m on step gives +0.10. Test a ray against the actual lip between eye and subject. | A simple eye-height threshold hides a high distant feature that should still be visible. Conversely a camera can see over an obstacle while the muzzle remains below it. |
| `src/game/soundscape.ts` eases enclosure from the camera's height and selects wood at the step and board strip. `src/engine/audio.ts` sends a non-positional reverberant sound to the trench walls. | Compare the live target `clamp((0.37 − eyeY) / 0.35, 0, 1)` inside the trench with the same trace after smoothing. Under a roof the target is 1. Expect 1, 0, 0.77 at the three heights above. Open and close the high end of wind once. | Doubling the existing wall send muddies the bolt. Treat distant world sounds separately from the player's report. |
| `src/game/rules/guns.ts` and the cycle branch in `src/game/viewmodel.ts` define the service rifle. | Ten rounds and 1.05 s interval. From cycle start use 160 ms lead plus 780 ms × phase. Lift 285, pull 394, eject 472, push 534, lock 659, regrip 940 ms rounded. There is 110 ms between regrip and the next allowed shot. Keep the support palm loaded through all six events. | A sound at readiness is 391 ms late for the lock. A frame crossing two events must emit each once in order. |
| `src/engine/camfeel.ts` caps velocity lag, ties motion to travel and resets after relocation. `src/engine/hands.ts` derives finger axes from bind poses and offers `poseHands`, `reach` and `turnHand`. | Borrow the reset and contact rules. Keep the WW1 sight line and its 40° rifle aim. Use cradle left, trigger right, then reach and turn the right hand around the moving knob. Check the palm from the side. | The third-person 0.35 m lag cap is much too large for an eye just above the bags. Adding it to first-person inertia could cross solid cover. Finger bones cannot directly drive a rigid glove mesh. |

### Trial systems and integration risks

| Pillars | Checked-in owner | Direction and diagnostic |
| --- | --- | --- |
| 1, 2 | `index.ts`, `cameraMotion.ts`, `modules/camera.ts`, `postfx.ts`, `modules/shadowBalance.ts` | The 1.46 m anchor and 68° fallback become 95° vertical in landscape through camera order −100. The barrel coefficient caps at 0.38. Keep one warp after the composite and use `barrelNdc` for tracking. Saturation 0.56, live black 0.002 per channel and vignette strength 0.965 already produce strong separation. Isolate `recording` and `rollingShutter` with `&skip=` before increasing blur. |
| 2, 3 | `src/blight/mode.ts`, `src/blight/post.ts` | Follow lazy entry, explicit leave, tiered targets and cleanup. Blighthold's low tier draws directly. Borrow its resource discipline. A second compositor would duplicate tone mapping, and two successful `onRender` hooks cannot both own the frame. |
| 3, 4 | `asylum.ts`, `lighting.ts`, `closeBeam.ts`, `modules/phoneHaze.ts` | Hall width 4.50 m, ceiling 3.50 m. The 148 cd light reaches 19 m with 0.41 rad half-angle. At 4 m the geometric radius is 1.74 m. Keep the core smaller than the footprint. Near correction fades out at 2 m. Low starts at 256 shadow texels, 8 layers and 768 motes before phone reductions. Preserve holes between the bars. |
| 5 | `weaponAnim.ts`, `modules/weapon.ts`, `modules/pistol.ts`, `modules/singlePistol.ts` | Host owns 12 rounds, 150 ms cooldown and 1.25 s reload. The normal grip at (0.06, −0.44) in normalized device coordinates is 53% across, 72% down before warp. Extension brings it to 65% down without zoom. The order-900 guard masks a duplicate rig at draw time. Compare both skip cases before changing the pose. |
| 6 | `zombieBrain.ts`, `modules/zombies.ts`, `hallSolids.ts`, `src/engine/ragdoll.ts` | Base speeds 0.72 → 3.7 m/s. A straight uninterrupted burst from 4.2 m to 0.95 m takes about 0.88 s, shorter than a reload. Give the player a readable plant before the surge. Death starts the trial ragdoll immediately, substeps at ≤1/60 s and settles against solids. Its ground callback reads player Y. On stairs it needs support per joint or moving the observer can lift a body. Preserve the saved ragdoll setting on exit. |
| 7, 8 | `hud.ts`, `modules/hud.ts`, `partnerBrain.ts`, `partnerRadio.ts` | Check live head and chest anchors after the warp, allow feet below frame. One 1 CSS px green box, tiny original label, plain lower-left white `>> ` captions. Patrol lead grows from 1.6 to 3 m. Keep the partner's check on a different surface from the player. A rear call may interrupt routine radio. Hide all picture cues during `state.dark`. |
| 9 | `src/engine/sfx.ts`, `foley.ts`, `modules/audio.ts`, `modules/foley.ts`, `shotReflections.ts` | Follow seeded variants and procedural fallback. Audio already switches between full and layer modes with a 32-voice limit in that module. Use one dry report. Two side reflections at hall centre arrive at 2 × 2.25 / 343 ≈ 13.1 ms. At the open left jamb the left return gain falls to 25% of the closed-wall value. Preserve that change before adding a tail. |

**Highest-value sync check.** The empty magazine seats at 55% in `weaponAnim.ts`. The generic `foley.reloadCues` seat is at 70%. That predicts a 187.5 ms lag on empty, while the tactical seat matches. Compare actual visible contact and audible attack on both rigs before changing timing. The creative team's reload audit covers this. Do not queue a second reload sound.

## Free assets and open-source repositories

These are candidates for original Fogline scenes. No third-party files were added. Start with the installed asset if the same surface or transient is already present.

| Source and licence | Specific use | Import or audition check |
| --- | --- | --- |
| Poly Haven [Brown Mud 02](https://polyhaven.com/a/brown_mud_02) and [Worn Planks](https://polyhaven.com/a/worn_planks) · [CC0 assets](https://polyhaven.com/license) | Inspect existing `public/textures/ph_mud_*` first. Orient wood grain along each board. Break the repeated end grain with two UV offsets. | Start at 1K on mobile. Colour in sRGB, normal and roughness as data. Let water collect below tread height. Compare a low moving flare across both materials. |
| Poly Haven [Herringbone Parquet](https://polyhaven.com/a/herringbone_parquet) and [Worn Mossy Plasterwall](https://polyhaven.com/a/worn_mossy_plasterwall) · CC0 | Test parquet scale against a 0.96 m doorway. Use chipped plaster on the damp lower wall, keeping moss out of dry upper rooms. | Reduce uniform polish. Target dry wood roughness 0.48–0.72 and wet scars 0.16–0.32 over 5–15% of a patch. Check two light angles for baked highlights. |
| LFA's [Equipment Clicks III](https://opengameart.org/content/equipment-clicks-iii) and rubberduck's [25 mud effects](https://opengameart.org/content/25-cc0-mud-sfx) · CC0 | Audition the installed `public/audio/bolt_{up,back,fwd,down}_*.mp3` and `step_1` through `step_7`. | Align the close click to hand contact. Compare the same stride on mud and boards. Keep the mud release quieter than the board strike. |
| [Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) · CC0 per local `CREDITS.md` | Compare installed `rifle_*` and `rifle_far_*`. The close recording already includes echo. | Avoid sending a recorded distant tail through another long room response. The upstream listing was inaccessible during this pass. Recheck it before a fresh import. |
| [Untamed Pixels sound collection](https://untamedpixels.itch.io/gamesoundeffects) · CC0 per publisher | Pick wood, concrete, cloth and lock transients for comparison with existing synthesized sounds. Use existing `step_wood_*` as the muddy board control. | Audition three variants per contact at equal loudness. Check mono fold-down before positional playback. Preserve attack, trim excess leading silence and keep procedural fallback. |
| [three.js r170 examples](https://github.com/mrdoob/three.js/tree/r170/examples) · [MIT code](https://github.com/mrdoob/three.js/blob/r170/LICENSE) | Compare [Unreal bloom](https://threejs.org/examples/webgl_postprocessing_unreal_bloom.html) for highlight isolation and [Web Audio orientation](https://threejs.org/examples/webaudio_orientation.html) for listener-relative direction. | Read the r170 source matching installed 0.170.0. Keep the MIT notice with reused code. Check any example media separately. Reuse the existing trial passes and audio context. |

For each adopted asset, record creator, exact item URL, licence, retrieval date, source hash, edits, runtime dimensions or sample rate, and compressed bytes. Keep asset provenance with the eventual mode-local import. Exclude competitor recordings, marks, level meshes, text and extracted textures.

## Acceptance checks

**Protocol.** Compare the same path, settings, input timing and random seed where available. Keep default brightness. For exposure, centre-crop to 603:280, resize to 603 × 280, and use the 252-row method above. Review the full image too. A histogram can pass while the light falls on the wrong side. Use Chrome with ANGLE SwiftShader for repeatable inspection and a physical phone for GPU and touch sign-off. Run the following as separate checks.

1. **Trench visibility and hearing.** Test boards → step → crouch → roof. Record eye height, lip intersection, target enclosure and actual smoothed value. Require the matching three sight states hidden/visible/hidden for a level torso beyond the lip, and roof enclosure 1. At full rifle aim hold sight error ≤2 CSS px. Run the distance listening test with three listeners, reversing stereo once to expose a pan error.
2. **Asylum light and material.** Match a gate like c_019, then a hall like c_052. Target median 6–12 and 83–94% below 24 at the gate, median 22–35 and 36–55% below 24 in the hall. Keep a dark gap between warm shade and cool hotspot. A moving glint should break at a board seam. Reject glowing backs of doors or haze visible through the wall.
3. **Movement and recoil.** Replay 3.60 m at 1.85 m/s, stop, pan, fire. Run 30, 60 and 120 Hz plus one 75 ms frame. Require four alternating footfalls and none at rest. One accepted shot should show one peak flash on its first draw. Baseline flash ends after 65 ms of decay, kick peaks at 18 ms, shake ends at 105 ms and recovery at 320 ms. Reduced motion scales main camera movement to 16% and shock to 6% with identical event counts.
4. **Hands, threats and radio.** Repeat with `&skip=pistol`, `&skip=weapon`, then `&skip=partner`. One visible gun when either rig exists, no floating spare wrist, no invented ally cue. At 1206 × 560 and 390 × 844 check that a fully blocked or dead target loses recognition, captions remain on-screen and the box never obscures them. No ammo, health, reticle or hit marker in the trial.
5. **Failure and exit.** On a separate run skip `asylum,postfx,foley`. Confirm the fallback hall still draws, the audio module takes its full path after interaction and a shot still counts once. Dispose twice and re-enter. Reject duplicate sound, stale UI, orphaned lights and changes to saved WW1 settings. Standalone tests exercise pure helpers with Node 22 and never import Three or browser globals.

## NEXT_STEPS

Schedule these within the producer's review windows. Start with service rifle clearance and the sight line above the lip. Each row creates only the files listed under `src/modes/bodycam-trial/`. Trench helpers supply data for the proposed rehearsal and leave both live modes unchanged. Use synthetic inputs in tests and keep captures outside the repository.

| Slug | Title | Files | Acceptance test |
| --- | --- | --- | --- |
| `trench-bolt-clearance` | Check the right palm against the bolt knob | `studio/boltClearance.ts`, `studio/boltClearance.test.ts` | Score sampled hand and knob transforms against a grip offset in viewmodel space of (+12, −10, 0) mm. During full reach, accept ≤5 mm error and flag a 12 mm slip on the pull. Exclude the return to the trigger after phase 0.74. |
| `trench-lip-rays` | Distinguish seeing over a sack from clearing it | `studio/lipRays.ts`, `studio/lipRays.test.ts` | Interpolate eye and muzzle rays separately at a +0.42 m lip 0.4 m ahead, aimed at y=1.2 m at 12 m. Eyes at −0.04 and +0.10 are blocked. Eye +0.64 clears, muzzle +0.34 stays blocked. A target before the lip ignores it. |
| `trench-wind-cover` | Filter wind as the listener rises | `studio/windCover.ts`, `studio/windCover.test.ts` | Map enclosure 1→0 to low-pass cutoff 1.6→8 kHz logarithmically. Use exponential smoothing at 6/s on the raw target. Accept a pre-smoothed host value directly. From full cover after 0.5 s in open air, residual enclosure is 0.050 ±0.002 at 30 and 120 Hz. Reset on relocation. |
| `trench-distance-listen` | Build a blind report comparison | `studio/reportPairs.ts`, `studio/reportPairs.test.ts` | Seed ten randomized presentations of 3, 18 and 70 m with at least three per band. Keep answers separate from playback IDs. Match active RMS within 1 dB on synthetic samples, reject silence and clipping, score 8/10 as a pass. |
| `trench-overhead-pass` | Place the warning above the trench | `studio/overheadPass.ts`, `studio/overheadPass.test.ts` | At 4.0, 4.3 and 4.6 s the sound moves left, overhead, right with continuous position. A 4.95→5.025 s update emits exactly one landing. Repeating the timestamp emits none. Reversing the listener reverses pan. |
| `trial-grip-parallax` | Measure wrist travel against a stationary lamp | `studio/gripParallax.ts`, `studio/gripParallax.test.ts` | Score paired points in fractions of frame height after subtracting lamp displacement. A simulated 54 px drop over 280 px reads 0.193 ±0.002, a uniform camera translation reads zero, missing landmarks produce no score. |
| `trial-door-attenuation` | Model the sound of a blocked doorway | `doorAttenuation.ts`, `doorAttenuation.test.ts` | Return dry high-shelf gain in dB for solid, ajar and open states. Smoothly reach −8, −3 and 0 dB respectively over 80 ms, leave the reflection send unchanged, and reverse mid-transition without a gain jump. Verify at 30 and 120 Hz. |
| `trial-ward-paint-loss` | Reveal worn edges on the ward door hardware | `modules/wardWear.ts`, `wardWear.ts`, `wardWear.test.ts` | Place six seeded 2–6 cm abrasions along the existing 5 × 20 cm iron handle plates at z≈−8 m. Derive transforms from the swung leaves. Test bounds and empty input with synthetic spans. Compare two beam angles against c_033 for edge contrast. Only lit edges glint. One merged draw, zero lights. Skip missing geometry and remove the mesh on hall swap or disposal. |
