# FOGLINE — Style Guide (Stage 0)

Source: `reference/reference.mp4` — a 7-second phone screen-recording of a social-media reel
showing alpha gameplay of a commercial zombie game. Frames: `reference/frames/` (1 per 2 s, as
the plan asks) and `reference/dense/` (2 per second, for closer study).

> **Rule:** the video is a target for *mood and realism only*. We copy nothing from it — no
> characters, models, logos, UI, text overlays or game name. Everything in Fogline is original
> or CC0.

## What the video actually shows (and doesn't)

| Seen in the video | NOT in the video (we design these ourselves) |
|---|---|
| Night, near-black sky, dark woods | A trench, sandbags, duckboards, barbed wire |
| A huge wall of fire / explosion engulfing zombies (0–3.5 s) | First-person view (video is **third-person over-the-shoulder**) |
| Pale zombies standing still as silhouettes deep in the dark (3.5–7 s) | Gore, blood, limb loss |
| A survivor aiming a scoped rifle; simple white "+" crosshair | Hit markers, ammo counter, wave counter |
| Long grass, tall tree trunks, low key lighting | Fog banks (it's darkness doing the job fog will do for us) |

**Takeaway:** the feel to steal is *"dark, realistic, small human vs. pale shapes in the
gloom, with violent bursts of warm light."* Fogline puts that in a WW1 trench with fog.

## 0.3.1 Colour palette

Sampled from frames (`#` = measured), then adapted for a muddy trench (`~` = designed).

| Use | Hex | Note |
|---|---|---|
| Night sky (top) | `#0a0a0a` # | Almost pure black; for Fogline use dusk instead → |
| Dusk sky (Fogline) | `#2b3036` ~ → horizon `#5a5f5c` ~ | Overcast grey-blue, readable on phones |
| Fog | `#6b706a` ~ near, `#4a4f4c` ~ far | Grey-green, not white |
| Shadows / deep dark | `#0e0f11` # `#0f0b14` # | Never crush to pure black on phones |
| Foliage / grass in dark | `#20281d` # | Dead, desaturated green |
| Tree bark lit | `#6c634e` # `#46423b` # | Grey-brown |
| Wet mud | `#3a2f24` ~ / dry ridge `#5b4a38` ~ | |
| Uniform wool (khaki-olive) | `#5c5638` ~ / worn `#6e6648` ~ | |
| Zombie skin | `#9a9a86` ~ (video zombie reads pale grey-beige) → decayed `#7d8570` ~ | Pale so it pops out of fog |
| Blood fresh | `#6e0a0a` ~ / dried `#3a0d0b` ~ | Dark, not cartoon red |
| Fire / flash core | `#fff2c0` ~ → `#ffb347` ~ → `#7f432b` # → smoke `#2e1816` # | Muzzle flash uses same ramp |

## 0.3.2 Lighting
- Video: night, single cool fill + huge warm local sources (fire). Hard contrast.
- Fogline: **late dusk, overcast**. Low sun (~8° elevation) behind heavy cloud → very soft
  shadows, low intensity (cool `#9aa4b0` key). Warm light only from lanterns, muzzle flashes,
  flares and fire. ACES tone mapping, slight bloom only on flashes/flares/fire.
- Fog: exponential, grey-green; light over the trench, **thick in no-man's-land** (zombies
  visible as silhouettes at ~35–60 m, gone by ~90 m). Fog thickens each wave.

## 0.3.3 Camera
- Video is third-person, ~55–60° vertical FOV, low shoulder-height camera; very little bob.
- Fogline (per plan): first-person, 70° FOV (phones portrait/landscape safe), aim-down-sights
  zooms to ~40°. Subtle head bob (2–3 cm), gun lower-right of screen. Recoil: sharp upward kick
  + small camera shake, recovers in ~0.25 s. Rifle is heavy — slow sway.

## 0.3.4 Zombie look
- Video zombies: pale, near-naked/grey-clothed, **standing still or slow-shambling** in the
  dark, readable only by their pale skin against black. That's the key trick.
- Fogline: dead soldiers. Grey-green pale skin, sunken dark eyes, torn mud-caked uniforms,
  some with helmets. Mostly slow shamble with lurching weight shifts; runners and crawlers mixed in.

## 0.3.5 Gore (designed — not shown in video)
- Blood spray: short cone in bullet direction, dark red droplets, falls fast (heavy).
- Decals: dark irregular splats on zombie, ground and trench walls; dry darker over time.
- Limb loss: limb flies a short distance, lands and stays; stump = dark red flesh disc with a
  pale bone nub. Brief gush (~1 s). Settings: Full / Reduced / Off.

## 0.3.6 Trench look (designed)
- ~2 m deep, straight. Walls: vertical timber planks + stacked sandbags at the lip. Floor:
  duckboards over standing water. Fire step ~0.6 m high. Lip has sandbags; beyond it, wire on
  pickets, shell craters, dead splintered trees (the video's tall bare trunks are a good mood
  reference), all fading into fog.

## 0.3.7 HUD feel
- Video: almost no HUD — just a thin white "+" crosshair. That restraint is the feel.
- Fogline: minimal, thin, white/off-white, semi-transparent. Small ammo + wave text in corners,
  hit markers are quick thin X's (white hit, red kill, bigger for headshot). Red edge vignette
  when hurt. Nothing bright or cartoony.
