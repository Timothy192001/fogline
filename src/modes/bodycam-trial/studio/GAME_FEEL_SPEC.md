# Fogline game feel · Gunplay and movement

**Design target · Pillar 0 · Bodycam Trial and WW1 trenches**

The player should be able to walk through a doorway, turn toward a noise and fire before the shoulders finish settling. The light tells them where the pistol round will land. The first frame after the shot shows what they hit. The next few frames show how hard the gun kicked.

**Scope at `b043d80`.** The playable trial here has a pistol. Keep its camera, stride, mechanical clock and point hold as the baseline. The other trial guns, stance transitions and changes to hit resolution are targets for future builds. The trench profiles preserve the live ammunition counts, shot intervals and reload events. Their handling curves describe the proposed first-person pass. Use the creative bible for exposure and the level brief for route geometry.

## Reference

Use the 603 × 280 samples in `reference/crop/` of the 1206 × 560 gameplay band at source y = 1030. Check the full phone frame `frames/f_004.jpg` to distinguish the picture from the recording overlays. Read crops as poses in a sequence. The one-second samples cannot establish fire intervals, lens calibration or reload duration. Times below are authored targets, anchored to Fogline's existing clocks. All distances are metres unless marked, speeds are m/s, angles are radians unless marked ° and action times are milliseconds of simulation time.

| Crops | Read on screen | Direction for the build |
| --- | --- | --- |
| c_003 → c_004 → c_005 | Lit figure left of the doorway, two wrists rise together, then the gun drops as the figure folds. The lamp stays readable on the right. | Keep the target visible above the slide. Let the hands rise more than the horizon. Preserve a dark silhouette against the flash. |
| c_006 → c_007 | The beam climbs to the gallery. The arms leave the centre while the railing still frames the fall. | Track the high target without locking the gun to the centre pixel. Avoid clipping the wrists across the upper half. |
| c_011 | During the turn, uprights lean and the bright patch crosses from the gate onto the near return wall. | Bank with angular velocity. Let the beam shorten with the wall distance. Turning in place must produce zero boot strikes. |
| c_043 → c_052 | A dark raised pistol under the lit door gives way to an open view down the hall. | Aimed and travelling poses need different silhouettes. Keep navigation clear even with a long gun. |

## Movement and stance speeds

These are full-input targets on level ground, before effects or equipment modifiers. A dash means the action is unavailable. The asylum keeps the existing two standing speeds and 1.46 m mount. Crouching, aim slowdown and direction limits there are design proposals. Trench values preserve `src/engine/fps.ts` so a crossing, ladder or escape still takes the same time.

| Mode / stance | Forward | Lateral | Reverse | Forward while aiming | Mount above floor |
| --- | ---: | ---: | ---: | ---: | ---: |
| Asylum standing | 1.85 | 1.55 | 1.30 | 1.20 | 1.46 |
| Asylum sprint | 3.60 | — | — | — | 1.46 |
| Asylum crouch | 1.05 | 0.90 | 0.75 | 0.70 | 1.02 |
| Trench standing | 3.30 | 3.30 | 3.30 | 1.815 | 1.62 |
| Trench sprint | 6.60 | 6.60 | 6.60 | — | 1.62 |
| Trench crouch | 1.80 | 1.80 | 1.80 | 0.990 | 1.08 |
| Trench prone | 0.90 | 0.90 | 0.90 | 0.495 | 0.38 |

- **Asylum steering.** Resolve bound movement inputs before yaw. Clamp the stick vector to unit length, multiply its components by the corresponding directional speeds, then apply the ratio aimed forward / forward to both axes for held aim. A standing forward-right keyboard diagonal therefore tops out at 1.707 m/s. Ease horizontal velocity toward that target with `1 − exp(−13 dt)`, dt in seconds. Reach 90% in 177 ms, brake with the same curve. Project into the walkable space before measuring distance. Sliding along a wall counts only the tangential travel.
- **Sprint.** Preserve the 56 CSS px walk radius in `controls.ts`. Use smoothstep from 56 to 84 px for sprint intent, or full intent from the bound sprint key. Multiply by smoothstep from 0.30 to 0.60 on forward share of the unit heading. Blend the directional walk vector toward the same heading at 3.60. Lower the weapon above 2.60 m/s. A shot accepted at speed starts the point pose immediately and cancels sprint intent for 340 ms. No extra trigger delay. Explicit aim or reload holds the walk cap until released or finished. Automatic post-shot extension alone never slows walking.
- **Changing height.** In the asylum, hold crouch to descend in 210 ms, rise in 280 ms if clear. Use smoothstep on elapsed fraction, reverse from the current height with time scaled by remaining travel. Cancel sprint on entry. No prone, slide or jump in the hall. A downed player has zero drive, fire and reload input. On blur clear held input without spending ammo. Trench retains its own collision, 0.86 m slide eye, ladder motion at 1.80 m/s and grounded checks. Never run asylum controls there.

## Camera bob and turning

Use `cameraMotion.ts` as the reference implementation. Fit a 95° vertical lens through `fitFov` (98° at 390 × 844). Keep one barrel pass with coefficient capped at 0.38. Project the tracker through `barrelNdc` once. The centre must stay invariant. The 68° scaffold lens is the fallback if the camera module is absent.

**One stride clock.** Let d be accumulated horizontal ground travel and p = 2πd / 1.80. Smooth speed with rate 18/s, then take A = min(1.45, (speed / 1.85)^0.8). In the asylum multiply A by 0.75 while crouched and by 0.65 at full held aim, interpolating with pose weight. The nominal walk makes 2.056 foot contacts/s, sprint 4.000. Preserve phase through stops, turns and stance changes. Do not count teleports, forced separation, ladder travel or camera shove.

| Camera offset | Function multiplied by A |
| --- | --- |
| Side, up, forward in mm | 61 sin(p), 43 [sin(2p) + 0.18 cos(4p)], 16 cos(2p) |
| Roll, pitch, yaw in mrad | −41 sin(p − 0.34), 21 sin(2p − 0.53), 15 cos(p + 0.45) |

There are two dips per sway. At walk, the trough is −50.74 mm and the crest +35.26 mm. Play left then right on crossing 0.675 and 1.575 m, repeating every 1.8 m as in `foley.footfalls`. Use the half-open interval (previous, current] so a stalled frame can cross a contact without replaying it.

**Torso.** Apply mouse input at 0.0022 rad/count × sensitivity and touch at 2.4 rad per viewport height × both sensitivity settings. Preserve inversion and ±1.48 pitch limits. Feed the shortest angular delta to critically damped yaw/pitch springs at 23/31 rad/s. Add bounded offsets to raw aim with `cap × tanh(gain × offset / cap)`, yaw 0.20 and 0.78, pitch 0.115 and 0.68. For yaw spring velocity v, add 0.18 tanh(0.42v) roll and −52 tanh(0.42v) mm lateral travel. Use YXZ and cap final pitch at ±1.54. Keep input angles independent of the posed camera. At rest after a turn, no roll should accumulate.

**Comfort.** With reduced motion, multiply bob, bank, lag, shove and camera kick by 0.16, high-frequency shake by 0.06 and first-person hand sway by 0.35. Apply each once. Preserve lens centre, mechanical travel, input gain, contact cadence and shot acceptance. Respect the host's existing accessibility and quality settings.

## Sway and ADS

In the asylum the ADS input means **extend to point**. The chest stays behind both wrists, the lamp stays on the target and the FOV change is 0°. Only trench weapons use aligned sights. Use the existing secondary mouse hold and touch Fire hold. Preserve tap-to-fire and the downward drag beyond 48 CSS px to reload. Cancel the hold on lost capture. Add no permanent control.

Use `weaponAnim.ts` and `modules/weapon.ts` for the visible pistol. The top of the grip, in pre-warp NDC with +Y up, moves from (+0.06, −0.44) at rest to (+0.03, −0.30) extended and (−0.06, −0.95) running. Inward roll is 0.17, 0.11 and 0.42 respectively. Apply `stancePose` aspect compensation and `framedDepth` from 0.33 m at 68°. The sight tip can rise into the middle during a shot. The grip must stay below it. For compact long guns use (+0.11, −0.49) → (+0.065, −0.36) and 0.115 → 0.06 roll, shortening the stock's projected reach by 15% in portrait.

| Gun / mode | ADS in / out (ms) | Aimed vertical FOV, landscape | Idle pitch / yaw (mrad) | Aimed idle multiplier | Walk sway multiplier |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pistol · asylum | 144 / 548 | 95° | 7.5 / 5.5 | 0.55 | 1.00 |
| Revolver · asylum | 170 / 390 | 95° | 8.0 / 6.0 | 0.55 | 1.10 |
| Shotgun · asylum | 230 / 320 | 95° | 6.5 / 4.5 | 0.60 | 1.15 |
| Carbine · asylum | 185 / 290 | 95° | 5.0 / 3.5 | 0.48 | 0.90 |
| Revolver · trench | 165 / 165 | 58° | 8.0 / 6.0 | 0.40 | 1.10 |
| Shotgun · trench | 205 / 180 | 52° | 6.5 / 4.5 | 0.40 | 1.15 |
| Period rifle · trench | 220 / 190 | 40° | 4.5 / 3.0 | 0.32 | 0.85 |
| MG · trench | 310 / 240 | 50° | 7.0 / 5.0 | 0.45 | 1.30 |

Times measure 90% closure of the **raw blend** from either endpoint. Use exponential rate ln(10) / time in seconds, retaining the pistol's rounded 16/s in and 4.2/s out. For its displayed pose use `easeOutCubic` after blending. Retrigger holds extension for 850 ms after the last accepted shot, then starts the out clock. Sprint lowering and recovery use 5.5/s and 9/s. Reload overrides extension, then reacquires a still-held input. Trench ADS follows the host aim state, with no automatic hold.

- Breathe on a 4.1 s sine for vertical travel (2.1 mm) and opposite pitch. Wander at 7.3 s with phase +1.1 for lateral travel (1.4 mm) and yaw. Roll 4 mrad over 5.6 s. Keep `breathSway` tremor below 0.8 mrad peak. Table amplitudes are peaks before tremor. Never generate independent random drift in the shot ray.
- Use `walkSway` from the same p. At unit walk the hands trail by 0.5 rad laterally (8.5 mm) and 0.4 rad vertically (5.5 mm plus a −2.2 mm fourth harmonic). Pitch/yaw/roll peaks are 20/16/28 mrad. Multiply by the gun's walk factor and speed / walk capped at 1.6, smoothed at 6/s. Scale by 0.65 extended, 0.50 reloading or 0.25 at trench ADS. For aligned sights pivot remaining rotation about the sight line and pin sight centre.
- `LookLag` caps yaw/pitch rates at 7/6 rad/s, with spring frequencies 15/17 rad/s and damping ratios 0.70/0.75. Apply it to local hands once. The fallback `pistolLead.ts` already moves its own rig. Keep `modules/singlePistol.ts` arbitration so that only one grip and one pair of gloves reach the picture.

## Gunplay and recoil

**Snapshot first.** On an accepted shot, store its sequence number, active weapon, simulator time, visible camera origin and forward vector before applying that shot's impulse. One trigger makes one ammo debit, report, light pulse and recoil event, even for a pellet cone. Centre the cone on that snapshot. Barrel distortion leaves the centre fixed. Use the close-beam correction in `closeBeam.ts` below 2 m, with full convergence by 1 m where emitter clearance permits. Never steer a round toward a recognition box.

| Gun / mode | Rounds × rays per shot | Min interval (ms) | Ready / aimed cone half-angle | Camera up (mrad) | Rise / shake / return (ms) | Local flip (rad/s) / back (m/s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Pistol · asylum | 12 × 1 | 150 | 0° / 0° | 78 | 18 / 105 / 320 | 4.90 / 1.35 |
| Revolver · asylum | 6 × 1 | 450 | 0° / 0° | 98 | 22 / 120 / 410 | 6.10 / 1.45 |
| Shotgun · asylum | 6 × 8 | 850 | 4.0° / 3.0° | 120 | 26 / 145 / 480 | 3.20 / 1.75 |
| Carbine · asylum | 20 × 1 | 180 | 0.65° / 0.18° | 42 | 16 / 80 / 245 | 1.90 / 0.85 |
| Revolver · trench | 6 × 1 | 340 | 1.6° / 0.45° | 40 | 20 / 95 / 320 | 4.50 / 0.55 |
| Shotgun · trench | 6 × 9 | 850 | 4.2° / 3.0° | 110 | 26 / 135 / 460 | 2.30 / 1.45 |
| Period rifle · trench | 10 × 1 | 1050 | 2.2° / 0.08° | 50 | 23 / 115 / 390 | 1.50 / 1.00 |
| MG · trench | 47 × 1 | 110 | 3.2° / 0.60° | 18 | 14 / 65 / 215 | 0.45 / 0.35 |

Only the pan-fed MG repeats while held. Intervals include the manual cycle. Discard a blocked press without flash or recoil. On a dry trial press request one reload. Resolve coincident events in order of completed prior action, new input, feedback. For the MG schedule from the last due time so rounding to display frames never slows the cadence. Stop on release, depletion or loss of control. No deferred burst on tab return.

**Camera.** All three times start at discharge. Before the rise time use a(2 − a) with a = age / rise. From peak to return use (1 + 5u)(1 − u)⁵ with u = (age − rise) / (return − rise). Multiply by camera up. End exactly at zero. For the trial add 12 mm up and 27 mm back at the pistol peak, scaled by up / 78 mrad. Preserve the first visible impact by clamping the first draw age to the rise time on a long frame. Sum overlapping tails, retaining the three latest. Cap summed upward kick at 150 mrad or 45 mrad for the MG. At trench ADS use 0.75 of the base kick before existing perks. Keep the mounted gun separate.

For a shake lasting S seconds take q = max(0, 1 − t/S)² with t in seconds and phase h = shot number × 2.39996. Add q × [36 sin(149t + h), 31 sin(185t), 64 cos(117t + h)] mrad to yaw, pitch and roll, scaled by min(1.25, camera up / 78 mrad). Halve that scale when sighted in the trench. No permanent mouse displacement. The pistol should snap up, the shotgun push back against the shoulder and the MG ripple without obscuring the parapet.

**Hands.** Feed the last column as velocity impulses. For trial guns use the `weaponAnim.Recoil` pitch spring at 29 rad/s, damping ratio 0.56, rearward spring at 33.35 and 0.616, maximum substep 1/480 s. Use seeded ±10% variation on flip and back, ±0.90 rad/s yaw and ±1.60 rad/s roll scaled by flip / 4.90. Full extension cuts angular impulse to 80%. Keep trench's existing `KICK` springs, grip pivots and modifiers. Each gun has one mechanical signature.

| Gun | Visible action after discharge (ms) |
| --- | --- |
| Pistol | Slide travels 27 mm by 11, returns at 59, trigger resets at 75. Stay 90% open when empty. |
| Revolver | Index one chamber per shot, hammer down by 57, finger clear by 260. Spent cases stay in the cylinder. |
| Shotgun | Support palm stays on fore-end. Begin pull at 125, eject one hull at 310, drive forward at 375, finish at 600. Stroke 85 mm. |
| Carbine | Bolt rear at 22, one case at 25, battery by 74, lock rear on last round. Stock stays planted. |
| Period rifle | Right hand leaves grip at 160, lift starts at 285, eject at 472, forward at 534, lock sound at 659, regrip by 940. Left palm carries the weight throughout. |
| MG | One case at 32, action closes by 82. Advance pan 360° / 47 per shot, stop at empty. Keep both hands in contact through the burst. |

## Reload timings

Start at accepted reload input, after any required manual cycle. All numbers are baseline milliseconds with no perks. Sample the hand tracks from the host timer. Fire a cue once when elapsed crosses it, including multiple beats inside a frame. Scale all times together if the host applies a reload multiplier. **Ready** is the first permitted shot assuming cooldown has expired. **Seat** is a visible contact. Commit ammunition only at the host milestones below.

| Gun / condition | Hand contacts and sound cues (ms) | Ready (ms) |
| --- | --- | ---: |
| Pistol, partial | Left palm peels 62.5, release 200, pouch 425, align 687.5, seat 875, regrip 1050. No slide cue. | 1250 |
| Pistol, empty | Release 125, pouch 337.5, align 537.5, seat 687.5, grab slide 825, pull to stop 900, home 948, regrip 1075. | 1250 |
| Revolver, asylum | Swing out 231–480, extract 737, loader arrives 1100, seat 1518, clear 1804, close 1993. | 2200 |
| Revolver, trench | Break open 250–450, eject spent at 500, loader descends 700–1000, add rounds at 1500, close 2000–2120. | 2400 |
| Shotgun, asylum | Tip 0–180. For n missing shells, seat shell i at 180 + 290i, counting from 1. Empty start adds 360 for a pump. Regrip 120. | 300 + 290n + empty pump, 2400 from dry |
| Shotgun, trench | Tip 250. Seat and add shell i at 701 + 550(i − 1). Finish each 550 slot. Empty start adds 500 for a pump. Regrip 250. | 500 + 550n + empty pump, 4300 from dry |
| Carbine, partial / empty | Catch 245, mag clear 440, fresh mag rises 820, seat 1240. Empty only pulls handle 1420–1570 and releases at 1610. Regrip 1750. | 1900 |
| Period rifle, one / two clips | Open 550, add up to five rounds at 1110 and, if needed, 1910. Close over the last 500. | 1850 / 2650 |
| MG, partial / empty | Unlock 400, lift clear 900, fresh pan over spindle 2400, latch and add rounds 2800, hand off 3000, regrip 3360. | 3600 |

**Trial ownership.** The current host in `index.ts` starts with 12 rounds, fills at reload completion and emits `onReload` only at start. Full magazines reject reload. Keep the complete refill at ready, no interrupt or extra chamber round. For the proposed tube schedule snapshot n at start and use the computed duration before the timer starts. Until a host supports variable durations, use the fixed 2400 ms trial slot and evenly space n seats over 180–1920 ms, leaving the pump window for empty only. Never run a second ammo counter in an animation module.

**Contact correction.** The visible rig uses `weaponAnim.RELOAD` for dry and `TACTICAL` for partial. `foley.reloadCues` currently uses 16% / 70% release and seat in both cases. That puts the empty seat sound 187.5 ms late. Use the visible rig's 10% / 55% on dry, align the slide sound to home and emit a single floor clatter at physical contact. Preserve `pistolMotion.ts` timings when that fallback alone is shown. At release the old magazine leaves with the player's velocity. The support hand returns from below the frame holding the replacement. Do not show both a hand-carried old magazine and a falling duplicate.

**Trench ownership.** Use `src/game/viewmodel.ts` reloadTimeline and the held weapon's spare pool. For the rifle take ceil(min(missing, spare) / 5) clips. The live 550 + 800 per clip + 500 timeline overrides the nominal 2900 in `rules/guns.ts` for pose sync. For the tube, n is also reserve-limited. Preserve the trench interruption rule when a shell is available. Swapping cancels future transfers and clears loose props. Keep already credited rounds. Pickup, perk, jam and swap logic stay with the host.

## Hit feedback

**Make a hit readable with the audio muted and gore off.** A shoulder checks, the next step fails, the weight falls. A miss produces debris at the depth of the surface. In the asylum keep only recognition and radio captions in play. No hit marker, damage number, red arrow, kill sound, crosshair, ammo strip or time freeze.

1. **At discharge.** Resolve the nearest positive intersection along each ray, stopping at the first opaque solid in the trial. A capsule behind a closed door gets no damage, wound, flinch or sound. Within 1 mm favor the solid. For a cone, sum damage by actor, use the strongest contact for the reaction and limit to one flinch or death per actor. Trench keeps its own penetration and hit rules.
2. **First rendered frame.** Light the wrist, moving action and near wall together. Pistol sprite stays full for 17 ms, falls quadratically to zero at 52, hall flash ends at 65 and glove glow at 75. Illuminate the room locally. A 75 ms frame must still show a flash sample. Use one pooled flash, one report and only the correct casing count. Cap a shot's debris at the existing material budget, even across eight pellets.
3. **Live target.** Preserve `zombieBrain.strike` as the pistol benchmark against 3 health. Head 3, torso 1, limb 0.5. A torso hit drives 1.15 m/s along the floor, a limb 0.50. Use `modules/zombies.ts` upper spine peak 0.40 rad and neck counter-rotation −0.50 rad decaying by max(0, 1 − 3.2t)² with t in seconds. Stagger 320–480 ms for torso, 200–360 for limb. Play one positional flesh transient at +30 ms. A surviving target resumes from its new footing.
4. **Lethal target.** Clear alive and stop attack damage on that event. In the asylum transfer the current pose immediately to articulated fall with 1.10 m/s horizontal head-hit push or 1.90 body and 0.25 upward. Remove the track on the next draw. Let the pelvis strike trigger the floor sound. On stairs sample support under each contact. Allow ≤30 mm settled error after collision radius and <10 mm drift over the final 500 ms. Preserve the trench's directional death clip and its optional physics handoff at 320 ms.
5. **World.** Use `impacts.DAMAGE` for plaster / tile / wood / iron scar widths of 280 / 270 / 180 / 70 mm before random scaling and edge clipping. Keep chips inside the struck face's room. From `surfaceFoley.ts`, return the sound after d/360 + d/343 seconds at distance d, about 57 ms at 10 m. Iron rings for a 95 ms decay constant, plaster for 12 ms. A shot into empty space has no impact cue.
6. **Player struck.** Keep the `bodycam:struck` impulse distinct from gun kick. Peak at 55 ms with 85 mm shove away from contact. A frontal blow gives −0.08 pitch and up to 0.17 roll following the attack. End shake by 200 ms and displacement by 620 ms. Do not change the feet or raw input. Down and blackout override the return. Hide image-derived overlays while dark.

The trial currently samples separate rays for impact, wound, actor damage and foley. In particular `modules/zombies.ts` chooses the nearest living capsule without comparing solid depth. Treat the closed-door test as a proposed fix. A single immutable result per shot should serve all four consumers before an actor changes pose.

## Trench mode

**First-person transfer.** On the boards, look through a gap between stakes. Climb to the fire step, sight a shoulder against the fog, fire and cycle while keeping the gap in view. Aimed, the front sight must return to that gap without a corrective mouse movement. The footage supplies the interior reference. This outdoor passage is an original translation of its movement and lighting.

| Keep from the trial | Adapt for WW1 first person |
| --- | --- |
| Weight follows the change of direction | Retain the host's 28 mm vertical and 16.8 mm lateral bob at walk, 7 and 4.2 mm aimed. Use its existing phase π × 1.9 × ground metres for lateral sine and absolute vertical sine. Use host boot events for sling taps. No second step oscillator. |
| A short bank follows a fast turn | Use the same yaw velocity response with roll limited to 0.10 carried and 0.02 sighted. Cap extra visual yaw/pitch lag at 0.06/0.035 carried and fade it to zero at full ADS. Leave lean input, traversal, damage camera, hit direction and aim assist with the host. |
| A low gun leaves the route visible | Start at the rifle's existing hip offset (+130, −150, −300) mm in camera space. Carry the stock against the shoulder, then meet the real sight line at z = −250 mm. Preserve host FOV fitting. Keep sight error ≤2 CSS px at rest on both test viewports. |
| Light reveals the next threat | At the −1.66 m boards the standing eye is −0.04 m. At the −0.98 m step it is +0.64 m, 0.22 above the +0.42 lip. Crouching drops it to +0.10. A flare or muzzle reveals the wire. Keep modern lamps and recognition graphics out of this view. |
| A close mechanism against a distant report | Keep the mechanical transient dry and centred, localize impact in world space. In a first mix try a 1.7 s indoor return, 0.85 s between revetments and 0.35 s over open ground. Leave the bolt audible after each crack. Use the seeded crack, body and tail layering of `src/engine/sfx.ts`. |

**Ownership boundary.** These are future presentation targets for a separately integrated WW1 pass. Preserve the existing HUD choices, controls, third-person camera and balance. Trench `GUNS.pistol` is the break-open revolver. The asylum pistol and carbine have no implicit WW1 mapping. The MG here is portable. `src/game/combat.ts` owns actual shot direction, movement spread, impulse modifiers and damage. The cone table is at rest. Keep movement multiplier 1 + 0.8 × min(speed / 3, 1) for rifle, revolver and MG, unity for shotgun. Shape the existing recoil once. Adding the trial kick on top of `FpsPlayer.kick` would double recoil.

**Implementation references.** Take the bounded, distance-driven motion and reset pattern from `src/engine/camfeel.ts`. Follow `src/engine/hands.ts` for grip, trigger and cradle poses with elbow targets. Use the fixed lengths, ground constraints and sleep limits of `src/engine/ragdoll.ts`. Follow `src/blight/mode.ts` for lazy ownership and disposal, and `src/blight/post.ts` for quality tiers and one final output pass. Use these as patterns. Avoid cross-mode imports, extra compositors, shadow lights or global input listeners.

In the trial the host owns movement and action clocks. The floor settles at order −200, camera at −100, reload body at −90, impacts and wounds at 5, zombies at 10, weapon rigs at 20 and 30, visibility arbitration at 900 before draw. Use pure functions outside `modules/`. Any future runtime subscriber exports `registerBodycamModule`, handles missing siblings and disposes its own resources. `onShot` and `onReload` are post-acceptance notifications. They cannot reject an input or retroactively change a reload start. Keep unsupported decisions as tested design data until an authorized host integration can consume them.

## Acceptance checks

Run deterministic traces at 30, 60 and 120 Hz with one inserted 75 ms update. Compare equal simulation timestamps. Allow one display frame of sampling error on presentation and ≤1 ms on scheduled events. Disable random variation or share a seed. Review normal and reduced motion, then turn gore and audio off independently.

| Exercise | Pass condition |
| --- | --- |
| Trench crossing and exposure | At settled speed the 21.5 m direct route in the level brief takes 6.52 s walking or 3.26 s sprinting, within 0.05 s. On the step a crouched camera cannot see horizontally over the lip. A standing camera clears it. Aim, fire and return to the same stake within 2 px after recovery. |
| Mechanical cadence | Rifle shots at 0 and 1050 succeed, a press at 1049 fails. Hold a loaded MG over [0, 1100 ms). Exactly 10 reports, 10 cases and 37 rounds left. A single trench shotgun shot spends one shell, traces nine rays and ejects once. |
| Ground contact | Start at phase zero. Walk 3.60 m at settled 1.85, stop against a wall, then turn 90° in 450 ms. Count four contacts, alternating sides. No further foot sounds during the turn. With idle motion off, yaw error <0.5° after 300 ms at rest. Check a turn crossing ±π. |
| Spring and aim | Isolate one pistol kick with idle, bob and shake disabled. At 18 ms expect 78 mrad ±1, at 320 ms zero. A long first frame still shows the crest. Reduced motion peak 12.48 mrad. A second valid shot at 150 ms preserves the first return. No kick on rejected input. |
| Reload | Start with 1 round and again with 0. At 1249 ms the pistol is blocked. At 1250 it holds 12. Cross seat in a single 75 ms step. One sound within 33 ms of visible contact and one dropped magazine. Only the dry pass racks. Interrupt the trench tube after shell two, then swap. No third debit. |
| Occlusion | Place a door at 1 m and a target at 3 m on the centre ray. Closed yields one material strike and no wound. Open yields a flinch on the first rendered hit. Three fresh pistol torso hits give two staggers and a single fall. Repeat on a landing, against a wall and with the partner crossing the beam. |
| Picture and input | Review 844 × 390 and 390 × 844, mouse and touch, both stick sides. Inspect idle, held aim, sprint release, flash, seat and regrip. One gun, two connected wrists, no duplicate brass or added HUD. Repeat with `&skip=pistol`, `&skip=weapon` and `&skip=camera` separately. Exit and re-enter twice without duplicate events. |

For the art review match **pose**, then exposure. On the 603 × 280 grid the top of the slide is near row 133 in c_004 and 187 in c_005. Hold the door jamb steady and look for a 15–24% frame-height descent of the gun relative to the room, followed by a clear upward lane like c_006–007. Check the sweep past a close wall against c_011 and the travel silhouette against c_052. Compare a recorded sequence at normal speed and frame by frame. A still cannot validate bank, recovery or synchronization.

## NEXT_STEPS

Queue in order, trench first. Paths below are new files relative to `src/modes/bodycam-trial/`. Keep the first passes as pure, independently testable helpers and fixtures. Bind to a host only in a separately scoped integration. No duplicate input, renderer or simulation owner.

| Slug | Title | Files | Acceptance test |
| --- | --- | --- | --- |
| `trench-carry-pose` | Sample carried and braced rifle poses | `feel/trenchCarry.ts`, `feel/trenchCarry.test.ts` | Feed a 90° turn at walk. Vertical bob peaks at 28 / 7 mm. Added bank ≤0.10 / 0.02 rad, zero extra lag at full ADS. |
| `trench-bolt-clock` | Map bolt and clip contacts to the host clock | `feel/boltClock.ts`, `feel/boltClock.test.ts` | Cross 472 ms once for ejection. Load 3 or 10 missing rounds. Expect one or two transfers and ready at 1850 or 2650 ms. |
| `trench-feed-cues` | Sample break-open, tube and pan reloads | `feel/trenchFeed.ts`, `feel/trenchFeed.test.ts` | Expect cylinder credit at 1500, pan at 2800 and tube at 701 then 1251. Cancel at 1300. No later shell cue. |
| `trench-burst-response` | Evaluate portable MG shot overlap | `feel/burstResponse.ts`, `feel/burstResponse.test.ts` | Replay 10 due times spaced 110 ms apart. Peak summed kick ≤45 mrad, zero at 1205 ms. One case per event at all three rates. |
| `trial-stance-targets` | Resolve stance, heading and sprint intent | `feel/stanceTargets.ts`, `feel/stanceTargets.test.ts` | Full forward touch reaches 1.85 at 56 px and 3.60 at 84. Reverse stays at 1.30. Crouched aim caps at 0.70. |
| `trial-point-profiles` | Author four asylum handling profiles | `feel/pointProfiles.ts`, `feel/pointProfiles.test.ts` | Verify four capacities, intervals and ADS blend weights against the tables. No FOV shift. Pistol returns at 320 ms, carbine at 245. |
| `trial-reload-contacts` | Derive one visible-hand contact list | `feel/reloadContacts.ts`, `feel/reloadContacts.test.ts` | Sample primary and fallback tracks. Primary seat occurs once at 687.5 dry or 875 partial. A six-shell dry trial load finishes at 2400. |
| `trial-impact-order` | Resolve solid and capsule contacts together | `feel/impactOrder.ts`, `feel/impactOrder.test.ts` | Test door in front, target in front and 1 mm tie. Eight pellets hitting one actor produce one reaction. |
| `trial-motion-replay` | Replay the entrance and gallery turn | `feel/motionReplay.ts`, `feel/motionReplay.test.ts` | Drive the existing camera and footfall helpers through the 3.60 m trace and a 75 ms shot frame. Verify four contacts, bounded yaw error, visible kick and reduced-motion parity of event times. |
