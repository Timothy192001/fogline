// The sniper's rifle: the service rifle with a telescope, a touch heavier, the wood more handled.
import { registerTrenchGun } from '../registry.ts'
import { ROLE_WEAR, allRoles } from '../profiles.ts'

registerTrenchGun({
  id: 'scoped', base: true,
  wear: { ...allRoles(), wood: { ...ROLE_WEAR.wood, seed: 13, rough: 0.92 } },
  recoil: { mass: 4.6, impulse: 11.5, rise: 1.6, roll: 0.05, yaw: 0.04, stock: true },
  flash: { size: 0.24 },
  worldBrass: true,
  reflect: 0.85,
})
