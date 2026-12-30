// The pan-fed light machine gun. About 12 kg, so a rifle round hardly moves it; the rattle and the
// slow climb under a long burst are what you feel. (Massive Swarm's belt-fed .50 keeps its own feel.)
import { registerTrenchGun } from '../registry.ts'
import { ROLE_WEAR, allRoles } from '../profiles.ts'

registerTrenchGun({
  id: 'mg', base: true,
  wear: { ...allRoles(), dark: { ...ROLE_WEAR.dark, seed: 57, rough: 1.2 } },
  recoil: { mass: 12, impulse: 11, rise: 0.5, roll: 0.03, yaw: 0.025, stock: true, climb: 0.15, rattle: 0.0022 },
  flash: { size: 0.2 },
  worldBrass: true,
  reflect: 0.5,
})
