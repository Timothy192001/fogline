# Fogline · The firing step after rain

The target image is the instant a rifleman is grabbed three metres beyond the sandbags. In landscape on a phone you should see which arm has him, where to aim, and the fire reflected in the wet receiver below. Keep the storm sky cold, the living in warm khaki, the dead in faded slate and earth. Give the brightest small highlights to faces and moving metal.

## Production order

1. **Establish a repeatable comparison.** Use the 844 × 390 trench test and a live grapple, both with the HUD. Capture the front rank, first hit, settled bodies and fallback order. Save a daylight check too. Compare at actual phone size before zooming in.
2. **Break up the repeating ranks.** Use the existing helmet, torn chest and missing sleeve variants in the middle distance. Share the actor budget, vary wool dye, and anchor the sky and warm side light in world space. Keep one mesh set on Low. Check that the same variant survives a hit, turn and fall. Keep the fallback order above the sightline.
3. **Finish one face and one ally first.** Work on the close mesh at 2–5 m. Sculpt brow, cheek planes, lip and jaw, bake detail into existing normal maps, then paint thin, irregular colour layers around sockets, lips and ears. Use roughness to separate wet eyes, dry skin and rain-soaked cloth. Recheck at 8 m, then carry the distinguishing shapes and values through the lower-detail meshes and distant sprites. Check for sudden colour changes when the full actor takes over.
4. **Give bodies weight.** Author a knee-first fall and a lateral collapse alongside the current backwards fall. Vary which shoulder leads. Match the hand to the victim's upper arm, follow the chest as the victim drops and release immediately on a rescue. Test from both sides of the barricade. Make the silhouette of a fallen body match when the game switches to a cheaper representation.
5. **Light the whole trench together.** Match the close models, ranks, gun, gloves and sandbags to the same sky direction. Localize orange spill to the actual barrel and bunker positions. Keep cloth matte, expose rubbed steel on receiver corners and let brass catch short glints. Check that a muzzle flash reveals the attacker without hiding the sights. Keep the flare readable in daylight.
6. **Verify on hardware before release.** Repeat cold start, one dense push, rescue, retreat and recapture on desktop and a physical phone. Compare frame times and memory over a second push. Target a 33 ms frame budget on the test phone. Record the device and sustained results. Keep cold transfer below 20 MB. Reduce distant shading and variant batches first if frame times regress.

## Technique references

- [FlippedNormals · How to Paint Realistic Skin in Substance Painter](https://www.youtube.com/watch?v=jrDHqY96beY&t=244s) covers building subtle colour variation with thin layers and masks. Start with broad facial colour regions that survive a phone-sized image.
- [Ryan King Art · Texture Bake High Poly Details to a Low Poly Mesh](https://www.youtube.com/watch?v=Zxl38NpPWdo&t=114s) demonstrates transferring sculpted detail to a UV-mapped low-poly model. Reserve actual geometry for features that change the silhouette.

These are art production references. Fogline runs Three.js in the browser. Keep source sculpts offline and ship only optimized meshes and maps.

## Phone-size comparison

Same camera and terrain in a controlled two-rank test. The old fixture forced one model and one height. The new fixture cycles through the available models and heights to expose any missing animation batches. The live game chooses its own mix. Individual strides and lighting may differ between runs.

**Earlier build**

![Earlier controlled lineup](shots/astra-art-before.png)

**First pass**

![Three variant batches in the same scene](shots/astra-art-ranks.png)

The shapes and uniforms now differ. The shoulder poses and final falls still repeat. The next close-up should also show the ally gripping a rifle. The isolated test freezes the squad before the weapons are posed, so use live gameplay to evaluate that grip.

**Live retreat order in the browser test**

![The withdrawal cue above the sightline](shots/astra-art-order.png)

The order now leaves the sight clear. On the left two attackers overlap and a body intersects the bags. Add local spacing near the wire and test body contact with the parapet before spending more on small surface details.

## Phase 3 · Close encounters

The helmeted soldier was the first study. A bind-pose sculpt now changes the cheeks, brow, temples and jaw on all three models at each level of detail. The full meshes part the lips using their UV seams. The simplified meshes ease the jaw down as a single shape. The three bites differ in opening and direction. The rig, texture sets and triangle counts are unchanged.

The full characters use the measured eye and brow positions, a damp lip, uneven skin colour, clouded irises and a small highlight which goes out on death. The helmet uses a weathered steel finish. The animated ranks and distant sprites inherit the revised geometry and keep cheaper shading. The jaw is posed, with no independent bite animation yet.

To reproduce the models, keep the original GLBs from commit f5c283b in a separate folder and run `node tools/ww-zombies/sculpt.mjs /path/to/originals` once from the repository root. Check them with `node --experimental-strip-types tools/ww-zombies/check.mjs`. After a Swarm build, run `VIEWPORT=phone node tools/swarm-portrait.cjs` with Playwright and Chromium available. This is a close camera inspection using live pooled characters and the battlefield lights. It excludes the HUD and weapon.

### Battlefield camera comparison

The same character in two runs. The walking pose and light can shift slightly.

![Helmeted zombie before the sculpt](shots/swarm-face-before.png)

![Helmeted zombie after the sculpt](shots/phone-zombie_ww_a-front.png)

![Three-quarter view of the new sculpt](shots/phone-zombie_ww_a-side.png)

![Second character with the wider jaw](shots/phone-zombie_ww_b-front.png)

![Third character with a narrower opening](shots/phone-zombie_ww_c-front.png)

## Phase 4 · The grab and the rescue

The closer WW bodies now bend forward over a missed step, brace with one arm and slow briefly. A regular melee swing pushes the upper body forward into the strike. The middle ranks get an offset shoulder dip on the existing instanced draw. The distant crowd keeps its atlas.

A forward rifleman can be caught by an existing wave attacker. During the last stride the runner uses the lunge clip. The soldier leans away, the attacker braces both hands, and the lower jaw opens before the first bite. Shooting or stunning the attacker within 2.1 seconds of contact can still save the soldier. On a fatal bite, the attacker follows the falling chest into a crouch and alternates contact and pullback. A second nearby attacker can join from the flank. The sequence ends at 6.5 seconds or when interrupted.

The jaw rotates in the vertex shader before skeletal animation. The grip solver runs only on the one active grapple, using at most two attackers. The melee animation preserves the original AI position, reach and damage timing. The pose targets the uniform around the chest bone and the feet on the local ground plane. Hands, knees and equipment may still intersect on uneven ground.

Run `MAUL=1 node tools/swarm-phase4.cjs` with the same Chromium and Playwright setup as the retreat check. The desktop run uses the machine gun to rescue the soldier. The touch run stops for inspection frames using a close test camera and measures the mouth landmark against the chest. The normal player camera remains under player control.

### Animation checks

The jaw study holds the pose and lighting fixed. Both frames use the helmeted soldier from the game.

| Closed | Open |
| --- | --- |
| ![Jaw closed](shots/swarm-jaw-closed.png) | ![Jaw open](shots/swarm-jaw-open.png) |

These captures show the uninterrupted touch run from a close test camera.

| Grab | Windup |
| --- | --- |
| ![Rifleman trying to push away the attacker](shots/maul-grab.png) | ![Attacker lunges toward the shoulder](shots/maul-windup.png) |
| **Bite** | **Pullback** |
| ![Kneeling attacker at the collar](shots/maul-bite.png) | ![Attacker lifts its head](shots/maul-lift.png) |

## Phase 5 lighting

Moonlight now crosses the firing step from the left. The sky, weapon and instanced uniforms share that direction. The bunker and boards cast shadows across wet ground. Firelight catches the lower clouds, broken poles and sagging wire frame the approach, and the burning drums light nearby fighters.

The MG flash lights the gun and trench together, even when a frame takes longer than the flash. The smoke outlasts the flame. Allied rifles use the existing point batch. The tighter shadow area uses the same map resolution and the new effects need no extra texture downloads.

| MG ignition | After the shot |
| --- | --- |
| ![MG lighting the sandbags and adjacent soldiers](shots/storm-ignition-phone.png) | ![Same firing step after the smoke clears](shots/storm-rest-phone.png) |
| **Forward line overrun** | **Rear firing step** |
| ![Squad withdrawing under moonlight](shots/storm-order-phone.png) | ![Fire and wet ground at trench two](shots/storm-retreat-phone.png) |

Run `LIGHT=1 node tools/swarm-phase4.cjs` after `npm run build:swarm` with Playwright and Chromium available. The test checks the flash, both light intensities, shadow casters and sky alignment, then advances through the retreat and counterattack. It renders checkpoints at fixed simulation steps and does not measure device frame rate.

## Phase 6 impact and frame checks

Impact dust starts as a directional spray and spreads into rotating mist. Glancing shots leave elongated marks. Timber and dirt break into irregular fragments. Hot metal fragments travel along the reflected shot, bounce and fade toward red. These effects use the existing instanced pools. Distant uniforms pick up cool light at shoulder height and darker shading around the boots.

On Swarm Auto, sustained rates below 36 FPS first reduce the number of animated rank models from 54 to 40. The other figures still advance and take hits using the existing crowd sprites. At a steady 30 FPS moon shadows stay enabled. Sustained rates below 29 FPS allow Low quality. Recovery requires sustained headroom to avoid flickering between levels.

For a device check, open `?swarm&bench` in landscape. The overlay shows rolling FPS, mean frame interval and quality. Compare the opening push and the second surge against the 33 ms target. Use `?swarm` for the normal HUD. The reading uses elapsed frame time before the simulation step is capped. It stays on the device.

For the repeatable browser run use `BENCH=1 MAUL=1 node tools/swarm-phase4.cjs` after building Swarm, with Playwright and Chromium available. The test renders checkpoints with the simulation set to 30 Hz. Values on these screenshots are simulated. Actual sustained phone frame time, memory use and thermal behaviour still need a hardware run.

Both cold Chromium runs completed the breach, retreat, recapture and second surge. The desktop rescue succeeded. On touch the bite reached the uniform but the head partially intersected the torso at maximum contact. Check the shoulder offset and the victim's pose together in the next animation pass.

| Chromium checkpoint | Field count | Instanced rank models | Textures | Geometries | JS heap (MB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Touch opening | 358 | 40 | 212 | 274 | 181 |
| Touch second push | 288 | 40 | 236 | 322 | 160 |
| Desktop opening | 354 | 40 | 219 | 264 | 151 |
| Desktop second push | 294 | 40 | 260 | 332 | 163 |

These are snapshots. Renderer resource counts rose across the two pushes. Check longer sessions for a plateau before drawing conclusions about long-term memory use. JS heap excludes GPU memory.
