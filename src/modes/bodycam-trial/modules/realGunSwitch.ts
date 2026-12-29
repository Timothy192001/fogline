import * as THREE from 'three'
import type { BodycamAPI, BodycamContext, BodycamState } from '../registry.ts'
import { PISTOL_ROOT, VIEWMODEL_ROOT, showsGrip } from './singlePistol.ts'
import { createLoadout, defaults, gunSpec, type GunSpec } from '../arsenal/realGunSwitch/handling.ts'
import { bindSwap } from '../arsenal/realGunSwitch/input.ts'
import { createImpacts } from '../arsenal/realGunSwitch/impacts.ts'
import { reserveNames, type Reserve } from '../arsenal/realGunSwitch/models.ts'
import { createReserve } from '../arsenal/realGunSwitch/reserve.ts'

interface Rig {
  root: THREE.Object3D
  update(dt: number, state: BodycamState, action: { active: boolean; switching: boolean; lower: number }): void
  onShot(state: BodycamState): void
  onReload(state: BodycamState): void
  dispose(): void
}

interface Registration {
  id: string
  name: string
  spec: Partial<GunSpec>
  create(ctx: BodycamContext): Rig
}

interface Arsenal {
  guns: Record<string, Registration>
  active: string
}

function notify(id: string, event: 'switch' | 'shot' | 'reload') {
  window.dispatchEvent(new CustomEvent('fogline-arsenal', { detail: { id, event } }))
}

export function registerBodycamModule(api: BodycamAPI) {
  const { camera, scene, state, reducedMotion } = api
  const loadout = createLoadout(state.weapon)
  const rigs = new Map<Registration, Rig>()
  const backups: Registration[] = []
  const slots = ['pistol', ...Object.keys(reserveNames)]
  const action = { active: true, switching: false, lower: 0 }
  let arsenal: Arsenal, created = false, disposed = false
  let active: Rig | undefined, pending: Registration | undefined
  let unbind: (() => void) | undefined
  let impacts: ReturnType<typeof createImpacts> | undefined
  const hidden: THREE.Object3D[] = [], extras: THREE.Object3D[] = []
  const position = new THREE.Vector3(), rotation = new THREE.Quaternion()
  const swing = new THREE.Quaternion(), angles = new THREE.Euler()
  let posed: THREE.Object3D | undefined

  function select(slot: number, direction: number) {
    if (disposed || state.player.down || state.dark || loadout.switching || state.weapon.reloadRemaining) return
    const ids = slots.concat(Object.keys(arsenal.guns).filter(id => !slots.includes(id)).sort())
    const id = slot ? ids[slot - 1] : ids[(ids.indexOf(loadout.active) + direction + ids.length) % ids.length]
    if (id === loadout.active) return
    const entry = id === 'pistol' ? undefined : arsenal.guns[id]
    if (!entry && id !== 'pistol') return
    if (entry && !rigs.has(entry)) {
      // Create on first use only. An optional factory may attach its own root.
      try {
        const rig = entry.create(api)
        rig.root.visible = false
        if (!rig.root.parent) camera.add(rig.root)
        rigs.set(entry, rig)
      } catch (error) {
        console.warn('Bodycam Trial could not equip', id, error)
        return
      }
    }
    if (loadout.select(id, entry ? gunSpec(id, entry.spec) : defaults.pistol)) pending = entry
  }

  function connect() {
    // All onInit hooks have now run, including those ordered after zombies.
    for (const id of Object.keys(reserveNames) as Reserve[]) {
      if (arsenal.guns[id]) continue
      const fallback = { id, name: reserveNames[id], spec: defaults[id],
        create: (ctx: BodycamContext) => createReserve(id, ctx) }
      backups.push(fallback)
      arsenal.guns[id] = fallback
    }
    for (const node of scene.children) {
      if (node.name === 'Spent cases' || node.name === 'Gun smoke' || node.name === 'Spent magazines' ||
        node.name === 'Spent magazine rounds' || (node instanceof THREE.Sprite &&
        node.material.color.getHex() === 0x8f8c84 && node.material.map?.image?.width === 64)) extras.push(node)
    }
    unbind = bindSwap(api.ui, api.settings.keys, select)
  }

  function hide(node: THREE.Object3D) {
    if (!node.visible) return
    hidden.push(node)
    node.visible = false
  }

  function restore() {
    if (posed) {
      posed.position.copy(position)
      posed.quaternion.copy(rotation)
      posed = undefined
    }
    for (const node of hidden) node.visible = true
    hidden.length = 0
  }

  function draw() {
    restore()
    let preferred: THREE.Object3D | undefined, fallback: THREE.Object3D | undefined
    for (const node of camera.children) {
      if (node.name === VIEWMODEL_ROOT && showsGrip(node)) preferred = node
      if (node.name === PISTOL_ROOT && node.visible) fallback = node
    }
    if (active) {
      if (preferred) hide(preferred)
      if (fallback) hide(fallback)
      for (const node of extras) hide(node)
      if (state.player.down || state.dark) hide(active.root)
    }
    const root = active?.root ?? preferred ?? fallback
    const amount = loadout.lower
    if (!root?.visible || !amount || state.player.down) return
    posed = root
    position.copy(root.position)
    rotation.copy(root.quaternion)
    // Rotate about the lens so the hands travel with the gun even on rigs
    // whose root is at the camera. Keep roll and lateral travel out of reduced motion.
    const tilt = reducedMotion ? 0 : amount
    swing.setFromEuler(angles.set(-0.46 * tilt, -0.08 * tilt, -0.14 * tilt))
    root.position.applyQuaternion(swing)
    root.position.y -= amount * (reducedMotion ? 0.19 : 0.13)
    root.quaternion.premultiply(swing)
    if (amount > 0.96) hide(root)
  }

  function dispose() {
    if (disposed) return
    disposed = true
    restore()
    unbind?.()
    impacts?.dispose()
    loadout.restore()
    if (arsenal) {
      arsenal.active = 'pistol'
      for (const entry of backups) if (arsenal.guns[entry.id] === entry) delete arsenal.guns[entry.id]
      if (created && !Object.keys(arsenal.guns).length && scene.userData.foglineArsenal === arsenal) {
        delete scene.userData.foglineArsenal
      }
    }
    for (const rig of rigs.values()) {
      rig.root.visible = false
      rig.root.removeFromParent()
      rig.dispose()
    }
    rigs.clear()
    active = pending = undefined
  }

  api.register({
    order: 4,
    onInit() {
      created = !scene.userData.foglineArsenal
      arsenal = scene.userData.foglineArsenal ??= { guns: {}, active: 'pistol' }
      arsenal.active = 'pistol'
      impacts = createImpacts(scene, camera)
    },
    onUpdate(dt) {
      if (disposed) return
      if (!unbind) connect()
      if (loadout.update(dt)) {
        if (active) active.root.visible = false
        active = pending && rigs.get(pending)
        arsenal.active = loadout.active
        notify(arsenal.active, 'switch')
        const text = pending?.name ?? 'Pistol'
        window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text, duration: 1.1, live: true } }))
        pending = undefined
      }
      if (active) {
        action.lower = loadout.lower
        action.switching = loadout.switching
        active.update(dt, state, action)
        active.root.visible = true
      }
    },
    onShot() {
      if (disposed) return
      loadout.shot()
      active?.onShot(state)
      notify(loadout.active, 'shot')
      if (active) impacts!.begin(loadout.spec, state.zombies)
    },
    onReload() {
      if (disposed) return
      active?.onReload(state)
      notify(loadout.active, 'reload')
    },
    dispose,
  })
  api.register({ order: 11, onShot() { impacts?.finish() }, dispose })
  // Hide pistol-only objects for the draw, leaving their animation owners
  // and singlePistol's own visibility snapshot intact between frames.
  api.register({ order: 898, onBeforeRender() { if (!disposed) draw() }, onAfterRender: restore, dispose })
}
