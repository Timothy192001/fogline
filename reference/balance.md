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

## Step 98: balance against a typical phone player

### The typical player (tools/sim.ts `PLAYER_MODELS`)

The old "steady" model (60% of shots hit, a third of hits in the head, 0.45 s to aim, never looks away, boards
up every barricade every break) reaches round ~45 on Hot Sector: nobody playing with thumbs on glass in fog does
that. Step 98 adds a person-shaped model and tunes against it, not against the machine:

| number | typical | steady (old) | why |
|---|---|---|---|
| `hit` | 0.42 | 0.6 | touch aiming at walking targets in fog; casual mobile shooters land roughly a third to a half of shots |
| `head` | 0.15 | 0.33 | heads are small at 30-40 m on a 6-inch screen |
| `aim` | 0.85 s | 0.45 s | dragging a thumb onto the next target and settling before the shot |
| `view` | 42 m | 55 m | people start shooting when they make a shape out, not at the fog's edge |
| `lapse` | 1 every 30 s, 3 s | none | looking at the map or a banner, turning the wrong way, walking to a rack, fumbling a swap |
| `fixes` | half the barricades | all | people forget, or are still shooting when the break starts |
| `panic` | x0.6 within 4 m | x1 | close up in the trench people back off and spray |
| `pickups` | half the drops | all | a drop out by the wire is often left |

`typical` never spends Pay (the plan's "without upgrades"); `typical+` has the same thumbs and buys Second Wind, the
shotgun, the gas mask, the ruin's wire, the Lewis gun, the Armourer's Bench on it, Iron Ration and Quick Hands as
the Pay comes (the "with upgrades" player). These numbers are an estimate, not a measurement: watch someone play on
a phone and change them if they're off (one table at the top of tools/sim.ts).

### Hold the Line: 100 games per model per difficulty

`npm run sim -- diffs 100` (seed 1; waves capped at 100). Round reached: mean, median [10% 90%].

| Difficulty | idle | typical | typical+ | steady | good | target |
|---|---|---|---|---|---|---|
| Quiet Sector | 11.7, 10 [9 17] | **32.4**, 34 [22 40] | 53.2, 51 [46 60] | 70.8, 70 [61 80] | 99.9, 100 | 15+ |
| Hot Sector | 6.5, 7 [5 9] | **12.8**, 13 [10 16] | **24.8**, 26 [15 31] | 44.7, 45 [40 51] | 98.3, 100 [91 100] | 12-18 without upgrades, 25+ with |
| The Salient | 3.3, 3 [2 4] | 6.9, 7 [5 9] | **8.9**, 9 [7 10] | 29.4, 30 [25 35] | 86.5, 90 [70 100] | 8-10 |

Against the typical player, the Hold the Line tables already sit on the targets, so **no Hold the Line number was
changed** (Hot Sector plays exactly as before): Quiet Sector clears 15+ easily (it is for learning the line),
Hot Sector is 12.8 without upgrades and 24.8 (median 26) with them, The Salient is 8.9 for a player who spends
Pay (6.9 for one who never does). Where games end: the big pushes. On Hot Sector about a fifth of typical games
end on round 10 (the first push with three tanks, Brutes from that round) and another fifth on round 15 (the
first Mudborn). Tried and not kept: Brutes from round 12 (Hot typical 13.6) and one tank fewer per push (13.3);
both small, and the targets are met without them. If Hot Sector feels too hard on the phone, `ROUNDS.specials.brute.from`
10 -> 12 is the first, gentlest lever.

### Last Stand: the campaign sim (tools/stand-sim.ts)

`npm run sim -- stand 20 [model] [seed]` plays 20 campaigns per difficulty. Each night is fought by the Hold the
Line model above, switched to a night (`playGame(model, night)`): the flow from `flowGap`/`flowBatch`
(rules/campaign.ts, toughness `nightWave`), the nests' zombies (rules/nests.ts), the Big Push at the small hours
(rules/raids.ts `pushSize`; the finale's `CAMPAIGN.finale.push`), the finale's Mudborn, the squad's health carried
from the day before, the squad firing 40% as often when the section is out of ammunition (`SUPPLIES.outOfAmmoFire`)
and hungry men starting hurt (`hungryHp`). When you fall, the nearest man takes over (Step 77); the campaign is lost
when nobody is left. In a night you board up a barricade in a quiet moment (nothing at it or coming within 15 m).
Spawns that the game makes straight from the horde's pool (nests, Big Push, swarms) are dropped when the pool's
`maxAlive + 10` bodies are all up, as in the game.

The days are played from the rules files: the night's cost (`nightCost` + `upkeep`), finds from searching the
trench crates, support crates and dugout shelves (`rollLoot`, 9 spots a night for the typical player), a raid on
30% of nights (its bonus and its spots' loot; 120 s out of the line; called off if anything gets into the trench),
an HQ order done on 40% of days (its supplies reward), building in the order kitchen, Aid Post, workshop,
shelter... (`order`, `finishWork`; two men off the line per job), healing (`healDay`, the Aid Post), demolition
charges made at the Workshop and used on a nest, a new man every `PEOPLE.newEvery` nights, and `won()`.

**What it leaves out**, so read the results as a direction, not a forecast: defences in the sockets, traps, the
mounted guns and searchlight, grenades and melee, the player walking to a breach, weather, nerve, needs, wounds,
Trench Rot and bites, turned men, raid guards, HQ's other rewards (men, guns, medals), the men's traits and
skills, and every gun but the rifle, shotgun and Lewis gun. Most of those help the player, so the sim's Last
Stand is harder than the game's.

### Last Stand results (20 campaigns per difficulty, seed 1)

Before Step 98's changes (the old tables):

| model | Quiet Sector won | Hot Sector won | The Salient won | lost on night (median, Hot) |
|---|---|---|---|---|
| typical | 0/20 | 0/20 | 0/20 | 4 |
| steady | 0/20 | 0/20 | 0/20 | 5 |
| good | 0/20 | 0/20 | 0/20 | 5 |

Nobody, not even the near-perfect "good" model, could win a campaign on any difficulty. Two reasons:

1. **Ammunition.** The section used 12 rounds a man and 2 per zombie put down: about 300 + 2 x 170 = 640 rounds a
   night. A night's searching turns up roughly 100 rounds and an HQ supply order 250, so the 1500 at the start was
   gone by night 3-4 for every player, and an out-of-ammunition squad (firing 40% as often) loses the line at once.
2. **Men.** The line holds a Hot Sector night with 22-24 men but tips over below about 20 (in the sim a night
   that goes wrong takes the whole squad with it), and only one new man came up every four nights.

Changed (Last Stand only; Hold the Line doesn't read these):

| table | was | now | why |
|---|---|---|---|
| `SUPPLIES.ammoPerMan` (rules/supplies.ts) | 12 | 6 | with finds, raids and orders the section can now keep its ammunition for most of a campaign |
| `SUPPLIES.ammoPerKill` | 2 | 1 | the same |
| `CAMPAIGN.toughness.perNight` (rules/campaign.ts) | 1.5 | 1 | night n is as tough as round n (night 14 = round 14, where a typical player falls in Hold the Line), not round 20.5 |
| `PEOPLE.newEvery` (rules/people.ts) | 4 | 2 | a man lost is replaced every second night |
| `NESTS.runnersFrom` (rules/nests.ts) | 5 | 8 | nest runners on night 5 more than doubled the men lost that night |

After:

| model | Difficulty | won | won by the nests | nights held (median) | lost on night (median) | times you fell (mean) | men left (won) |
|---|---|---|---|---|---|---|---|
| typical | Quiet Sector | 6/20 (30%) | 0 | 10 | 10 | 4.0 | 21.8 |
| typical | Hot Sector | 0/20 | 0 | 3 | 4 | 4.1 | - |
| typical | The Salient | 0/20 | 0 | 1 | 2 | 5.0 | - |
| steady | Quiet Sector | 17/20 (85%) | 2 | 14 | 13 | 0 | 17.8 |
| steady | Hot Sector | 0/20 | 0 | 6 | 7 | 0.6 | - |
| steady | The Salient | 0/20 | 0 | 2 | 3 | 0.3 | - |
| good | Quiet Sector | 20/20 | 2 | 14 | - | 0 | 22.3 |
| good | Hot Sector | 2/20 (10%) | 0 | 9 | 10 | 0.3 | 14.5 |
| good | The Salient | 0/20 | 0 | 4 | 5 | 0.2 | - |

**The gap (target: Hot Sector won about 1 in 3).** Not met in the sim: a typical player loses Hot Sector on night
3-5. The losses are no longer supplies (under 1 night in 10 runs short); they are single nights where a few
zombies get into the trench and the line comes apart. Things tried that did not get Hot Sector near 1 in 3 in the
sim, even together: halving the flow (`CAMPAIGN.gap` 6/14 s), nests at half the rate, no Big Push, toughness 0.5
a night, a new man every dawn, HQ topping the section up to 22 men every dawn, capping the flow at 12 up at once.
Only Quiet Sector's whole package (weaker dead and a sharper squad) changes it. So either the sim's night is much
harsher than the game's (likely: no defences, traps, mounted guns, grenades, melee, and its player never runs to a
breach), or Last Stand on Hot Sector really is that hard. This needs a phone test before any bigger change:
**play Hot Sector Last Stand and count the men lost each night.** If it is 3+ a night with no defences built,
the next levers are a Last Stand-only squad aim (a `squadAim` for nights) or more men per replacement; if it is
0-1 a night, the sim's night is the problem and these tables are fine.

### Findings for Tim (not changed)

- **The Big Push is smaller than its table says.** The night's Big Push (and the finale's 60) is spawned with
  `horde.debugSpawn`, which only reuses free bodies from the pool (at most `maxAlive + 10`, 28 on a medium phone);
  the rest are silently dropped. In practice the finale's Big Push is 10-20, not 60. Making it real would make the
  finale far harder; if the "60" is wanted, the push should queue its zombies through the flow instead.
- **Nights 5 and 10 are spikes.** `flowBatch` uses `roundMakeup(nightWave(n))`; when that wave is a big-push round
  (every 5th) every batch all night carries its tanks (and from round 10 half of them Brutes). No other night has
  tanks at all.
