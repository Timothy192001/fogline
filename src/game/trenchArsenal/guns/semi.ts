// The self-loading pistol. About 1.1 kg; a big slow pistol round (~15 g at 255 m/s, ~4.3 N s).
import { registerTrenchGun } from '../registry.ts'
import { allRoles } from '../profiles.ts'

registerTrenchGun({
  id: 'semi', base: true,
  wear: allRoles(),
  recoil: { mass: 1.1, impulse: 4.3, rise: 3.6, roll: 0.08, yaw: 0.05, stock: false },
  flash: { size: 0.11 },
  worldBrass: true,
  reflect: 0.9,
})
