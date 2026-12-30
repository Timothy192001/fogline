// The flamethrower: no report and no brass (its fire is the game's own), only the worn steel and
// the push of the jet.
import { registerTrenchGun } from '../registry.ts'
import { ROLE_WEAR } from '../profiles.ts'

registerTrenchGun({
  id: 'flamer', base: true,
  wear: { steel: ROLE_WEAR.steel, worn: ROLE_WEAR.worn, dark: ROLE_WEAR.dark, brass: ROLE_WEAR.brass, grip: ROLE_WEAR.grip, sling: ROLE_WEAR.sling },
  recoil: { mass: 9, impulse: 0.4, rise: 0.03, roll: 0.01, yaw: 0.01, stock: true },
  flash: null,
  worldBrass: false,
  reflect: 0.5,
})
