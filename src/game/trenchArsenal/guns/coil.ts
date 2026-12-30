// The Storm Coil: its glass and copper are its own; only the stock steel parts get the shared wear.
// No powder, so no flash and no brass.
import { registerTrenchGun } from '../registry.ts'
import { ROLE_WEAR } from '../profiles.ts'

registerTrenchGun({
  id: 'coil', base: true,
  wear: { steel: ROLE_WEAR.steel, worn: ROLE_WEAR.worn, dark: ROLE_WEAR.dark, wood: ROLE_WEAR.wood, grip: ROLE_WEAR.grip },
  recoil: { mass: 6, impulse: 0.5, rise: 0.06, roll: 0.03, yaw: 0.02, stock: true },
  flash: null,
  worldBrass: false,
  reflect: 0.5,
})
