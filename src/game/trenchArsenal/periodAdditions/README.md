# Period additions (trench mode)

Two original WW1-period guns for the trench game, and period gun sounds with open-trench and dugout
echoes. The entry point is `../periodAdditions.register.ts` (`installPeriodAdditions`).

| Gun | Rides on | Ammunition | What changes |
| --- | --- | --- | --- |
| Cavalry carbine | `rifle` (its model, bolt and clip animations, rack ammunition) | rifle rounds, stripper clips | 5 rounds, quicker swap, less spread from the hip, harder kick, big flash and bang, less reach. The model is shortened by a fifth, with a front sight hood, a muzzle collar, and a saddle bar and ring. |
| Long officer's pistol | `semi` | pistol rounds, box magazine | 8 rounds, reach to 120 m, a long fixed barrel with a tangent ramp and front blade (the muzzle flash moves out to it). |
| ...with its shoulder stock | `semi` | as above | Two hands, the stock at the shoulder: three quarters of the hip spread, half the aimed spread, about half the kick; slower to bring up. Clipped on and off at a peg in the HQ dugout. |

New `GunId` values would need edits in every `Record<GunId, ...>` (view model holds, Armourer, racks,
pickups, model builder). So each addition is a variant: a `GunDef` with its base gun's `id`, picked out by
its report name (`sound`), which the Armourer's upgrade and the weapon mods keep.

## How you get them

Through the existing pickup flow (`ground.ts`): `installPeriodAdditions` lays the carbine on the
support trench's duckboards (x -22) and the officer's pistol on the floor of the HQ dugout, under the
peg its stock hangs from. Each find has the usual TAKE prompt. If you already carry its base gun, the
gun you had is left lying where the find was. A carried variant that you drop or swap away is laid
down looking like itself. The stock uses the existing use key or context button. There are no new
controls and no new HUD buttons.

## Sounds (`sounds.ts`, `synth.ts`, `echo.ts`)

Every name is new and starts with `period_`. Nothing in `sfx.ts` `SFX` or `RECORDED`, and no alias
in `audio.ts`, is redefined.

- `period_carbine` and `period_officer`: dry reports. `combat.ts` plays a gun's `def.sound` for each player shot.
- `period_echo_trench` and `period_echo_dugout`: played after a period report, chosen by where you stand (`echo.ts`). The engine already adds the plank-wall slaps (0 to 0.22 s) while you are enclosed. So the trench echo is silent until 0.24 s and adds the long roll off no-man's-land. The dugout echo stays under 500 Hz in the window where the engine's slaps play. The trench game's other gunshots keep their own tails and get no extra echo.
- The action set: `period_bolt_lift`, `period_bolt_draw`, `period_bolt_push`, `period_bolt_turn`, `period_cyl_open`, `period_cyl_eject`, `period_cyl_spin`, `period_cyl_close`, `period_pump_back`, `period_pump_fwd`, `period_pan_latch`, `period_pan_lift`, `period_pan_seat`, `period_pan_advance` and `period_stock_clip`. The view model still cues its own recorded `bolt_*`, `pump_*` and `revolver_*` sounds. These names are for the period animation steps to cue in their place. Here only `period_stock_clip` is played (by the peg).

On low quality fewer takes are made. They are defined with the audio manager 40 ms apart, so the
first tap does not stall.

## Remaining integration (outside this step's allowed paths)

Nothing in the game imports `periodAdditions.register.ts` yet. This step could only add files here
and additive entries in `rules/guns.ts`, so the guns are unreachable until one call is added in
`src/game/game.ts`, after `this.ground` is created (and in the modes that have the trench network
and the HQ dugout):

```ts
import('./trenchArsenal/periodAdditions.register.ts').then((m) => {
  this.period = m.installPeriodAdditions({ audio: this.audio, vm: this.combat.vm, ground: this.ground,
    interact: this.interact, scene: this.stage.scene, camera: this.stage.camera })
})
```

Then `this.period?.reset()` after `this.ground.clear()` at a round's start, and `this.period?.dispose()`
when the mode is left. `HOST_FITS` in `runtime.ts` makes tsc check that these game objects fit the host.

Known limits:
- The Crate and the racks still give the standard guns. A rack's ammunition fills a carried variant.
- A campaign's Last Stand kit is saved as gun ids, so a variant comes back as its base gun.
- The third-person body carries the base model.
