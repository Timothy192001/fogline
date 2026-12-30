// The trench submachine gun. About 4.6 kg firing pistol rounds (~8 g at 380 m/s, ~3.4 N s).
import { registerTrenchGun } from '../registry.ts'
import { allRoles } from '../profiles.ts'

registerTrenchGun({
  id: 'smg', base: true,
  wear: allRoles(),
  recoil: { mass: 4.6, impulse: 3.4, rise: 0.4, roll: 0.03, yaw: 0.025, stock: true, climb: 0.2, rattle: 0.0018 },
  flash: { size: 0.15 },
  worldBrass: true,
  reflect: 0.8,
})
