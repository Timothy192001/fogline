import * as THREE from 'three'
import { createEffects } from '../arsenal/realGunFire/effects.ts'
import { FireEvents, FireMotion } from '../arsenal/realGunFire/motion.ts'
import { connectRig, legacyEffects } from '../arsenal/realGunFire/rig.ts'
import type { BodycamAPI } from '../registry.ts'

/** The current corridor has a single flat floor. Cache its world height.
 * For stepped surfaces, probe under the case rather than under the wearer. */
function ground(scene: THREE.Scene) {
  const floors: THREE.Mesh[] = []
  // The asylum streams in after module init, replacing the scaffold.
  let children = -1, flat: number | undefined
  const bounds = new THREE.Box3()
  function findFloors() {
    children = scene.children.length
    floors.length = 0
    scene.traverseVisible(o => {
      if (o instanceof THREE.Mesh && /\b(floor|stairs|treads|landing)\b/i.test(o.name)) floors.push(o)
    })
    flat = floors.length === 1 && floors[0].name === 'Asylum floor'
      ? bounds.setFromObject(floors[0]).max.y : undefined
  }
  const ray = new THREE.Raycaster()
  ray.ray.direction.set(0, -1, 0)
  const hits: THREE.Intersection[] = []
  return (x: number, y: number, z: number, fallback: number) => {
    if (scene.children.length !== children) findFloors()
    if (flat !== undefined) return flat
    if (!floors.length) return fallback
    hits.length = 0
    ray.ray.origin.set(x, y + 0.18, z)
    ray.intersectObjects(floors, false, hits)
    return hits[0]?.point.y ?? fallback
  }
}

export function registerBodycamModule(api: BodycamAPI) {
  const { scene, camera, reducedMotion } = api
  const low = api.settings.quality === 'low' || api.settings.quality === 'auto'
  const events = new FireEvents()
  const motion = new FireMotion()
  const rotation = new THREE.Quaternion()
  let preferred: ReturnType<typeof connectRig>, fallback: ReturnType<typeof connectRig>
  let effects: ReturnType<typeof createEffects> | undefined
  let legacy: THREE.Object3D[] = []
  let elapsed = 0
  const hidden: THREE.Object3D[] = []
  function hide(object: THREE.Object3D) {
    if (!object.visible) return
    hidden.push(object)
    object.visible = false
  }
  function restore() {
    preferred?.restore()
    fallback?.restore()
    for (const o of hidden) o.visible = true
    hidden.length = 0
  }
  function arsenal(e: Event) {
    const detail = (e as CustomEvent).detail
    if (detail) events.notify(detail.id, detail.event)
  }

  api.register({
    order: 910, // after singlePistol and the downed-player visibility pass
    onInit() {
      const view = camera.getObjectByName('Bodycam viewmodel')
      const pistol = camera.getObjectByName('Bodycam pistol')
      if (view) preferred = connectRig(view, true, low)
      if (pistol) fallback = connectRig(pistol, false, low)
      if (!preferred && !fallback) return
      legacy = legacyEffects(scene, view)
      const lamp = scene.getObjectByName('Body flashlight')
      effects = createEffects({ scene, reducedMotion, floorAt: ground(scene),
        beam: lamp instanceof THREE.SpotLight ? lamp : undefined })
      window.addEventListener('fogline-arsenal', arsenal)
    },
    onShot() { events.hostFire() },
    onUpdate(dt) { elapsed = dt },
    onBeforeRender({ weapon, player }) {
      if (!effects) return
      restore()
      const rig = player.down ? undefined : preferred?.visible(camera) ? preferred : fallback?.visible(camera) ? fallback : undefined
      events.consume()
      const fired = events.fired && !!rig
      motion.update(elapsed, events.active, fired, weapon.ammo === 0, reducedMotion, events.fromHost, rig === fallback)
      for (const object of legacy) hide(object)
      const scale = rig?.apply(motion, weapon.reloadRemaining > 0, hide, effects.muzzle, effects.port, rotation)
      effects.update(elapsed, rotation, events.active, motion, fired, rig ? events.count : 0,
        player.velocity, player.position.y, scale ?? 0)
    },
    onAfterRender: restore,
    dispose() {
      window.removeEventListener('fogline-arsenal', arsenal)
      restore()
      preferred?.dispose()
      fallback?.dispose()
      effects?.dispose()
      effects = undefined
    },
  })
}
