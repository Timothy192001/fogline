# Massive Swarm · Holding and retaking the line

Desktop launch fix · On 607ade4, Hold the line left desktop play paused without mouse capture. In 300 frames all 280 tracked crowd members stayed still and the repeated idle pose rotated several defenders through a full turn. Launch now requests pointer lock in the button gesture and accepts keyboard and canvas input if denied. Paused Swarm preserves the staged pose and the mixer restores temporary breathing offsets.

Run `node tools/swarm-desktop.cjs` and repeat with `BLOCK_LOCK=1` after building Swarm. Both Chromium runs advanced over 250 crowd members, strafed 1.38 m and fired four shots through browser controls. Releasing the mouse paused 12 soldiers for 300 frames with less than .001 radian measured pose drift and clicking resumed the battle. Earlier runs that forced input active did not test launch.

Phase 6 · [Impact and frame checks](SWARM_ART_PLAN.md#phase-6-impact-and-frame-checks). Desktop and touch-emulated runs passed through the second surge and trench jump with 13,328,101 bytes transferred and zero browser errors. The optional `?swarm&bench` overlay reports rolling frame time. Physical phone performance remains unverified.

Phase 5 · [Lighting and MG comparison frames](SWARM_ART_PLAN.md#phase-5-lighting). Both desktop and touch-emulated runs reached the second surge and passed the trench jump with 13,326,889 bytes transferred and zero browser errors. The gun and world light up on the same frame and both go dark after the burst. No physical phone frame rate measured.

Phase 4 · [Jaw and contact checks](SWARM_ART_PLAN.md#animation-checks). MAUL=1 node tools/swarm-phase4.cjs verified the MG rescue on desktop and an uninterrupted grab, bite and pullback in touch emulation. Both runs reached the second surge and cleared the jump, with 13,324,306 transfer bytes and no browser errors. No real-device frame rate measured.

Phase 3 · [Character sculpt and inspection frames](SWARM_ART_PLAN.md#phase-3--close-encounters). All nine WW models updated without adding draws or triangles. Phone-sized Chromium reached the second surge with 13,322,298 bytes transferred and no browser errors. The close-up camera is a test fixture. No physical mobile timing data.

[Visual roadmap and phone comparisons](SWARM_ART_PLAN.md) · Medium and High now batch three existing WW2 meshes within the same total actor budget. Low keeps one. Phone-sized Chromium test reached surge two with 13,320,781 transfer bytes and no browser errors. Physical frame time remains unmeasured.

Direct launch at [Fogline Massive Swarm](https://timothy192001.github.io/fogline/?swarm). The main menu for the other modes remains at the site root.

- The animated loading scene uses original SVG artwork and CSS. It respects reduced motion, has a minimum duration of about six seconds, and waits for character pools, crowd atlases, shaders and a render of the opening formation before the first live frame. The illustrated title skips rendering the hidden 3D battlefield.
- Distant walkers and runners advance their stride by distance traveled. The atlas uses six angles with up to six phases. Nearby zombies counter-rotate the head and shoulders. The belt-fed gun has a stronger rearward impulse with steadier aimed fire. The night palette, muzzle light and firelight on the crowd have changed.
- Each wave spends its existing crowd budget in pushes of up to 1,220 and then 980. After the ranks thin to 24 cards or the 32-second cleanup limit expires, there are 26 seconds of stragglers at 1.25 per second. The HUD counts down to the next push.
- Hold S or pull down to withdraw. During a lull or wave break, hold W or push up to counterattack. The guide runs the communication trench in reverse without climbing the side ladder. Reaching a firing step restores ammunition and defenders there. Release and press forward again for another line. Staying put keeps the current position across waves. Later reserve withdrawals still use timed relocation.
- Surviving riflemen depart at 0.32-second intervals on a push. They follow the trench turns, fire from the openings with their own ammunition and return to their posts. The main crowd enters from 39–58 m beyond the line, with the opening formation already 26–40 m out. New ranks fade in over 1.6 seconds.
- Six short synthetic orders accompany loading, defense, retreat, advance, recapture and the next surge. Nearby walkers and runners supply positional voices. Rifle shots, heavy gunfire and ricochets share the existing audio budget.
- Jump landings clear shallow edge overlaps locally. Auto-climb in Swarm requires facing the ladder exit. Run tools/swarm-trench.cjs with Playwright after build:swarm for the five jump routes and ten controlled crowd hits. The harness checks standing, falling and settled instance counts and saves frames under shots/.
- Two riflemen guard the approach beyond the sandbags. Attackers can grab them before the withdrawal. Shoot or stun the attacker within 2.1 seconds of contact to save the rifleman. A nearby second zombie can join after a fatal bite. A grapple can continue across a retreat.
- Full actors handle close combat. An additional 32/54/108 animated 3D figures on Low/Medium/High share the far mesh and vertex poses out to 40 m. Other enemies use the existing crowd atlas. A spent skeleton leaves a lightweight body when recycled. Up to 144 bodies persist, prioritizing player kills for up to 32 seconds. A penetrating bullet tests the scenery once per ray.
- Direct Swarm Auto starts at Medium with a pixel budget. High remains selectable. Swarm uses static field props from launch, avoiding a delayed scenery bake during combat. Keep the first rank and full shambler pool in staging.
- Run npm run check, npm test, npm run build:swarm, npm run test:swarm -- --packed and the full Pages build. The browser harness in tools/swarm-phase4.cjs checks staging, retreat, recapture and the following surge. Browser checks use simulated touch and a fixed simulation step. They cannot establish physical phone frame rate or sustained GPU memory use.

---

# Phase 4 · The withdrawal to Trench 2

Local branch `astra-cod-overhaul`. No push or deployment.

- `cecbfea` starts the player between firing riflemen, with a 280-strong opening rank and accelerating reinforcements. Net breaches trigger a whistle, flare, smoke, order and squad withdrawal. Hold S or pull the left stick down to follow the zigzag while looking and firing independently. Steer manually to leave the guide. Reach the second firing step to restore reserve ammo and receive first aid. Wire, sandbags, mounted guns and arriving allies defend the cut. The second line gets 38 seconds to regroup before it can fall. Getting cut off loses the battle. Later reserve lines retain their previous timed relocation.
- `8d6fc2c` returns the men to their idle stance and prevents holding back through arrival from carrying the player off the step. The browser check deliberately holds the input for another 22 ticks. Signal quest pickups are available during breaks to keep withdrawal prompts clear.
- `5032a42` saves the [front](shots/astra-phase4-desktop.png), [order](shots/astra-phase4-order-desktop.png), [rear](shots/astra-phase4-retreat-desktop.png), [phone](shots/astra-phase4-phone.png), [phone order](shots/astra-phase4-order-phone.png), [phone rear](shots/astra-phase4-retreat-phone.png) and both JSON traces. Three requested copies are in /workspace/fogline-cod/.

## Verification

`npm run check`, `npm test` (140/140 test files), `npm run build:swarm` and `npm run test:swarm -- --packed` passed. The standalone directory is 14,767,644 bytes including music. Both cold Chrome contexts transferred 13,251,018 bytes each (13,209,318 encoded body bytes). Zero HTTP, page or console errors.

| Chrome | Front cards + full zombies | Fast cards | Breach time | Rear cards | Squad at rear checkpoint | Draw calls front / order / rear |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Desktop 1280×720 | 341 + 22 | 36 | 15.1 s | 689 | 9 of 12 alive arrived | 415 / 217 / 310 |
| Touch 844×390 | 354 + 12 | 36 | 14.4 s | 691 | 6 of 7 alive arrived | 272 / 203 / 266 |

Run `node tools/swarm-phase4.cjs` with Playwright on NODE_PATH and CHROME pointing to the executable. Both tests fire 27 rounds, wait for the pressure-driven order, then use S or canvas touch events to move from z=0.59 to z=39.86. No position, damage or phase overrides. The harness forces live input and runs the real frame loop at fixed 1/30 s steps, rendering checkpoints in SwiftShader. Counts include simulated field members outside the camera and fading casualties. Draw calls are checkpoint samples. Physical phone FPS, desktop GPU FPS and long-session memory stability remain unmeasured.

In early captures a downed player needed rescue, nearby cards filled the rear camera and returning soldiers doubled back. The revised hit window, wire crossing rules and arrival checks addressed these. The front now shows tracer fire and distinct walkers and runners. Rear ranks still read as repeated silhouettes, soldiers can overlap while spreading out, and the muzzle flash briefly washes out nearby cloth. The wire counts attackers reaching the support perimeter as breaches. Rear defense uses crowd cards and line pressure rather than individually skinned melee attackers.

# Phase 3 follow-up · Both sides of the grip

Local work on `astra-cod-overhaul`. The screenshot paths shared with earlier sections now show this revision.

- `45635d2` replaces overlapping palm pads with continuous lofted palms and reshapes the ten existing swept finger meshes. Both poses now have smooth normals across the UV seam. The leather shader places stitches toward the sides and varies crease relief, reinforcement, occlusion and roughness across the knuckles. This is the procedural option. Each digit is continuous, with separate palm and digit surfaces. The existing hand targets, trigger and release morphs drive the grips.
- `dcfe896` adds profiled brass cases, rims, extractor grooves, curved copper tips, darker connecting links and a grooved receiver plate. The hip pose shows more of the pistol grip.
- `a9d65b7` captures the [support fingers and trigger hand](shots/astra-phase3-hands-closeup.png) and the [feed side](shots/astra-phase3-feed.png) with two temporary cameras using live game materials. Set VIEWPORT to desktop or phone to run either check separately.
- Reviewed the original reverse view and two rounds of close studies. Initial finger roots looked disconnected and the center stripes read as cuts. The first revision brought fingers together, but the back of the trigger hand was too thick and the belt links left a gap at the bend. The next revision narrowed the palm, curled the fingers further and connected each link. In gameplay the fore-end hides most support fingers. The reverse capture shows all four and the trigger finger. The steel picks up a strong amber reflection on that side. The fingertips and thumb transition are still more regular and less compressed than the real gameplay references.
- `npm run check`, `npm test` (139/139 files), `npm run build:swarm` and `npm run test:swarm -- --packed` passed. The packed viewmodel uses 38,488 visible triangles. The standalone build totals 14,760,965 bytes including delayed music. The Vite entry chunk warning remains.

| Chrome viewport | Transfer bytes | Encoded body bytes | Shots | Frames | FPS | p95 ms | Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Desktop 1280×720](shots/astra-desktop.png) · [data](shots/astra-desktop.json) | 13,248,154 | 13,206,454 | 4 | 7 | 0.69 | 2881.2 | 0 |
| [Landscape 844×390](shots/astra-phone.png) · [data](shots/astra-phone.json) | 13,248,154 | 13,206,454 | 12 | 23 | 2.24 | 1005.4 | 0 |

Separate fresh Chrome contexts on Vite preview through first contact and ten seconds of held fire. The interrupted phone process was rerun. Both breach checks passed on both viewports. SwiftShader CPU rendering does not establish physical GPU performance. The phone capture still has a crouch control over part of the wrist. All three requested PNG copies were compared byte-for-byte.

---

# Phase 3 · Hand and weapon study

Local to `astra-cod-overhaul`. Gameplay revision `ec9eec8`, verification tools `3659b30`. Phase 1 and 2 measurements below are historical. The shared screenshot paths now show Phase 3.

- `7b5e6af` adds ten swept glove meshes shaped through knuckle, joint and fingertip positions. The support fingers release the fore-end with the belt change. The index flexes on firing. The other gripping fingers stay curled around the walnut grip. These are procedural joint poses with morph targets, without a new skeletal rig. The existing overlay and hand target animations still drive the gun and wrists.
- `ec9eec8` adds a cutout cooling jacket over a recessed barrel, wrist folds, shaped sacks, smoke variation, facial mottling, cloth wear and puddle contrast.
- `3659b30` checks finite vertices for both poses of each digit, trigger pull and recovery, hand release and regrip. It adds a [close-up](shots/astra-phase3-hands-closeup.png) from a temporary side camera in the live game. This is a diagnostic angle, outside the usual gameplay camera. No reference pixels or external assets were used.
- `npm run check`, `npm test` (139/139 files), `npm run build:swarm` and `npm run test:swarm -- --packed` passed. Vite still warns about the large entry chunk. The packed .50 and arms are 41,112 visible triangles, up from 28,192. The standalone build is 14,757,836 bytes including the deferred music.

## Visual review and measurements

Chrome detail studies isolated the grips before the full runs. The first pass exposed a hard split down the thumb and weak contact at its base. Averaging the wrap normals, adding webbing, tightening the grip and concentrating profile rings near the tip improved that silhouette. The next pass showed raised rectangular barrel vents and overly bright stitches. Replaced those vents with shader cutouts and toned down the thread. The camera on the pistol-grip side mostly shows the support thumb because the remaining fingers curl around the opposite face of the fore-end.

| Capture | Transfer B | Body B | FPS | Frames | p95 ms | Shots | Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Desktop](shots/astra-desktop.png) · [log](shots/astra-desktop.json) | 13,246,887 | 13,205,187 | 0.47 | 6 | 3784.2 | 3 | 0 |
| [Landscape](shots/astra-phone.png) · [log](shots/astra-phone.json) | 13,246,887 | 13,205,187 | 1.99 | 20 | 2402 | 9 | 0 |

Fresh Chrome contexts at 1280×720 and 844×390, Vite preview, measured through first contact and at least ten seconds holding fire. Both gates cleared in both tests. The combined process stopped after the phone test, so desktop ran separately on the same build. These small CPU SwiftShader samples cannot establish hardware frame rates. Physical multitouch and sustained combat still need hardware validation.

The side view shows the trigger contact, finger seams and individual links. The fingers are still more uniform than in the photographic references, with simplified thumb webbing and joint compression. The normal hip view hides part of the grip and the phone controls overlap it. The game remains more stylized than the references, particularly the undead faces, geometric walls and sprite fire. All three PNGs were copied and compared byte-for-byte with their requested astra_phase3 destinations.

---

# Phase 2 · Ruined compound and first-person .50

Local branch `astra-cod-overhaul`, gameplay revision `abd7915`. Nothing pushed or deployed. The Phase 1 notes below are historical. The files under `shots/astra-*` now show Phase 2.

| Commit | Changes |
| --- | --- |
| eb154aa | Replace the pan gun conversion with a separate .50 receiver, feed cover, vented shroud detailing, walnut, two iron sights and 16 linked rounds. Shape both gloves around the grips. Generate 512² colour, normal and packed occlusion, roughness and metalness maps and a half-float night panorama for Three's PMREM. |
| 11a05c5 | Add a roughly 24 × 32 m yard, open-ended blockhouse, two 1.6 m breaches, wire, side gaps, cover and a timber return from the communication trench. Add collision to both crowd cards and near attackers. Add wet ground, warmer practicals, embers, smoke and drifting mist. |
| 6f44989 | Add spalling, rubble, cloth sheen, a trigger guard, collision tests and a browser ray test. |
| abd7915 | Correct rubble placement, expose wrist hardware, add stitching and steel scratches and generate tapered flame textures. |

## Verification

- `npm run check`, `npm test` (139/139 files), `npm run build:swarm` and `npm run test:swarm -- --packed` passed. Vite warns about the large entry chunk. Visible .50 and arm geometry totals 28,192 triangles.
- Standalone build totals 14,753,423 bytes including 452,925 bytes of deferred music. Procedural maps reduce transfer at the cost of client-side generation and GPU memory. No downloaded art or KTX2 runtime added.
- The existing 64/22/14 front, flank and rear split governs the near spawn queue when support is open. Flanks now start opposite the yard gaps. The separate distant mass continues advancing on the defensive lines. The new rear return links the original zigzag to a ladder and protected above-ground passage. It reuses the existing trench cut. Navigation uses local collision sliding, so groups can still bunch at corners.
- Unit tests cover a walker with 0.3 m radius, cleared gates, repeated damage and an approaching agent sliding around a wall. Chrome opens each gate with five ray hits after collecting network and firing samples.

| Fresh Chrome session | Transfer | Encoded bodies | Frames | FPS | p95 ms | Shots | Errors | Gates cleared |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Desktop 1280×720](shots/astra-desktop.png) · [log](shots/astra-desktop.json) | 13,245,084 B | 13,203,384 B | 5 | 0.47 | 4744.9 | 3 | 0 | 2/2 |
| [Landscape 844×390](shots/astra-phone.png) · [log](shots/astra-phone.json) | 13,245,084 B | 13,203,384 B | 16 | 1.53 | 2489.7 | 8 | 0 | 2/2 |

Measured with tools/swarm-browser.cjs over Vite preview, DPR 1, empty browser contexts, first contact plus at least ten seconds holding fire. Transfer includes Chrome's header estimate. Desktop ran separately after the combined process stopped. Both reported first person and full carry speed. These small CPU SwiftShader samples do not verify 60/30 FPS, sustained-wave navigation, full rear traversal or physical touch handling.

## Visual audit

Compared both captures to the supplied close-up and compound references. The initial probe blew out the shroud and cartridges and the weapon obscured the approach. Lowering the weapon, reducing probe intensity and darkening the cloth and brass restored the sight line and improved contrast. A second pass exposed pale walls and gaps below sacks. Added chipped concrete, rubble and darker timber, lowered the sacks and replaced soft flame blobs with tapered tongues. Final frames show both gloves, the cuff buckle, linked belt, reflected fire and zombies through low haze. AIM still overlays the drum on the landscape capture. The grips move as shaped units with their hand targets. Fingers do not articulate individually on this gun. Repeated sack shapes, simplified hands, vent insets and undead faces remain less realistic than the reference. Verify reload, ADS and close melee in motion on hardware.

---

# Massive Swarm overhaul · 17 December 2026

Work is local to `astra-cod-overhaul` from `cef8e35`. All six original patches are committed in order. No push or deployment. See [astra_plan.md](astra_plan.md) for the design, targets and Phase 2 layout.

## Changes

| Commit | Work |
| --- | --- |
| cf2a54e | 01-plan · Design and acceptance criteria |
| 4291495 | 02-roster · Gate body loads, reuse the squad soldier and WW dead, skip the overlay rifleman, delay music until wave two |
| 002d86d | 03-first-person · Default Swarm to first person with local T toggle, glove and sleeve finishes, .50 side feed, sights, rim light and H inspect. Keep IK, recoil, reload, melee and swap |
| 9994d80 | 04-controls · Acceleration, braking, strafe lean, bob, sprint interruption, 3.8 m/s walk and 4 m/s slide threshold. Touch dead zone, flick response and optional ADS auto-fire |
| f6d643f | 05-dead · Four near attackers drawn from wave quota, scaled crowd buffers, socket highlights, wet blood, head impulse and fewer particles |
| 5748723 | 06-package-and-verify · Standalone build, compact audio, two field kits, offline smoke tests |
| e7623af | Measure HTTP transfers and firing in Chrome |
| 5fbb8f1 | Move first contact ahead of the parapet. Add a boarded post with collision, lamp and burning drum. Adjust landscape controls and coaching |
| 822ecb2 | Restore full speed with issued gear, raise faces, lead with a helmeted soldier, darken gloves and ammo, add rubble, wet reflections and cooler dense fog |

## Verification at 822ecb2

- `npm run check`, `npm test` (138/138 files), `npm run build` and `npm run build:swarm` passed. Vite warns about the large index chunk.
- `npm run test:swarm -- --packed` passed on the packed roster, animation clips, wave count, simulated landscape input, firing and view preferences. The visible .50 and arms total 14,476 triangles.
- Standalone `dist-swarm` totals 14,739,728 bytes including the 452,925-byte delayed score. The full multi-game build still includes the other games. Screenshots and measurement logs are outside both builds.
- Run `node tools/swarm-browser.cjs` with Playwright available and CHROME pointing to Chrome. Vite preview serves the standalone build over loopback. Each viewport starts with a fresh browser context at DPR 1. Capture first contact with the HUD, then hold fire through the game input for at least ten seconds. Chrome Resource Timing includes the navigation and same-origin resources through that firing sample. Transfer includes Chrome's estimated header allowance. MB is decimal. This does not measure later waves or hosting latency.

| Capture and raw timings | Transfer | Encoded bodies | Frames | FPS | p95 frame | Shots | Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Desktop 1280×720](shots/astra-desktop.png) · [JSON](shots/astra-desktop.json) | 13,238,875 B | 13,197,175 B | 8 | 0.78 | 2,639.5 ms | 4 | 0 |
| [Landscape touch 844×390](shots/astra-phone.png) · [JSON](shots/astra-phone.json) | 13,238,875 B | 13,197,175 B | 24 | 2.35 | 887.6 ms | 11 | 0 |

Both cold sessions recorded 139 timing entries, first person active, full carry speed and no page, console or HTTP errors. Desktop was rerun separately after the combined process stopped. The first-contact transfer is about 67% below the supplied 40.3 MB session baseline. The original measurement window and server compression may differ.

## Visual review and limits

Compared with the old shoulder view, the player now sees approaching faces and wet ground immediately. In the initial first-person pass the sandbag wall still obscured the lane. Moving the patrol forward opened the foreground, and raising the gaze made the nearest helmeted zombie's eyes visible. The boarded post and fire put warm light on the right against blue fog as in the reference. Landscape controls leave the reticle and nearest attacker clear, though AIM overlaps the barrel. The weapon remains Swarm's belt-fed .50 to preserve gameplay. Its receiver hides more of the trigger hand than the reference rifle. Gloves, uniforms, flame shapes and masonry remain visibly simpler than the reference. The HUD is enabled for gameplay review.

- Chrome used CPU SwiftShader on both viewports. The small samples are too slow to verify 60 FPS desktop or 30 FPS mobile. Profile sustained combat on real GPUs and test simultaneous thumb gestures, reload and slide on a physical phone before sign-off.
- The three WW bodies reuse compatible rigs with embedded clips. Consolidating those clips and converting materials to KTX2 remain open. The firing post covers the opening lane only. The rest of the Phase 2 compound remains planned.
