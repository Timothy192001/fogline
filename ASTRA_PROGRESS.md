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
