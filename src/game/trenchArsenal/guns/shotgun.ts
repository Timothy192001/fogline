// The pump trench shotgun. About 3.6 kg; a full shot load (~32 g at 400 m/s plus the wad and gas,
// ~15 N s): the hardest shove of the lot.
import { registerTrenchGun } from '../registry.ts'
import { allRoles } from '../profiles.ts'

registerTrenchGun({
  id: 'shotgun', base: true,
  wear: allRoles(),
  recoil: { mass: 3.6, impulse: 15, rise: 2.4, roll: 0.07, yaw: 0.05, stock: true },
  flash: { size: 0.28 },
  worldBrass: true,
  reflect: 0.8,
})
