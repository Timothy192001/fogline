import type { BodycamAPI } from '../registry.ts'
import { findWell, fumble, shake, steady } from '../reloadFumble.ts'
import { VIEWMODEL_ROOT } from './singlePistol.ts'

/** Lets a zombie's blow spoil a reload. The pistol, the hands, their sounds and
 * the chest camera all read the weapon's one timer, so moving that moves them
 * together. */
export function registerBodycamModule({ camera, reducedMotion, register, state: { weapon } }: BodycamAPI): void {
  let nerves = steady()
  const struck = () => shake(nerves, weapon)
  const viewmodel = () => camera.children.find(o => o.name === VIEWMODEL_ROOT)

  register({
    order: -95, // the host has just run the timer, and nothing has read it yet
    onInit() { window.addEventListener('bodycam:struck', struck) },
    onReload() { nerves = steady() },
    onUpdate(dt) {
      const { remaining, caught } = fumble(nerves, weapon, dt)
      weapon.reloadRemaining = remaining
      if (caught) window.dispatchEvent(new CustomEvent('bodycam:fumble'))
      const rig = viewmodel()
      if (rig) rig.userData.nudge = nerves.age >= 0 && remaining > 0 ? findWell(nerves.age, reducedMotion) : undefined
    },
    dispose() {
      window.removeEventListener('bodycam:struck', struck)
      delete viewmodel()?.userData.nudge
    },
  })
}
