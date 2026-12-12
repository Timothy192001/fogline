# Genre balance (Step G4)

Run: `npm run genre:sim` (100 campaigns per difficulty; tools/genre/holdfast-sim.ts with the model in
src/eras/modern/balance.ts). Endure, the Chronicle and Era Rounds are added here when Phases D, E and F open.

## Holdfast

The real swarm fight is a 3D fight, so the sim counts it in one-second steps with a "steady" player (STEADY in
balance.ts): you kill 0.6 a second with a gun (2.5 rounds a kill) or 0.2 with the crowbar once the ammo is gone,
scaled per campaign by a skill of 0.5x to 1.5x (players differ); guards shoot from the walls (GUARDS in swarms.ts);
auto-turrets kill 0.8 a second with power and ammo. The dead walk 25 s to the wall, claw the weakest piece (8 at a
time), pile up and climb at 12, walk 12 s to the desk and claw it. Each morning the steady player brings home a
little, finds someone 22% of days (up to 10 people), sets jobs (enough farmers, a builder, a researcher, a guard per
3 others, the rest scavenge), builds in a fixed order, puts spare materials into the weakest wall and researches
Power, Better Walls, Gardening, Firearms, Fortification, Turrets.

Results (100 campaigns each, Dec 12 2026):

| Difficulty | Won | Target | Where the rest end |
|---|---|---|---|
| Quiet | 96% | 2 in 3 | the last swarm x2, you died x2 |
| Hard | 32% | 1 in 3 | the last swarm (day 30) x48, you died x16, swarm 9 x4 |
| Dire | 0% | none set | swarms 8-10 |

What changed to get there (all Tim tables):
- Swarm sizes: `SWARMS.size` 20 + 14 a swarm -> 10 + 4 a swarm, `finalMul` 3 -> 1.6 (Hard: 10, 14, ... 42, last 74; it was 20 ... 132, last 438, which no player in the model survived).
- `FIGHT.roundsPerAmmo` 10 -> 15 (one unit of ammo is a box of 15).
- `SIEGE.deskMul` 0.5 -> 0.3 (the desk is heavy steel).
- New: the Command Desk is patched each dawn (`HOLD.deskMendPerDay` 300, plus 10 per repair point from the Workshop and mechanics). Before, nothing repaired it and the Workshop's repair points were never spent.
- New: guards shoot from the walls during a swarm (`GUARDS`: 0.15 kills a second each, 3 rounds a kill). Before, the Guard job did nothing.

For Tim to decide: Quiet comes out at 96%, not 2 in 3, because the plan fixes Quiet at swarm x0.6 and upkeep x0.8.
In the model Quiet reaches 2 in 3 at about swarm x0.9 (x0.85: 75%, x0.75: 91%). Change
`HOLDFAST_DIFFICULTY.quiet.swarmMul` in src/eras/modern/swarms.ts if Quiet should be harder. Dire is not winnable in
the model (x1.3 and prowlers from day 5); a better-than-steady player may manage it.

The model is coarse: real phone play decides (NEEDS PHONE TEST in GENRE_PROGRESS.md).
