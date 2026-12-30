# Fogline • Level design

**Pillar 0 | Blockout brief for first-person play | Trench first**

In the trench the player can see the farm before they can see a safe way there. In the asylum they can see the way out before they can see what is above it. Give each decision a landmark, a place to stop with a loaded weapon and a second angle that costs a turn.

| Slice | Player's job | First blind run target | Decisive choice |
| --- | --- | --- | --- |
| WW1 • The cut line | Patch the forward line, cross the wire, send a signal from the farm. | 2½–4 min | Follow the cable through a short exposed hollow or leave it for three deep shell holes. |
| Asylum • Night circuit | Start the hall generator, close the ward and gallery circuits, reach the courtyard gate. | 4–6 min | Clear the desk from below or climb first and leave a blind return past it. |

These are proposals for a playable greybox. Times include looking, fighting and handling objectives. The reference supplies composition and motion cues. All dimensions, encounter counts and target times below are design values unless tied to code.

## References

Use `MASTER_PLAN.md` pillars 1–9, the exposure checks in `CREATIVE_BIBLE.md` and stance table in `GAME_FEEL_SPEC.md`. Study the 1206 × 560 gameplay band at source y = 1030. The local crops are half size. Exclude phone controls and overlays. The clip shows an interior. The trench takes its changes in visibility from that interior.

| Frame in `reference/` | Spatial cue | Blockout consequence |
| --- | --- | --- |
| `crop/c_004.jpg` | Bright faces left of the pistol, isolated shade on the right, dark middle distance. | Separate the first moving shoulder from the steady lamp by at least a quarter frame at the staging mark. |
| `frames/f_006.jpg` → `crop/c_007.jpg` | The beam climbs above the wrists. After the fall the rail and underside still describe the height. | Leave a clear upward diagonal across reception. Test both ends of a fall at the rail. |
| `crop/c_025.jpg` | A rigid figure outside the brightest patch reads briefly as a person. | Place a still object one sweep before an active opening. Let a second light resolve it. |
| `crop/c_033.jpg` | White gate in a pool of dark wall, second beam low to the left. | Separate the partner's check from the player's long axis. Preserve gaps between bars and wire. |
| `crop/c_052.jpg` | Broad floor, desk at left, narrow supports and deep dark arches at right. | The walk back past a known desk should reveal a new route behind it. Give polished wear a direction. |

**Reading the plans.** Metres, Y up, north = −Z, east = +X. Pairs are (x,z) on the named floor. Triples are (x,y,z). Lines join successive points and work in reverse. Distances use plan length. Draw the caps at corners before subtracting walls. Reserve widths after trim, rails and collision. Dimensions take precedence over the diagrams.

## Trench blockout

### From support line to farm

Use the west patrol lane of `src/game/map.ts` as the origin for height and the front line. Preserve the WW1 game's movement, aiming, HUD options, economy and existing map. Prototype this sector as independent data under the trial directory. Its extra west trench, traverses, ramp, authored craters and mission are specific to this slice. The live WW1 line spans x = −100…100. Limit the rehearsal to x = −45…10 and z = −69…52. Close unused trench ends with visible slumps and bound the field with a flooded cut and collapsed spoil banks. Continue silhouettes beyond them.

```text
                       N  −Z
 −66   ┌── signal ──┬── hearth ─┬─ barn ─┐
 −55   └────────────┴───────────┴─ door ─┘
 −49           D3 ──────────────── join
 −44        D2                       │
 −39           ╲                 shallow
 −34             D1                ╱
 −28                 ╲── fork ────╯
 −22   ══════════════════  ══════════════════  wire
 −13   ═══════════════════  ═════════════════
  −7   ══════════════════  ══════════════════
   0                     ramp ─┬────┬──┐   ┌── east
   5                        relay   │  └───┘    │
                                    west        │
  40                             └─────┬────────┘
  48                                  HQ
```

| Piece | Centreline or inside faces | Construction and read |
| --- | --- | --- |
| HQ dugout | x −16.5…−7.5, z 44.5…50.5. Start (−12,48) facing north. | Floor −3.40, ceiling −1.20. Keep the central 2 m clear. Telephone on west shelf, dead cable through doorway. Stair at x −12, width 1.40, rises 1.74 over z 44.5→40.75. Use the continuous walking plane of `src/game/rules/dugout.ts`. |
| Support | (−16,40) → (−12,40) → (2,40) | 1.80 wide. Split beside a broken drum. Cable runs west. A white cloth tied beneath the east lintel marks the route past a friendly sentry. |
| West communication trench | (−16,40) → (−16,30) → (−10,30) → (−10,21) → (−16,21) → (−16,12) → (−10,12) → (−10,3) | 1.50 clear. Faster, with a blind crossing at the forward junction. Widen to 2.40 for the last 2 m before each transverse run. Prop a coat at (−16.85,13.5). |
| East communication trench | (2,40) → (2,27) → (7,27) → (7,18) → (1,18) → (1,9) → (6,9) → (6,0) | Follow `NET.comm` in `src/game/rules/trenchnet.ts` to the fire line. 1.50 clear, dry boards. Recess a sentry 0.9 m into the east face at (7,21). He looks toward the next turn. One quiet approach for players who listen. |
| Fire trench | (6,0) → (−2,0) → (−2,3) → (−10,3) → (−10,0) → (−17,0) → (−21,0) | 2.00 wide. Keep both earth returns full height. Duckboards y −1.66, parapet +0.42. Step along x −16…−12, z −1…−0.45 at y −0.98. Ease onto it at either end. A standing eye rises from −0.04 to +0.64. |
| Relay dugout | South spur (−17,0) → (−17,5). Room x −19…−15, z 3…7. | 1.60 throat, flat boards at −1.66, roof underside +0.64 under a mound. Shelf on west wall. Leave the north opening visible from the switch. Partner holds outside the throat. |
| Exit | (−21,0) → (−21,−5) | 2.00 clear cut through the parapet, flush ramp up 1.66 over 5. Keep both lips solid outside the cut. The player can reverse downhill under pressure. |

### No man's land, wire and shell craters

Use three 1.70-deep belts centred at z −7, −13 and −22. Cut 3.60-wide gaps centred at x −21, −20 and −22 respectively. Carry the cut through stakes, loose ends and collision. Lay two pale boards at each near lip, one broken at the middle belt. Following their centres leads to the fork. Borrow the sag, 0.42 m coil radius and 2.6 m post rhythm of `src/game/wire.ts`. Wire rattles and slows a crossing outside the gap. Preserve sight and shots through strands. Never count wire as hard cover.

| Route | Chain from the third gap to the barn | Cost and exposure |
| --- | --- | --- |
| Direct | (−22,−22) → fork (−22,−28) → shallow (−21,−39) → join (−24,−49) → (−24,−55) | The cable stays visible. About 21.5 m from fork to join, 6.5 s walking or 3.3 s sprinting. The middle depression hides a prone player. Standing and crouching expose the head. |
| West | Fork → D1 (−32,−34) → D2 (−35,−44) → D3 (−31,−50) → join | 36.4 m, about 4.5 s extra on foot. Deep bowls give three chances to stop. At D2 the barn disappears behind the rim. A split stump on D3's west edge restores the bearing. |

Carve circular bowls into a locally flat y = 0 field. Use (outer radius, depth, north rim rise) of (4,0.95,0.45) at fork and join, (3,0.72,0.18) at shallow and (3.5,1.00,0.50) at D1–D3. Keep a flat 0.75 m radius centre. Rise linearly to grade at radius R−0.95. Raise the lip to its crest at R−0.45 and taper back by R. Leave two 1.6 m clear paths across each lip along the route tangents, suppressing the raised part there. At the D2 crest offset the D3 exit strip 0.45 m to the left of travel. This keeps the route centre inside the cut and a raised shoulder on the barn bearing. Keep the last 1.5 m to the door level. Seed small pits only outside the crossing strips. Use one sampled height for mud, boots and falling bodies. Test protection with rays after cutting the paths.

### Objectives and return

1. **Patch the line.** Stand at (−17,5) facing the west shelf for 1.5 s within 1.2 m of the jack. A needle lifts and the receiver starts tapping. The cable leads left at the junction when facing north. The ramp remains open even if the player misses the room. A dead receiver at the farm gives a return cue.
2. **Send from the farm.** Reuse the dimensions of `src/game/rules/ruin.ts`. Inside x −42…−20, z −66…−55, enter the 2.6 m door at x −24. Turn west at (−24,−59), cross the x −28 partition at z −59, then (−31,−59) → (−31,−60.6) → (−34,−60.6) → (−39,−60.6). Both inner gaps are at least 2 m. Keep a 2.0 m high wall around each opening. The receiver faces east from x −40. Hold the signal for 2 s. An answering pair of clicks and a raised mechanical flag confirm completion. End the slice here.
3. **Handle interruptions.** Use the host interaction binding. Release, loss of facing beyond 45°, stepping out or going down cancels the current hold. Keep completed work. Save the last safe position at HQ, then relay, then just inside the cleared barn. Choose a clear fallback farther back if occupied. Retry clears all three. No objective depends on a kill count, a paid unlock or a living ally.

## Asylum expansion

### Entry and measured connections

On this branch `index.ts` starts the feet at (0,0,0). `asylum.ts` draws walls at x ±2.25 and a 3.5 m ceiling. `FOOTPRINT` stops at x ±1.68 and z −7.2…4.2. A sight through the open leaves at −8 reaches a tipped bed around −10.3 and a second pair at −19. **Opening the wing requires both a new walk surface and a new door and bed arrangement.** Widening the clamp alone strands the camera inside the scenery.

Use the incoming connection plan as the dimensional reference. These are separate design dependencies, absent from this checkout. Read `asylumLayout.ts` and `arsenal/asylumConnect/{plan,returnStair}.ts` at `f54b06e`, west wards `aed447c`, upper ward `d48d614`, basement `6da15a0` and court `21d3367`. Keep each builder's local origin. Where dimensions move, resolve its published entrance against the receiving doorway once.

```text
                            north gate
                         chapel │ van
                            courtyard
                                │
                         second grille
                                ├──── service return ← records
                         first grille                    ↑
  hydro ─ station ─ west arch   │             north gallery +3.8
    └──── two wards ─┘     desk │ posts                  ↑
                          reception ───── landing ─ east stair
                                │            └──── basement −3.6
                         glazed threshold
                          bed against east
                           red lamp pair
                      generator │ entry
```

| Zone | World bounds or crossing | Build and action |
| --- | --- | --- |
| Entry | z 5…−8, y 0 | Preserve the ajar left door at −3.9, right lamp at −3.25 and first lurker at (0.55,−6.3). Use the generator panel near (−1.74,−1.41). Keep the path to it clear from the south. |
| Link | z −8…−19.12 | Fold both pairs of leaves back. Keep 1.48 clear between them. Move the tipped bed to the east at (1.94,−10.55). Its bars rake the left wall on approach. Leave a continuous 1.6 m lane centred on x 0. |
| Reception | x −5…3, z −19.12…−35.12, y 0 | Double height, target soffit y 7.3. Counter x −2.65…−1.85, z −31.12…−24.12 with a short west return at the south end. Posts at x 1. The player can walk north on either side of the posts. Keep the desk lamp low at (−2.2,1.35,−27). |
| West wards | Door (−5,0,−33.52). Wing x −23…−5, z −35.12…−19.12. | Take the north side of the station to (−18,−33.52), then (−19.4,−33.52) beside the first tub. Reset the ward cutout on the north wall at x −19.4. The wet path back crosses the partition at (−18,−28.57). Turn south through (−14.8,−27.12), east through (−11.5,−25.12), north through (−8.2,−27.12) and back past the desk's east end. Both directions stay open. |
| East landing | (4.2,0,−22.92) | Facing east, descend straight ahead or turn left to climb. Use a tile drain on the low route and worn timber on the high one. Keep the landing empty for reversing. |
| Basement | Door (5.4,0,−22.92). 14 × 16 m, y −3.6. | Optional. Twenty risers over 6 m east from x 6.6. Turn north in the central aisle at x 12.9. Take the west opening at z −26.92 into boilers, loop through laundry at z −32.22, return east at z −34.62. The morgue is an east recess through z −31.92. Pull a local bypass to light the service stair foot. Leave by the same flight. |
| Gallery | From (4.2,0,−24.12) to (4.2,3.8,−30.72), 22 risers, 0.30 run. | Turn west onto the 2 m east walk at x 2. North crosswalk spans z −32.72…−35.12. Fit a 1.05 m rail with narrow verticals. Retain continuous player collision even across a damaged panel. Leave the centre of the hall open below. |
| Upper treatment and records | North door (2,3.8,−35.12). Wing x −6…10, z −49.12…−35.12. | Pass the examination room to the west, turn left at z −46.12. Follow the north side of the chair to the switchboard at (−3,−48.5). Operate from (−3,−47.6). Return via x 2, then east through records at z −42.12. |
| Service return | (10,3.8,−42.12) → (11.6,3.8,−42.12) → (18.2,0,−42.12) → (19.2,0,−42.12) → (19.2,0,−37.12) → (1.6,0,−37.12) | The 6.6 m descent leads under the upper ward, between the two grilles. Keep both approaches traversable. A closed east wall replaces this shortcut when the lower landing is absent. |
| North passage | x ±1.6, z −35.12…−46.12, y 0 | Preserve 1.90 clear at the first grille. Put the powered lock at the second, z −40.32, beyond the shortcut. A player climbing the service stair backwards can still finish. |
| Courtyard | Threshold (0,0,−46.12), 22 × 22 m, y 0 | Clear the first 3.5 m below the upper wing. Walk x 0 toward paired gate lamps at x ±2.55. Shelter west in the chapel via (−6.4,−58.31) or east behind the van at (7,−53.92). End inside x ±1.4, z −67.6…−66.1, facing north for 1 s. |

### Power, guidance and recovery

- Keep one owner for the brief, opening sweep, generator, hold and surge. Where the separate `levelFlow.ts` work is present, preserve its start (0.2,3.45), 3.4 s generator operation and short ending at z −6.45 for the original hall. In the expanded run only, hand off there after the surge. In the expansion add a sliding grille at z −8.25 until power catches. Swing it clear of the travel lane before advancing companions.
- The desk carries two porcelain indicators, a worn bed emblem and a stair emblem. Match each on its switch housing. A shut circuit raises its flag and clicks once at the desk. Either order works. Hold the relevant face in view within 1.2 m, within 40° and on the same floor for 1.25 s uninterrupted. Use the starter's hands-free interaction on touch and desktop. On interruption reset only this hold. The second grille retracts in 1.2 s once both flags rise. A beam through its opening picks up the court lamps.
- On a first blocked visit, the partner sweeps the missing emblem then its doorway. If alone, use the matching physical cable and one short `>>` radio bearing. Suppress repeats for 20 s. No waypoint, floating prompt, ammo count or added reticle.
- Determine available wings from matched portals and traversable landings at run start. Omit an absent wing's switch and indicator. Seal its opening with visible boards. With no court, finish at the north end of the passage after power. With no reception connection, keep the short hall. Never let a late mesh change the list mid-run.
- After the surge and after each switch, record the nearest cleared landing on the route back. On rescue, keep completed flags and restore the full feet position on that floor during blackout. Reserve a clear 1.5 m disc, no live threat within 5 m by path. Fall back to the previous landing, then cleared entry. Retry resets flags, encounters and lamp states. Use the host's existing defeat and exit controls.

## Sightlines

Shoot these pairs from rest, then repeat at both extremes of gait. Probe from the actual camera after collision. Test the head and sternum separately, against the nearest solid. Darkness controls recognition. Geometry controls visibility and hits.

| Mark and orientation | Must read | Must stay hidden |
| --- | --- | --- |
| T1 • (−10,9) looking north | About 9 m of boards, then the opposite revetment. The cable turns west. | The relay jack behind the return. A straight ray toward (−17,5) hits earth. |
| T2 • x −14, looking north from z 0 then −0.72 | At y +0.64 see a shoulder at (−14,−12) and a second at (−34,−29) after turning ~35° west. Check muzzle clearance separately. A low barrel can still hit the lip. Use the 12/35 m comparison in `RESEARCH.md`. | At y −0.04 the parapet masks both torsos. At crouched step height +0.10 both vanish again. |
| T3 • Barn door (−24,−55), eye 1.62 looking south | At shallow the standing eye shows. The prone eye ray passes 9 cm under grade at radius 2.05 m. The direct cable points through the opening. | A crouched head at D2 is 12 cm below the northeast crest along the ray. Test a ray from outside the jamb too, so the rim earns the cover. |
| T4 • In barn at (−24,−59) looking west | First partition and the glow across it. A 1.6 m sidestep north lines up the second opening from inside the middle room. | The due-west ray stops at x −34. An oblique shot through both openings is possible. |
| A1 • (0,−3) north | A 5 m view to the first jambs and a sliver of the bed beyond. | The west end of the counter stays behind the second jamb. No green box through the bed frame's solid parts. |
| A2 • (0,−23.8) north | Clear the south gallery. A head at (−1,5.35,−33.25) sits ~22° above level. At z −32.72 its ray clears the 4.85 m rail top. Leave x −1 clear of pendant fixtures. | Feet behind the fascia. Back in the link the second lintel cuts the view as the player retreats. |
| A3 • (0,−32) south | Warm desk to the right. A moving figure crosses on the left from the stair foot. Keep a strip of lit parquet between them. | A second figure behind the counter below its top. It must round the furniture to touch the player. |
| A4 • (0,−37.12) north | From the shortcut junction see the second grille 3.2 m away. The court opening is another 5.8 m beyond it. | Sealed bottom panel masks shins. An upper actor directly overhead cannot acquire, hit or be tracked through the ceiling. |

## Pacing and encounters

Time windows are playtest targets from first entry to each beat. Arm on crossing a plane or entering a room, once per run. Waiting in cover never starts the next beat. Distances below use local floor height. Reserve at least 3 s of quiet at a cleared objective before releasing another group. Never schedule a new attacker into the player's current view. A visible reveal uses an actor already present behind a prop. If a mark is occupied, seen, disconnected or within 5 m of the player at activation, defer it. Drop the optional contact after 8 s. Progress must survive an empty cast.

### Trench

The west route to the relay is 82 m from spawn, the east 112 m. Relay to fork is 37.3 m. Fork to receiver is 48.1 m direct or 63.0 m west. At the `src/engine/fps.ts` walk of 3.3 m/s this gives 51–64 s of continuous travel on the marked lines. Budget the remaining time for observation, crouch, the bolt and the two holds. Use existing WW1 hostile types. Cap the rehearsal at two simultaneous pursuers.

| Beat | Target | Staging, warning and escape |
| --- | --- | --- |
| HQ to line | 35–55 s | Two quiet turns. On the west route at z 12 hear a board take weight. One shambler rounds (−10,3) from the east. On the east route the sentry looks past the player instead. Retire the unused trigger at the merge. |
| Relay to cut | 25–40 s | At the first look over the step or approach to the ramp, wire sounds at (−20,−13). Reveal one silhouette behind a stake, then one deeper in fog. Delay pursuit of the second by 3 s. Back off behind the return to complete a full rifle reload. |
| Wire to fork | 25–40 s | First belt teaches the paired boards. Second belt rattles on the right. Keep the final gap clear of new bodies and let the flare die before the fork. The last protected retreat is down the ramp. |
| Fork to door | 35–55 s | A scrape at the barn travels through the opening. One figure moves out to (−24,−53). Direct players get a long shot. West players lose it behind D2 and hear it again on the way up. No scripted hit for crossing open mud. |
| Farm | 30–50 s | As the player enters, one shape drags across the second opening from (−37,−63). The player can hold the first gap or circle the central hearth. After the last contact, let the receiver occupy the silence. |

### Asylum

At 1.85 m/s a walk from the origin to the first doors takes 4.3 s. The existing 1.8 m stride gives about six full cycles in the 11 m link. Keep one fixed vertical at each end to show lateral motion. Cap active attackers at three, with one burst at a time. `zombieBrain.ts` allows a sprint at 4.2 m and a claw at 0.95 m. At 3.7 m/s that leaves only 0.88 s against a stationary player. Telegraph before the burst. Do not demand a fresh 1.25 s pistol reload inside that window.

| Beat | Target | Staging, warning and escape |
| --- | --- | --- |
| Entry and power | 50–80 s | Retain the opening sweep and one generator defence sequence. Let the partner's 2.1 s left-door check cover a reload. Clear the link for a breath when the red lamp goes steady. |
| First look up | 25–40 s | On reaching z −23.8, a sole ticks above. The partner checks the west counter. One figure crosses A2 along the north rail, then retreats toward the upper door if missed. A surviving actor stays in the stair graph. No duplicate upstairs. |
| West circuit | 40–60 s | At the station the first tub drips on the leftward approach. A shambler emerges from (−14.8,−25.5) through the ward door after switch operation. A second can move behind the east screen only after the first clears the opening. Backtrack by hydro or take the dormitory loop. |
| Gallery circuit | 45–65 s | On the upper walk, the scrape of paper precedes a figure crossing x 2 at z −42.12. The rail survivor takes this slot if alive. Keep the switch alcove quiet. A file drawer slams to the east to suggest the alternate route to the grille from records. |
| Return and court | 55–85 s | When the second latch closes, one figure can cross A3 if returning via reception. Otherwise hold that slot for the court. After clearing the underpass, a scrape right of the van and a shape in the chapel doorway split attention. Offset by 2.5 s. Leave the centre open to a committed run. |
| Optional basement | +35–60 s | Heavy pipe knocks lead west from the foot. One slow contact crosses the laundry opening. Silence after the bypass makes the change in stair acoustics audible. No mandatory fight in the morgue. |

## Lighting moments

1. **Timber to sky.** Hang one hooded lantern 1.1 m above the HQ shelf. Leave the top four treads cool. Climb until the sky slit disappears behind the support bank. Let footfalls lose their short roof return at z 42.6. At the relay repeat the lantern trick on the jack, with no warm spill reaching the fire step.
2. **First exposure.** Trigger once at T2 or ramp entry. Light a flare behind the near stakes over 0.4 s, drift 5 m east over 4 s, decay over 2 s. The advancing edge reveals the nearer shoulder first. Leave enough ambient contrast to navigate the cuts after it dies. Preserve a quiet interval before the next overhead sound. No modern torch on the rifle. At the barn a thin warm reflection on the inner jamb leads west.
3. **Cold beam, warm bearing.** Start with `lighting.ts` at 148 cd, half-angle 0.41 rad, range 19 m. At 4 m the outer radius is ~1.74 m. Keep the existing practicals at z 3.4, −3.25, −5.6 and the red lens at (0,2.60,−8.86). A metal bar crossing the beam should move its shadow across plaster. A shot should show glove, relief and floor on the first draw, then return to the practical within the 65 ms flash envelope. No additional strobe for a failed start.
4. **Look up, then find the floor.** At A2 a single dim chandelier hangs over the west edge of the desk. Leave the upper face dark until the player tilts the light. Aim the partner across the desk at a hanging coat. A body dropping behind the rail cuts the spill across the plaster. On return the desk lamp picks out a chair wedged below the counter. Follow a broken strip of damp herringbone toward the grille.
5. **Two switches, two sounds.** Paint a short wet highlight under the ward cutout. Follow its click with a ceramic echo. In records the paper absorbs that tail. On the second closure, allow an audible gate motor beyond the wall, then reveal two warm pinpoints against cold court fog. Keep the chapel nave black except for a low reflection. A moving beam must still distinguish the van from the hedge. With reduced motion, keep the faulty sconce steady and use a single slow sky change.

## Implementation boundaries

- **One plan drives every query.** Store rooms, portals, floor IDs, heights, blockers, cover and encounter marks as pure data. Sample each step against previous height, accepting a continuous ramp within 0.21 m per substep. Subdivide travel to ≤0.10 m. Use 0.30 m WW1 and 0.34 m asylum radii. Resolve along walls. Measure stride after clipping. A closed leaf blocks movement, hits and tracking. A rail blocks movement continuously but occludes sight and bullets only on solid parts.
- **One owner of the floor.** Follow the isolated lifecycle of `src/blight/mode.ts` and trial `registry.ts`. Register a preview only via `registerBodycamModule`, opt in explicitly and use `lifecycle.ts` skip support to exclude conflicting owners during rehearsal. The scaffold retires when any module replaces the corridor. Two replacements would still both update. Install bounds before the chest camera (asylum order −200, camera −100), then followers. Release geometry, light references and listeners on failure or dispose. A missing optional builder keeps the safe fallback.
- **Resolve the current hall assumptions before live combat.** `zombieBrain.ts` clamps to the starting hall. `modules/zombies.ts` selects a capsule hit without comparing world distance. `modules/down.ts` uses planar touch. `lighting.ts` limits muzzle reach to the footprint. A layout adapter must provide a connected floor route, nearer wall hit, height-aware contact and local muzzle clearance. Use `phoneSight.ts` segment pruning for static meshes. Verify against brute force. Never let the tracker substitute for a weapon trace.
- **Make contact believable.** Use the sampled ground pattern of `src/engine/ragdoll.ts` per joint and the wall correction in `hallSolids.ts`. Include the rail, tread faces and counter. At narrow doors hold the partner 1.6 m back, then follow single file after clearance. In open bays resume the lead from `partnerBrain.ts`. Keep hands clear of the jamb through reload and bolt cycling. Use `src/engine/hands.ts` cradle and trigger poses as checks. Keep the distance phase and reset behavior of `src/engine/camfeel.ts` in mind when testing stops. The chest rig owns the bob.
- **Spend detail where it moves.** Batch per room and surface using the `asylum.ts` Builder pattern. Keep shafts and open portal neighbours visible from both floors. Reuse practical light slots between rooms. Low tier starts at 256 beam shadow texels, eight haze layers and 768 motes. Apply the tier discipline of `src/blight/post.ts` within the existing trial post pass. Keep wire silhouettes and moving shadows ahead of debris. Use the synthesis and variation patterns in `src/engine/sfx.ts` for original spatial cues. Coordinate T01–T04 and A05–A11 with `NARRATIVE_SCRIPTS.md` where available.

## Acceptance checks

| Review | Pass condition for the eventual build |
| --- | --- |
| Route sweep | Sweep a full radius along both trench approaches × both field paths, in both directions. Repeat at 30, 60 and 120 Hz with a 75 ms hitch. Never fall below grade or cross a closed solid. A walk through all three gap centres has zero wire events. Move 2.2 m sideways at the middle belt and get one entry rattle. |
| Sequence breaks | Visit the farm first, return, interrupt each hold, then finish once. In the asylum test both switch orders, reverse service entry, bypass ignored, blackout during a switch, helper absent and each wing missing separately. No rescue teleports between stacked floors. A retry restores every latch and trigger. |
| Fire and fall | Trace every sightline above from both sides. A blocked sample takes zero damage and produces no recognition box. Confirm the open sample registers. Drop bodies against the relay wall, D2, the stair and the gallery rail. After settlement the pelvis support error is ≤3 cm and drift <1 cm over the last 0.5 s. Recheck the lane after a body lands. |
| Navigation | In five blind runs per map with optional markers off, at least four players find the relay turn and at least four identify the remaining circuit from the desk within 10 s. Record wrong turns, first damage distance, waits and voluntary retreats. If players keep missing a turn, move the light or cable before adding words. |
| Motion | At default and reduced motion walk 3.6 m at settled trial speed, stop and pan 90° in 0.45 s. Expect four boot contacts and none during the pan. Sweep through each jamb at 0.5, 2 and 6 m. No camera penetration, duplicated hand, vanishing light, sky through trim or abrupt snap on a riser. |
| Picture | Compare gameplay at 1206 × 560, 16:9 and portrait. At default brightness follow the creative bible's 603 × 252 sampling region. Target median display luma 6–12 in shelter, 13–22 at the face and lamp, 22–35 for the open lobby. Check two separate bars and a latch by eye. During flare reveal aim for ≥18 luma levels of head contrast against fog at 15 m and <10 at 40 m in dense fog. |
| Cost and isolation | Compare three warmed 30 s traversals per tier on the same device. Record draws, triangles and frame time. Investigate a median increase above 5% in p95 frame time. Software renders establish composition only. With the preview disabled, confirm the short trial and existing WW1, Blighthold, Holdfast, Chronicle, Endure and Swarm entries behave as before. |

## NEXT_STEPS

Paths are relative to `src/modes/bodycam-trial/`. Queue in order. Use new files only. Keep pure tests outside the eager module glob. The preview steps are for inspection. Live actor and progression integration needs the ownership work above.

| Slug | Title | Files | Acceptance test |
| --- | --- | --- | --- |
| `ld-trench-network` | Lay out the two communication trenches | `levels/trench/network.ts`, `levels/trench/network.test.ts` | Measure 82 and 112 m HQ to relay. Sweep a 0.30 m radius round every corner and reject a diagonal through the T1 return. |
| `ld-trench-section` | Cut dugouts, step and ramp | `levels/trench/section.ts`, `levels/trench/section.test.ts` | Sample both stair ends and ramp in reverse. T2 eyes resolve to −0.04, +0.64 and +0.10 with the expected parapet masks. |
| `ld-trench-crossing` | Carve the two paths through wire and craters | `levels/trench/crossing.ts`, `levels/trench/crossing.test.ts` | Check three clear cuts and one off-line rattle. Trace T3 standing, prone and crouched after carving lip paths. |
| `ld-trench-signal` | Connect the farm doors and telephone | `levels/trench/signal.ts`, `levels/trench/signal.test.ts` | Walk the offset openings. Farm-first stays incomplete. Patch, interrupt and resend. Count exactly one answer pair. |
| `ld-trench-preview` | Inspect a lit trench greybox | `modules/trenchPreview.ts`, `levels/trench/mesh.ts`, `levels/trench/preview.test.ts` | Default registration is inert. In isolated preview walk HQ to farm, inspect T1–T4, trigger one flare, quit and re-enter with one floor and one light set. |
| `ld-asylum-portals` | Audit the reception and wing seams | `levels/asylum/portals.ts`, `levels/asylum/portals.test.ts` | Probe both sides of each matched door and all 22 east risers. Remove the service landing and require the upper east wall to close. |
| `ld-asylum-circuits` | Model power, missing wings and rescue | `levels/asylum/circuits.ts`, `levels/asylum/circuits.test.ts` | Simulate both orders, a partial hold, rescue and retry. The service return cannot bypass the second grille. Missing reception retains the short ending. |
| `ld-asylum-encounters` | Schedule the rail survivor and return | `levels/asylum/encounters.ts`, `levels/asylum/encounters.test.ts` | Carry the same actor upstairs, suppress visible reinforcements and prevent contact across floors. Finish with zero actors and no partner. |
| `ld-asylum-light-study` | Stage the desk, rail and distant grille | `modules/wardLightStudy.ts`, `levels/asylum/marks.ts`, `levels/asylum/marks.test.ts` | Resolve A1–A4 only when their rooms exist. Compare A2 to 006–007, A3 to 004 and the northbound return to 052. Verify the partner can cover the other opening and all study lights detach. |
