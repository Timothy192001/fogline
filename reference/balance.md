# Fogline balance notes (simulated)

Written by Step 34 (round scaling) from `npm run sim` (tools/sim.ts), which plays Hold the Line with no graphics
using the same rules files as the game (src/game/rules/). The simulator is simpler than the game (one-dimensional
line, no walking about, no crate, traps or mounted guns), so read these as trends, not promises. Real balance
targets wait for Step 98, when everything exists.

## Step 33 baseline (before round scaling)

No health scaling; 6 + 4n zombies a round; at most 18 up at once from round 1. 50 games per model, seed 1, no cap:

| model | median round reached | 10% | 90% | min-max |
|---|---|---|---|---|
| idle | 6 | 5 | 9 | 3-10 |
| steady | 45 | 38 | 52 | 33-60 |

(Step 33's own run was capped at 40 waves: idle 6 [5-9], steady 40 [37-40], good 40 [40-40].) The Dec 10 check
in HANDOFF said an idle player is overrun at wave 4-5 and a steady shot holds 10+ waves; the simulator is about a
wave kinder to an idle player than that.

## Step 34: round scaling

Health now rises +0.5% a round to round 10, then +1.2% a round; zombie counts grow by 4 a round to round 10 and
by 1.5 a round after it (they get tougher instead); at most 16 + n up at once, never more than the phone allows.
Steeper health curves were tried first and rejected: zombie health crossing a damage threshold (the squad's 80 per
body hit against a shambler's 150; the rifle's 110 against 220) is a cliff for a steady player (+1%/+2% a round
dropped them from round 45 to round 30), so health stays under those thresholds until late.


Simulated with `npm run sim -- report 50` (50 games per model, seed 1, waves capped at 100).

| model | median round reached | 10% | 90% | min-max | Pay earned | Pay spent | your kills | what got you |
|---|---|---|---|---|---|---|---|---|
| idle | 6 | 5 | 9 | 3-10 | 0 | 0 | 0 | shambler 46%, runner 22%, bled out 14%, tank 12%, crawler 6% |
| steady | 45 | 40 | 50 | 36-52 | 248285 | 5099 | 2276 | shambler 48%, runner 24%, bled out 16%, tank 8%, crawler 4% |

Share of games still going at the start of each round (rising difficulty should make this fall off smoothly):

| round | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 12 | 15 | 20 | 25 | 30 | 35 | 40 | 45 | 50 | 55 | 60 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| idle | 100% | 100% | 100% | 94% | 90% | 62% | 48% | 30% | 12% | 2% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | 0% |
| steady | 100% | 100% | 100% | 100% | 100% | 100% | 100% | 100% | 100% | 100% | 100% | 100% | 100% | 100% | 100% | 100% | 94% | 58% | 14% | 0% | 0% |

The rounds themselves (src/game/rules/rounds.ts):

| round | zombies | tanks | runners | health x | shambler health | max up at once (phone: medium) |
|---|---|---|---|---|---|---|
| 1 | 10 | 0 | 0% | 1.000 | 150 | 17 |
| 2 | 14 | 0 | 0% | 1.005 | 151 | 18 |
| 3 | 18 | 0 | 6% | 1.010 | 152 | 18 |
| 5 | 31 | 2 | 18% | 1.020 | 153 | 18 |
| 8 | 38 | 0 | 32% | 1.035 | 155 | 18 |
| 10 | 56 | 3 | 32% | 1.045 | 157 | 18 |
| 12 | 49 | 0 | 32% | 1.069 | 160 | 18 |
| 15 | 69 | 4 | 32% | 1.105 | 166 | 18 |
| 20 | 81 | 5 | 32% | 1.165 | 175 | 18 |
| 25 | 94 | 6 | 32% | 1.225 | 184 | 18 |
| 30 | 106 | 7 | 32% | 1.285 | 193 | 18 |
| 40 | 131 | 9 | 32% | 1.405 | 211 | 18 |
| 50 | 156 | 11 | 32% | 1.525 | 229 | 18 |

Result: the steady player's median is round 45, the same as Step 33's uncapped baseline (45; the plan allows 2
rounds either way); idle is unchanged at 6. Difficulty rises smoothly: no round where a big share of games end at
once. The "good" model (75% hits, half of them heads, buys tonics) still outlasts 100 rounds in the simulator, so
the late game has no real ceiling yet; that is Step 98's job, with the specials (Steps 50-54) and everything else in.

## Difficulty (Step 87)

`npm run sim -- diffs 100` (seed 1; waves capped at 100). Hot Sector is the game as tuned before difficulty (all
multipliers 1, `DIFFICULTY` in src/game/rules/difficulty.ts).

| Difficulty | idle median [10% 90%] | steady | good |
|---|---|---|---|
| Quiet Sector | 10 [9 17] | 70 [60 79] | 100 [100 100] |
| Hot Sector | 7 [5 9] | 46 [40 50] | 100 [90 100] |
| The Salient | 3 [2 4] | 30 [22 35] | 87 [70 100] |

The expected gap is there for every simulated player: Quiet Sector lasts about half as long again as Hot Sector,
The Salient about two thirds as long. The simulated players are far steadier than people (the plan's targets for
real play are Quiet 15+, Salient 8-10), so the absolute levels are Step 98's job; this step only sets the gap.
Last Stand's numbers (supplies, Trench Rot) change by the same table; the simulator doesn't play campaigns yet (Step 98).
