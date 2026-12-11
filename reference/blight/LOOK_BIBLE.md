# Blighthold look bible
Thornwick: a walled English-style village in a late-medieval winter, at night, in river fog. Lit by the moon,
torches, braziers and the Beacon. The plague dead come out of the fields and the marsh. Grounded and
historically real: no fantasy glow, no saturated colour, no "filter" look. (Plan section 2.)

## Palette
| Use | Colour (sRGB) | Notes |
|---|---|---|
| Moonlight | `#9fb3d9` (about 4100 K pushed blue) | the only cool light; low, from behind the village (+z) |
| Night sky / fog | `#161b24` fog, zenith `#04050a` | blue-black; fog thicker low in the fields and marsh |
| Fire (torch, brazier, Beacon) | `#ff8a3a` (about 1900 K) | warm pools with dark gaps between them |
| Earth, mud | `#2b241d` to `#5a4a3a` | frozen mud, straw, cart ruts; frost specks `#bec8d7` |
| Stone | `#3e3d3a` to `#6d6a64` | limestone and rubble, damp dark at the foot, soot above brackets |
| Timber | `#2a1e14` to `#6b4a2e` | oak beams, split logs; new planks pale `#a3835c` |
| Cloth | undyed linen `#b9ad94`, wool browns/greys | dyes only madder red `#7a2a20`, woad blue `#34465e`, walnut brown `#4a3626` |
| Blood | fresh `#6a0d08`, dried `#2a0a06` | the only strong red besides a few dyed cloths |
| Dead skin | grey-green `#7e857a` to waxy `#a9a99a`, lividity `#4b3a4a` | |
Greens and browns stay desaturated. Deep reds only for blood and a few dyed cloths.

## Materials (what every surface is made of)
Skin (living, dead), nails, eyes, teeth, hair; linen, wool broadcloth, felted wool, quilted gambeson, hessian,
dyed wool; leather (vegetable-tanned, rawhide, black); mail; plate and forged steel; rust; oak, ash, yew,
split logs, planks, wattle and daub, lime wash, thatch, shingle, stone slate; coursed rubble, dressed limestone,
lime mortar; frozen and wet mud, straw, frost, cobbles, marsh water; fire, embers, smoke, fog.

## Realism target in numbers (measured on the Close-up Bench)
Texel density = texture pixels across 1 cm of surface. A 1024 px body texture on a 1.8 m person is about
2.5 texels/cm; a detail map tiling every 2 cm at 512 px adds 256 texels/cm of fine relief.
| Surface | Phone (Medium) | High | Ultra |
|---|---|---|---|
| Player hands / nails | 8 texels/cm (hands region) + detail map | 16 + detail | 40+ (4096 hero set) + detail |
| Player face | 8 + detail | 16 + detail | 40+ + detail |
| Other people | 2.5 | 5 | 5 + detail maps |
| Cloth / leather | 4 + weave detail (Medium on) | 8 + weave | 8 + weave at full strength |
| Weapon in hand | 10 | 20 | 40 (4096 hero) |
| Mail | rings in the normal map at ~9 mm ring size; rings read at 1 m on Ultra | | |
| Walls, ground | 2–4 + tiling detail | 4–8 | 8 + detail |
**Measured (Step 29, `tools/blight/texel-density.mjs`, texels/cm, area-weighted median over the cast; colour map):**
| Region | Low / Medium (1k set) | High (2k set, KTX2) | Ultra: player hero set | Ultra: everyone else |
|---|---|---|---|---|
| Face | 8.7 to 10.5 | 17.4 to 21 | **51 to 55** (2048x4096 face map) | 17.4 to 21 |
| Hands | 4.9 to 7.3 | 9.9 to 14.7 | **57 to 71** (4096x2048, a hand per half) | 9.9 to 14.7 |
| Forearm | 3.2 to 6.0 | 6.4 to 11.9 | 7.7 to 9.5 (body map, 2048) | 6.4 to 11.9 |
Per-model numbers: `reference/blight/29/texel-density.json`. The Ultra target (40+ on the player's face and hands)
is met. Medium hands (5 to 7) are under the 8 planned above: the body atlas gives hands little room. The hero
set's extra pixels are upscaled from the 2048 source, plus generated pores and creases; Steps 31 to 33 add the real
micro detail (pores, nails).

What should be visible at arm's length on Ultra: skin pores and fine wrinkles, the shine and half-moon of a
fingernail, dirt under the nails, stubble, eyelashes, wet eyes, fabric weave, stitching, mail rings at 1 m,
hammer marks and rust pits on plate, wood grain. On phones the same detail is baked into the textures so it
reads at play distance.

## Out of scope (honest limits of WebGL2 in a browser)
No ray tracing, no true subsurface scattering (a cheap wrap + red shadow edge instead), no strand hair
(hair cards), no film-quality cloth (a few Verlet pieces on High/Ultra, springs on Medium), no real-time GI
(baked probes + AO + a bounce trick). Ultra is desktop-only and opt-in.

## Grade
Restrained: tone mapping and exposure only, mild bloom on fire and the Beacon, light vignette, fine grain on
High/Ultra. No lens flare, no heavy chromatic aberration, no depth of field in play.
