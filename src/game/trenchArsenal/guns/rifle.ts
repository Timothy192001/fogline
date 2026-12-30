// The bolt-action service rifle: walnut furniture, blued barrel and bands, a worn bright bolt.
// About 4 kg; a full-power rifle round (about 11 g at 740 m/s plus the gas, ~11.5 N s).
import { registerTrenchGun } from '../registry.ts'
import { allRoles } from '../profiles.ts'

registerTrenchGun({
  id: 'rifle', base: true,
  wear: allRoles(),
  recoil: { mass: 4.0, impulse: 11.5, rise: 1.7, roll: 0.06, yaw: 0.04, stock: true },
  flash: { size: 0.24 },
  worldBrass: true,
  reflect: 0.85,
})
