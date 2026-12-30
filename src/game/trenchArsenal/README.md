# Trench arsenal

The shared realistic gun system (`src/shared/arsenal/`) adapted to the WW1 trench game's first-person
guns (`src/game/viewmodel.ts`). The view model loads `index.ts` with `import()`. Until it has loaded,
if it fails, or with `?stockguns` in the address, the trench guns keep their stock look and feel.

| File | What it does |
| --- | --- |
| `index.ts` | The adapter. It lays the shared wear over the held gun's stock materials. It binds the shared reflections to the world's lights, places the shared flash and smoke in the world over the view model's muzzle, and throws spent cases into the world with the shared case physics. Runtime errors fall back to stock. |
| `recoil.ts` | Weighted recoil for a gun held at the shoulder, built on the shared springs. Pure, no three. |
| `profiles.ts` | Types and the stock wear per material role (walnut, blued steel, brass, grips, sling). |
| `registry.ts` | `registerTrenchGun` and how entries merge. |
| `surface.ts` | Pure helpers: wear tile averages, the lens mapping between the two cameras, the floor estimate. |
| `guns/*.ts` | One file per period gun, each registering its own profile. `index.ts` loads the folder with `import.meta.glob`. |

## Adding or changing a period gun

Add a file to `guns/`. Nothing else needs editing.

```ts
// guns/rifle-muddy.ts: a later step's override (priority defaults to 10, applied over the base's 0)
import { registerTrenchGun } from '../registry.ts'

registerTrenchGun({
  id: 'rifle',
  wear: { wood: { rough: 1.15, seed: 19 }, sling: null }, // null puts a role back to the stock material
  recoil: { rise: 1.9 },
  flash: { size: 0.24 },
  decorate({ root, material }) {
    // optional: change the view model's gun; return a clean-up that undoes it
    return () => {}
  },
})
```

A new gun id needs a `base: true` entry with full recoil numbers: mass (kg), impulse (N s), rise, roll
and yaw (rad/s), and whether it has a stock. Overrides without a base leave the gun on its stock look.
Gun files must stay plain data (type-only `three` imports) so `trenchArsenal.test.ts` can load them in node.
