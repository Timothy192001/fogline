# Fogline • Narrative scripts

**Writer · Pillar 0 · English recording draft for WW1 trenches and Bodycam Trial**

Give the player a sound worth turning for. In the trench, two clicks mean somebody heard you. In the asylum, two knocks come from the other side of a door you just checked. Leave the player time to decide whether to turn back.

## Story framing

### WW1 trenches • The cut line

At stand-to the farm rang twice. The operator had the receiver halfway to his ear when the shelf came off the wall. He has spent the last hour putting the exchange back together. He can get a call as far as the fire trench. You and the man on the step have to find out if the last length of cable is any good.

The man stays to cover the gap. Beyond the wire, the black cable from the dugout disappears into a shell hole. At the farm, press the key and listen. Two clicks come back. The operator has been sitting there with the receiver to his ear the whole time.

**Live Hold the Line.** A different job. The men salvaged what they could of a smashed wireless. Four pieces went four ways. A man on the wire still has his pouch. Get the set back together and the operator can bring the guns down on the field. When the fog closes again, you're still on duty.

### Bodycam Trial • Night circuit

A porter rang the desk from the courtyard. He had the last night crew outside and the gate would only move a hand's width. The desk clerk sent two officers in with the keys. There are three coats behind the desk, each with a folded bus timetable in the pocket. Somebody meant to come back in the morning.

The north grille stands between you and the yard. Bring up both circuits to get through it. If you come back past the desk, the lamp picks out a chair jammed under the handle of the staff door. Someone wanted it shut from this side. At the gate, all you find of the porter is his ring of keys.

**Current corridor.** Play the officers' first check of the ward. Find the light beyond the double doors and report what you can see. The generator is set dressing here. No promise of a switch, passage beyond the threshold or extraction.

## References

Use the route names and completion events in the studio's `LEVEL_DESIGN.md` for the two proposed slices. Follow `CREATIVE_BIBLE.md` for the sound palette and caption limits, `GAME_FEEL_SPEC.md` for hand timing and `RESEARCH.md` for the distinction between spotting a shape and identifying it. All dialogue and performance timings below are authored for Fogline.

| Source under the master plan's `reference/` | What to preserve in a take |
|---|---|
| `frames/f_004.jpg`, `crop/c_007.jpg` | The text sits low while the hands rise and the beam climbs to the rail. Give the bearing first. Keep the rest of the screen available for the fall. |
| `crop/c_011.jpg` | The view rolls past mesh and a warm pool. A side named before that turn may be wrong by the end of it. Drop a late warning. |
| `crop/c_030.jpg`, `crop/c_043.jpg` | A red light beyond bars, then a lit door apart from a green rectangle. Name the visible fixture. The rectangle alone cannot establish who is there. |
| `crop/c_052.jpg`, `frames/f_052.jpg` | On the return past the desk, the floor and lamps supply the direction. The full frame shows a second speaker below a wrapped line. Let footsteps carry this stretch. |

The 603 × 280 samples crop some lower text. Check the full phone frame before placing type. Ignore the phone UI and keep the whole caption visible in play. The one-second spacing establishes an order of looks. It supplies neither speech timing nor trench footage.

## Objective text

The middle column is exact written copy for a brief, an existing objective slot or a test fixture. In the trial, convey it through the linked voice cue and the object itself. No task strip, counter, interaction icon or completion card. A state change can finish in silence. IDs are production notes. Only quoted takes in the voice tables go to speech.

### Trench

| State | Objective text | Evidence and cue |
|---|---|---|
| Cut line • HQ | Patch the line at the relay. | Follow the cable from the west shelf. T01. |
| Relay reached | Hold the jack in place. | Within 1.2 m, facing the shelf within 45° for 1.5 s. Wait for the needle. T02. |
| Relay live | Cross the wire. Find the farm telephone. | T03. Both the shallow crossing and the three shell holes lead to the barn. |
| Farm first, relay dead | Return to the relay in the fire trench. | A dead key, T04. Keep the ramp open both ways. |
| Farm live | Hold the key for two seconds. | Stop on release, loss of reach, turn past 45° or collapse. A partial hold earns zero clicks. |
| Answer received | Signal received. | Two clicks and the flag rising close the slice. Leave the last second free of speech. |
| Hold the Line • first part found | Recover all four wireless parts. | H01. Preserve the hidden start and the existing pickup banner. |
| All four carried | Take the parts to the field telephone. | H02. The telephone is on the back wall at (26.6, 0.93) in x,z metres. |
| Operator calling | Hold the trench until the guns answer. | H04–H05. Delivery in round n requires the end of n + 1. |
| Guns answer | Signal sent. | H06. Keep playing. Return objective ownership to the host. |

`src/game/rules/signal.ts` shuffles the valve, coil, cell and reel. The four hints below identify places only. `src/game/game.ts` starts with 20 eligible seconds of break time before a hint and resets to 40. The 0.6 s phone interaction in `src/game/signal.ts` belongs to Hold the Line alone. Keep Last Stand orders and Swarm chatter unchanged.

### Asylum

| State | Objective text | Evidence and cue |
|---|---|---|
| Current hall only | Check the light above the ward doors. | A01–A02 only if the red fixture exists. Otherwise walk the hall without a mission. |
| Night circuit • entry | Start the hall generator. | A03. Requires the playable starter. Allow 3.4 s of uninterrupted engine work. |
| Power caught | Hold the hall. | A04 on surge start. Wait for the leaf to clear. End the short playable version at its own exit. |
| Both flags down | Reset the ward and gallery switches. | A05 at the desk. Either order. The bed marks the ward. The stairs mark the gallery route. |
| Ward only missing | Reset the switch by the baths. | A06 at the blocked grille or desk. |
| Gallery only missing | Reset the switch above reception. | A07 at the blocked grille or desk. |
| Required flags up | Go through the north grille. | A08 after 1.2 s of travel and confirmed clearance. |
| Court present | Reach the gate between the lamps. | A12 on crossing, then A09. Face north inside the goal for 1 s. |
| Court absent | Reach the end of the passage. | A10 replaces A09. Finish at the passage end. |
| Exit confirmed | Route checked. | A11 only at the court gate. No assertion that anyone escaped. |

Freeze the route at entry. Count only switches with a traversable connection and a return. With one switch use just its hint. With zero switches and a connected passage, let the route owner confirm clearance. With no reception, suppress A05–A16. The optional boiler bypass never becomes a third requirement. A hand slipping off a switch gets the spring sound alone. A completed flag survives rescue. A fresh attempt clears the flags and the record of what was said.

## Partner callouts

Each quoted cell is one complete take. Read the first on first use and rotate variants only on a new event. A dash means leave air. Times in the last column are minimum seconds between starts of the same cue, shared by its variants. A named place must be present. A living speaker must be in a position to see or hear the thing described.

### Trench • voices across boards

A sentry calls from his bay. The man covering the relay can talk as far as the ramp. Beyond the wire the player hears their own breath. Use the close first-person voice for the key check if the farm is reached too soon. T01–T04 are in the next section.

| ID | Moment | Take | Alternate | Rest |
|---|---|---|---|---|
| T11 | Player passes the east sentry’s recess | “Mind the next turn.” | — | Once |
| T12 | Partner takes station outside relay | “I'll watch the gap.” | “I'm at the door.” | Once |
| T13 | First movement caught on nearest belt | “Near wire. Moving.” | “On the near wire.” | 9 |
| T14 | A live crawler passes under it | “Under the wire!” | “Low, under the wire!” | 8 |
| T15 | A hand clears the parapet | “Over the bags!” | “On the step!” | 6 |
| T16 | Covering soldier starts a real reload | “Loading. Watch the gap.” | “Cover the gap.” | 12 |
| T17 | Player reaches the cut on the way out | “Keep to the pale boards.” | — | Once |
| T18 | Soldier watches the player return injured | “Make room.” | “Clear the boards.” | 20 |

T12 requires a sightline to the gap for the first take. T15's second take needs a foot on the step. T18 requires another soldier physically blocking the return. Use a 12 m path limit for a shout and 5 m for conversation. A closed door blocks both. If no witness qualifies, let the boards and the wire speak.

### Asylum • one partner, two observers in code

`partnerBrain.ts` checks the opening and the flanks. `callouts.ts` watches front movement and weapon state. Give these observations to one partner. The wearer owns the dry gun. Direction is the wearer's left or right at delivery. Record both words as complete takes. Do not splice a direction onto a stem.

| ID and source cue | Trigger | Take | Alternate | Rest |
|---|---|---|---|---|
| P01 corner | Beam starts its 2.1 s check | “Left door. I've got it.” | “Right door. I've got it.” | 9 |
| P02 waiting | Stopped ahead for over 2.6 s | “I'm holding here.” | “I'll wait here.” | 14 |
| P03 moving | Regroup after a spoken wait | “Going ahead.” | “I'll take point.” | 24 |
| P04 contact | Side acquisition | “Left, moving!” | “Right, moving!” | 6 |
| P05 behind | Rear acquisition | “Behind you!” | “Turn round!” | 6 |
| P06 ahead | First front sighting after opening | “One ahead.” | “Straight ahead.” | 8 |
| P07 running | Target closes fast under its own power | “Coming fast!” | “Coming at us!” | 7 |
| P08 close | Front half, under 1.3 m | “Back up!” | “Move!” | 8 |
| P09 dry | Gun drops to empty, no reload yet | “I'm empty.” | “Dry.” | 5 |
| P10 hurry | Reloading, visible threat inside 5 m | “Still coming.” | “It's close.” | 9 |
| P11 quiet | A real knock after a lull | “That was the door.” | “Two knocks.” | 24 |
| P12 down | Observed enemy collapses | — | — | — |

P01 and P04 are matched pairs, never random alternatives. Use `partnerRadio.ts`'s `sideWord` after turning. P11 needs a localized knock for the first take and two distinct knocks for the second. If A14 plays, suppress P11 for the same sound. With no such event keep quiet, even after the existing 16 s lull. P12 leaves the landing audible. Never issue a verdict on a whole room.

## Radio chatter

### Trench • telephone and wireless

T01 comes from the operator beside the broken set, speaking directly. At the far end of the run that same operator answers with the key. H04–H06 belong to the separate wireless story. The operator talks into the set on H05. Use an audible local source or the existing operator caption. No radio worn by the player.

| ID | Speaker and trigger | Take | Direction |
|---|---|---|---|
| T01 | Operator, departure | “Farm rang twice. Patch the relay.” | Eyes on the jack board. |
| T02 | Wearer, needle rises | “Needle's up.” | Barely above breath. |
| T03 | Partner, relay live and player leaves | “Try the phone at the farm.” | Call after the departing player once. |
| T04 | Wearer, dead farm key | “Line's dead. Back to the relay.” | Say the last word into the room. |
| H01 | Soldier, first part taken | “That's from our wireless.” | Recognises the part. |
| H02 | Soldier, fourth part taken | “All four. Back to the phone.” | No countdown before this. |
| H03 | Operator, short delivery | “Still short of parts.” | Dry, preoccupied. |
| H04 | Operator, handover accepted | “Keep them off the line.” | Let the ring die first. |
| H05 | Operator, seven seconds later if calling | “Battery, can you hear me?” | Drop the pitch on “me”. |
| H06 | Operator, barrage starts | “Heads down!” | Hard onset. Leave the guns alone. |
| H11 | Soldier, HQ still missing | “Check the dugout floor.” | Quiet suggestion. |
| H12 | Soldier, support still missing | “Kit fell along the support trench.” | Catch breath after “fell”. |
| H13 | Soldier, cellar still missing | “Check the cellar under the farm.” | Quiet enough to lean in. |
| H14 | Soldier, officer still missing | “Officer on the wire. Check his kit.” | A pause before the instruction. |

If the player leaves the relay before T03 can start, keep the farm objective and lose the line. On an early visit to the farm give T04 once per failed visit, never on a working key. On signal completion reserve two dry 70 ms clicks with starts 320 ms apart. Keep them local to the receiver. Raise the flag on the second click. The flag carries the answer with sound off.

### Asylum • dispatch, wearer and partner

Dispatch has the building plan and the porter's last report. Only the two people inside can report movement or a light changing. Dispatch never sees through the camera. Pick one opening for the route. When the host already owns a brief, replace its copy at source in a future integration.

| ID | Speaker and condition | Take | Delivery |
|---|---|---|---|
| A01 | Dispatch, corridor brief | “Check the ward light.” | Routine. Last word clear. |
| A02 | Wearer, lamp visible for 0.4 s within 4 m | “Red light above the doors.” | Looking up. Once. |
| A03 | Dispatch, playable starter | “Start the generator in the hall.” | Start on the verb. |
| A04 | Partner, surge begins | “Hold this hall.” | Firm, near mic. |
| A05 | Dispatch, two dark flags | “Ward and gallery feed the grille.” | Stress both locations equally. |
| A06 | Dispatch, bed flag down | “Ward switch. By the baths.” | Beat after “switch”. |
| A07 | Dispatch, stair flag down | “Gallery switch. Up the stairs.” | Beat after “switch”. |
| A08 | Wearer, second grille seen clear | “Grille's open.” | Let the motor stop first. |
| A09 | Dispatch, court route confirmed | “Gate between the lamps.” | Once, on the wearer's report of arrival. |
| A10 | Dispatch, no court | “Check the end of the passage.” | No mention of a gate. |
| A11 | Wearer, court finish | “At the gate. No sign of him.” | Only if the porter is absent and the gate is visible. |
| A12 | Wearer, court threshold crossed | “We're outside.” | Use “I'm outside.” for solo. |
| A13 | Partner, overhead contact seen | “Up on the rail!” | Only after the sole ticks and a moving body becomes visible. |
| A14 | Partner, first knock and both officers present | “Was that you?” | Almost under the breath. No scripted reply. |
| A15 | Wearer, both flags down at desk | “Two flags down. What's on this line?” | Once. Leave the mic open for A05. |
| A16 | Wearer, blocked by a dark circuit | “Where's the ward switch?” | Use “Where's the gallery switch?” for the stair emblem. |

- At the desk, A15 gets A05 only while both circuits are down. For a single missing switch, pair A16 with A06 or A07. At a blocked grille with both missing, ask about the closer reachable switch by path length, ward on a tie. Let the partner point first. Use the exchange if alone or still blocked after 4 s.
- Leave 0.35 s between the end of a question and the earliest reply. Recheck both flags. Cancel the reply if interrupted or obsolete. Suppress repeated blocked hints for 20 s across both switches.
- A10 follows A08 on the short route without a court. A09 depends on A12 completing. If A12 is interrupted, let the lamps guide the run. Never hold the exit open for A11.

### Rescue • relative to the fall

Use the thresholds in `down.ts`. The wearer stops speaking immediately. The rescue voice is close enough to hear the effort of lifting. These takes would replace the existing three calls in `modules/down.ts` if integrated.

| ID | Offset | Partner take | Solo take if only dispatch is available |
|---|---:|---|---|
| R01 | 1.10 s | “Officer down.” | “Are you hurt?” |
| R02 | 5.10 s | “I've got your belt.” | “Can you hear me?” |
| R03 | 7.75 s | “Easy. Stand up.” | — |

At 4.4 s the picture cuts in standard motion. Leave R02 legible on black, even though the lock is gone. The relocation at 6.3 s earns no travel line. At 6.45 s the picture returns. Suppress R03 if a new urgent warning wins at recovery. Without an established rescue or distress link, play only breath, cloth and floor contact. Never put an unseen hand in the script to explain a teleport.

## Enemy barks

The enemies in these encounters are the dead. A listener should be able to tell effort from injury without hearing a word. These are performance instructions for original takes. Do not feed the descriptions, punctuation noises or cue IDs to TTS. No radio processing, subtitles implying speech or repeated death lines.

| Cue in `foley.ts` | Mouth and action | Target dry length | Trench and asylum placement |
|---|---|---:|---|
| idle | Air catches behind closed lips, then leaks through the nose. | 450–680 ms | Low behind a sack or the ward screen. Keep the source fixed. |
| groan | Let a low vowel break on the bad leg. Stop to draw breath. | 650–950 ms | Follow the chest across the wire or the jamb. |
| screech | Short rasp on the first hard push. Lose pitch halfway through. | 280–450 ms | First running step. Leave the next two feet audible. |
| attack | Force one open breath through the teeth. | 120–240 ms | At arm's reach. Centre on the attacker, even behind the player. |
| pain | Catch the breath once, mouth still open. | 90–180 ms | Surviving hit. Interrupt the old cry immediately. |
| die | Air leaves without a voiced finish. | 160–320 ms | Torso death only. End by first body contact. |

For the trial, follow `hearZombie`'s filtered speed crossing 2.1 m/s and returning below 1.26. A timed attack breath inside 1.25 m conveys proximity only. Damage belongs to combat. A hit outranks a simultaneous sprint. A fatal head hit yields the fall alone. On a pooled actor's return, erase the old breath and landing. Preserve the 0.6–2.6 s initial wait for idle sounds. Aim for three performances per cue, no consecutive identical take on a single throat. Use the trench actor's own movement and death events for the corresponding performances.

## Environmental storytelling

| Location | Physical evidence | What the player can infer and what to leave quiet |
|---|---|---|
| HQ at (−12,48) | A clean rectangle in soot above the fallen shelf. Two pencil ticks against **FARM** on a strip of card. | The operator counted the last call. Repeat the two ticks beside the farm key. Never explain the marks aloud. |
| Relay at (−17,5) | Old cloth insulation ends in a bright new wrap. Put the moving needle directly above the repair. | Someone tried before you. Leave a 0.5 s gap after the tap before T02. |
| Wire at z −7, −13, −22 | Two pale boards at the gaps. The middle pair has a broken end. A boot has slipped off into the mud there. | The cable is a route through the fog. Keep it visible without a luminous trace. Let the wire rattle precede any sighting call. |
| Farm west wall at x −40 | A stool lies on its side. A coat sleeve has been folded under the key to stop the box rocking. | The telephone was used in a hurry. On reply the flag must read from standing and crouched height. |
| Entry at z −3.9 | A strip of floor polish ends at the ajar left door. One caster track crosses it toward the bed. | Let the partner follow the track. Give the player the rest of the hall. The bare bed is never a live target. |
| Reception around (−2.2,−27) | Three coats behind the counter, a bus slip poking out. One chair under the handle of a sealed staff door, visible on return. | Staff planned to leave. Keep the chair out of the playable lane. No readable diary or camera cut. |
| Baths and upper records | Match a cracked porcelain bed emblem to the ward flag. Match the stair emblem to the upper board. Wet finger streaks stop at the first switch. | Use raised shapes and the position of each flag so color vision is irrelevant. A drawer sliding shut suggests the records return only when connected. |
| Court at the paired lamps | A porter's key ring rests just inside the gate. Two long scrapes in the gravel end a hand's width apart. | Something jammed. Keep the gate visible from the approach. Leave the last knock unanswered. |

In the corridor build the open leaves sit at z −8, the red lens at (0, 2.60, −8.86) and the walking limit at −7.2. A02 can be earned from the floor at z −5.6 with a clear view. Look up from a 1.46 m mount. Test against the actual fixture and occluders. Do not infer a successful inspection from a coordinate alone. If only `Trial corridor` is mounted, omit the whole exchange.

## Voice scripts and TTS

### Recording sheet

Give each voice a different distance and a job. Record clean mono masters at 48 kHz, 24 bit. Keep one stable, original voice per role. Print neither room sound nor radio noise into the master. For review, export the line ID, variant, role, route, exact text, take length in milliseconds and the associated event. Example filename `en/ward/P04_left_01.wav`. Directions stay in the sheet.

| Voice | Read | Audition take | Target voiced length |
|---|---|---|---:|
| Trench operator | Tired, precise, fingertips still busy. A small pause after “twice”. | T01 | 1.9–2.4 s |
| Trench soldier | Project across one bay. Preserve the final consonant over wind. | T14 first | 0.75–1.05 s |
| Trench wearer | Close and slightly out of breath. The thought changes after “dead”. | T04 | 1.8–2.3 s |
| Dispatch | Even level, a little air between the two directions. | A06 | 1.5–1.9 s |
| Officer carrying camera | Speak past the mic. Avoid stretching “red”. | A02 | 1.4–1.9 s |
| Partner | One abrupt breath. Start with the side. | P04 left | 0.55–0.85 s |

**Text pass.** One to seven words, at most 36 characters including spaces and punctuation per take. Count contractions as one. No digits, speaker names prepended by code, abbreviations, markup or sound directions in the speech input. Read “relay” as the noun with stress on the first syllable, and “grille” as “grill”. Do not send a slash-separated choice to the synthesizer. Trim dead air before a warning to ≤40 ms. Rephrase a rushed take. Never speed up a long word to rescue the timing.

**Mix pass.** Direct trench voices follow the speaker in world space. Reserve narrow line noise for the handset. In the asylum, filter incoming speech through the existing 380–3300 Hz vest path with presence at 1.8 kHz. Keep the wearer's own voice dry. Compare urgent speech peaks 6–10 dB below the local shot at default levels. Protect the bolt close, the magazine seat and the first hostile foot. Leave at least 350 ms after a shot before starting a routine line. Test mono, headphones, voice muted and all sound off.

### Delivery rules

1. **One decision per update.** Use simulation time. Select from living, audible, valid speakers. A rescue during collapse owns the channel. While upright, rear danger precedes immediate contact, a running threat, a side or front sighting, a weapon warning, a changed objective and finally conversation. Break equal urgency by nearest path distance, then stable ID. Keep at most one pending routine line. A higher danger cuts it. Never resume half a phrase.
2. **Recheck at onset.** A facing dot above 0.92 and range below 9 m are the current front test. P07 also requires a previous sighting, range over 1.8 m and projected enemy approach above 2.9 m/s. The spotter has no wall test. Require a fresh clear sight from the actual speaker before asserting visual contact. Reject other floors behind solid ceilings. Never queue a directional warning. Cancel on death, lost sight or changed side before the first word.
3. **Keep the channel sparse.** Preserve partner gaps of 2.4 s for routine and 0.9 s for side contact. Rear danger bypasses those gaps. Preserve the spotter's 1.3 s gap, 1.8 s expiry and 5 s opening protection for routine front sightings. Respect per-cue rests as well. Start the next routine line only after the previous voice ends. Allow at most two optional observations in any 30 s. Cancel P09 on refill or reload, and P10 at the end of reload. A new objective invalidates the old one. Keep ordinary trench chatter at least 3.5 s apart per `src/game/squad.ts`.
4. **Show one copy.** The trial already accepts `bodycam:radio` detail `{ text, duration, live }`. Send one plain line per event, `live: true` for immediate warnings. Let `hud.ts` add exactly one `>> ` and keep at most two active transmissions. Target a caption duration of clamp(1.4, 7, max(voice seconds + 0.52, 1.1 + characters / 15)) in seconds. Keep the 4.15% left inset, 1.6% bottom minimum, 14–26 CSS px white face and touch safe areas in `modules/hud.ts`. Keep trench names and existing `src/game/hud.ts` callout style separate.
5. **Give each sound one owner.** Today partner and spotter dispatch independently at orders 15 and 20. The HUD at 100 seeds its own opening. `modules/audio.ts` listens to both events and caption changes, and currently synthesizes a murmur. Real speech is a future replacement for that murmur. Never add a parallel player or a second opening. Retain the procedural fallback on a missing take and leave text intact if audio is disabled. Keep `modules/foley.ts` in charge of nearby throats when present. When skipped, the full audio path takes over.
6. **Reset cleanly.** Follow the lazy lifetime in `src/blight/mode.ts` and disposal pattern in `src/blight/post.ts`. Keep text outside optical passes. Read movement from the host like `src/engine/camfeel.ts` does. Confirm hand action against `src/engine/hands.ts` poses and landing against `src/engine/ragdoll.ts` joints. Use the missing-recording fallback pattern in `src/engine/sfx.ts`. Remove listeners, stop current takes and clear delayed replies on exit. No runtime import from a studio test.

### Rehearsal • twelve seconds each

| Simulation time | Trench at the cut | Asylum at reception |
|---|---|---|
| 0–3 s | A board knocks behind. The player rises onto the step. Wire ticks beyond the ramp. | A heel taps above the desk. The partner's light keeps moving across the counter. |
| 3–6 s | A flare catches the first shoulder. T13 only if the near belt moves under it. | The player tilts up. A13 only if the partner has looked up and seen the crossing. Otherwise the sole is all we get. |
| 6–8 s | The rifle fires. Let the bolt close. A second shape remains difficult to read. | A shot. The rail cuts through the flash. The player loses sight of the floor. |
| 8–12 s | Duck below the sacks. Listen for the next snag. Nobody confirms the hit. | Turn back. The partner's beam has found the chair. Leave the fall and its echo alone. |

The rehearsal is a mix test. Never trigger these calls by stopwatch.

## Acceptance checks

| Check | Pass condition for production |
|---|---|
| Silent first run | At least four of five new players find the relay turn and four of five identify the remaining switch within 10 s of seeing the desk. Repeat with voice off. If either fails, inspect the cable, lighting and flag silhouettes first. |
| Route truth | Visit the farm first, interrupt a patch at 1.49 s and a send at 1.99 s, then finish. Count one pair of clicks. In Hold the Line shuffle all 24 part assignments. No hint names a collected location. Delivery in round 4 produces H06 once at the end of round 5. |
| Circuit truth | Test both orders, each wing alone, neither wing, absent reception and absent court. Release at 1.24 s, then complete 1.25 s within 1.2 m and 40° on the same floor. No cue for an omitted destination or a partial hold. Rescue keeps flags. Retry clears them. |
| Interrupted speech | During P01 turn 180° and acquire a rear threat. Expect only P05 to interrupt. A dead actor and a wall-hidden actor give zero location calls. At 30, 60 and 120 Hz cross R01 and R02 once each, including a 100 ms frame stall. |
| Picture | At 1206 × 560, 844 × 390 and 390 × 844 check both touch layouts, a two-line handoff, a lamp behind the letters and blackout. No cropped bearing, doubled prefix, HUD badge or new reticle. Repeat with reduced motion. |
| Listening | In ten shuffled, caption-hidden auditions at least nine first words of P04, P05 and T14 are identified correctly per listener. A head kill has one landing and no voice. Repeat with missing recordings and with foley skipped. No doubled mouth, squelch or impact. |
| Lifecycle | Skip partner, audio, HUD and asylum separately. No unseen partner reports a door. Exit during H05 delay or a rescue, re-enter twice and hear zero stale replies. Verify that existing modes retain their own objectives and cues. |

## NEXT_STEPS

Queue trench work first. All files below are new and relative to `src/modes/bodycam-trial/`. Keep these pure helpers outside auto-discovery. Feed them snapshots from the level fixtures or plain test data. They select copy and test timing. Gameplay state, combat, HUD and audio ownership stay with the hosts until separately integrated.

| Slug | Title | Files | Acceptance test |
|---|---|---|---|
| `trench-relay-lines` | Script the cut line | `voice/relay.ts`, `voice/relay.test.ts` | Replay farm first, dead jack, successful patch and send. Select T04 once on that visit and no speech over the two clicks. |
| `trench-wire-warnings` | Choose a local sentry | `voice/sentry.ts`, `voice/sentry.test.ts` | Feed two visible soldiers, a crawler and a dead speaker. Choose one living witness for T14. Beyond earshot emit nothing. |
| `trench-wireless-copy` | Match hints to missing places | `voice/wireless.ts`, `voice/wireless.test.ts` | Permute all four placements. Test short, delivered and answered phases. Drop H05 if the answer arrives within seven seconds. |
| `ward-circuit-lines` | Select the next reachable switch | `voice/circuit.ts`, `voice/circuit.test.ts` | Simulate both orders, missing gallery, no court and empty hall. At 19.9 s block the repeated hint. At 20 s permit it only if still needed. |
| `ward-partner-lines` | Resolve side and speaker | `voice/partnerLines.ts`, `voice/partnerLines.test.ts` | Rotate across a door and lose sight before onset. Suppress the stale take. Reacquire on the other side and verify the full matching phrase. |
| `ward-rescue-lines` | Time the blackout exchange | `voice/rescue.ts`, `voice/rescue.test.ts` | Cross 1.10, 5.10 and 7.75 s at three frame rates. Keep R02 in darkness. Refuse the belt line without a rescuer. |
| `trial-speech-priority` | Settle simultaneous calls | `voice/priority.ts`, `voice/priority.test.ts` | Submit rear, dry and routine in all six orders. Rear wins every time. A reload invalidates dry. Disposal drops pending speech. |
| `trial-take-audit` | Validate the recording sheet | `voice/takes.ts`, `voice/takes.test.ts` | Check unique ID plus variant, word and character caps, missing directions, and caption length via `hud.ts`. Reject a spoken prefix and reject P12 as a voiced take. |
