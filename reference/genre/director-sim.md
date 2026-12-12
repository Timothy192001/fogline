# The Director in the simulator (genre plan Step B4)

Command: `npm run sim -- director-report 100 <seed>` (100 games of the `steady` player in Hold the Line, waves capped
at 100, the same seed with and without the Director). Plain `npm run sim -- --director` runs the normal table with the
Director pacing spawns. Director and intensity numbers are the plan's (`DIRECTOR`, `INTENSITY`), untuned.

What the simulator does with the Director: every tick it feeds the player's damage (percent of health), going down,
Stalker grabs and every zombie death (with its distance from the player) into `Intensity`; "engaged" means a living
zombie within 6 m (in the trench by distance along it, out front by straight-line distance). The Director's `spawnMul`
stretches the round's spawn gaps, and a mob pulls its 10-18 zombies from the round's own list at once. The round's
total, the zombies' health and damage are untouched (rules/rounds.ts, rules/zombies.ts).

## Results (Dec 12, 2026)

| seed | median round, no Director | with Director | peaks / 10 min | relax share | deaths (no / with) |
|---|---|---|---|---|---|
| 1 | 46 | 44 | 0.1 [0.1-0.3] | 0% [0-1%] | 100 / 100 |
| 2 | 46 | 46 | 0.1 [0.1-0.3] | 0% [0-1%] | 100 / 100 |
| 3 | 46 | 45 | 0.1 [0.1-0.2] | 0% [0-1%] | 100 / 100 |

Seed 1 in full: time in each state BUILD_UP 99%, SUSTAIN 0%, FADE 0%, RELAX 0%; per game 59 mobs, 233 special
timers, 19 boss cards, 2 peaks, 135 minutes of fighting. Intensity while fighting: 98% of the time under 10.

Targets: 3-6 peaks per 10 minutes, relax 20-35% of the time, median round within +-1 of no Director.

- Median round: met on two seeds of three (0 and -1), missed by one on seed 1 (-2). Mobs bunch the same zombies
  together, which is slightly harder; it is pacing, not tougher zombies.
- Peaks and relax share: NOT met, and tuning DIRECTOR cannot fix it in this simulator.

## Why the peaks are missing (the gap)

The simulator's Hold the Line is one-dimensional and ranged. Measured over 5 steady games: the player's kills are at a
median of 43 m (10%: 27 m, 90%: 57 m); only 1% are inside 10 m. Twenty-four riflemen stand either side of the player,
so the simulated player is rarely hit before the moment that kills them. The plan's intensity sources (damage taken,
going down, grabs, kills within 8 m) are close-quarters signals; here they almost never fire, so intensity stays
under 10 for 98% of fighting time and the Director stays in BUILD_UP.

Tried and put back (30 games, 25 rounds each): kill radius 15-60 m with 3-8 points per kill, engage radius 12-25 m,
decay 4-6/s, peak 55-70. The best (radius 60, 4 points, engage 25, decay 4, peak 70) reached 0.4 peaks per 10 minutes
at the 90th percentile. Making intensity follow kill rate at 60 m would stop it meaning "the player is in trouble",
so the plan's numbers stay.

What this means for the game: the real Hold the Line has close fights (the trench, raids, the farm, Stalkers and
Brutes in your face) that the simulator does not model, so the Director has to be judged in play. Step F2 keeps
"Director pacing" as a setting and should only default it ON after a phone play test (NEEDS PHONE TEST) shows it
cycles. Endure and Holdfast (one survivor, melee, no squad) are the modes the plan's intensity was written for; their
simulators (D12, G4) should show the cycle properly.
