// The top-break service revolver. About 1.1 kg; a heavy slow bullet (~17 g at 200 m/s, ~4.2 N s).
// No stock: the wrists take the jab and the muzzle flips. The cases stay in the cylinder until the
// reload throws them out (viewmodel.ts decides when; this only says where they go).
import { registerTrenchGun } from '../registry.ts'
import { ROLE_WEAR, allRoles } from '../profiles.ts'

registerTrenchGun({
  id: 'pistol', base: true,
  wear: { ...allRoles(), worn: { ...ROLE_WEAR.worn, seed: 41, rough: 0.85 } },
  recoil: { mass: 1.1, impulse: 4.2, rise: 4.4, roll: 0.09, yaw: 0.06, stock: false },
  flash: { size: 0.13 },
  worldBrass: true,
  reflect: 0.9,
})
