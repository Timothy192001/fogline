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
