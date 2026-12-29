import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import { fitFiringHand, fitRack, fitSupport } from '../arsenal/realPistolShape/contact.ts'
import { surfaceTile } from '../arsenal/realPistolShape/finish.ts'
import { batchGlove } from '../arsenal/realPistolShape/gloveBatch.ts'
import { makeServicePistol } from '../arsenal/realPistolShape/model.ts'
import { layout, mm } from '../arsenal/realPistolShape/profile.ts'

type Model = ReturnType<typeof makeServicePistol>
type Cleanup = () => void

function publish(rig: THREE.Object3D, root: THREE.Object3D, model: Model, undo: Cleanup[]) {
  const data = rig.userData
  if (data.foglineGun != null) return
  const previous = Object.getOwnPropertyDescriptor(data, 'foglineGun')
  const { muzzle, ejectPort, slide, magazine } = model
  const anchors = { id: 'pistol', root, slide, muzzle, ejectPort, magazine }
  // Object3D.clone serializes userData. Keep these live references out of JSON.
  if (previous && !previous.configurable) return
  Object.defineProperty(data, 'foglineGun', { value: anchors, configurable: true, writable: true, enumerable: false })
  undo.push(() => {
    if (data.foglineGun !== anchors) return
    if (previous) Object.defineProperty(data, 'foglineGun', previous)
    else delete data.foglineGun
  })
}

function hide(mesh: THREE.Mesh, undo: Cleanup[]) {
  if (!mesh.visible) return
  mesh.visible = false
  undo.push(() => { mesh.visible = true })
}

function mountPreferred(rig: THREE.Object3D, low: boolean, undo: Cleanup[], tile: THREE.DataTexture) {
  const grip = rig.getObjectByName('Grip')
  const pistol = grip?.getObjectByName('Pistol')
  const slide = pistol?.getObjectByName('Slide')
  const seated = pistol?.getObjectByName('Seated magazine')
  if (!grip || !pistol || !slide || !seated) return

  // Unnamed fixed batches and pivots from buildPistol. Match their structure
  // and their local origins so flash planes, lights and sibling kit survive.
  const fixed = pistol.children.find(c => c instanceof THREE.Group && !c.name &&
    c.position.lengthSq() === 0 && c.children.some(m => m instanceof THREE.Mesh && m.material.bumpMap))
  const upper = slide.children.find(c => c instanceof THREE.Group && !c.name)
  const trigger = pistol.children.find(c => c instanceof THREE.Group && c.position.z === -0.052)
  const button = pistol.children.find(c => c instanceof THREE.Mesh && c.position.z === -0.024)
  const steel = upper?.children.find(c => c instanceof THREE.Mesh && c.material.isMeshStandardMaterial)
  if (!fixed || !upper || !trigger || !(button instanceof THREE.Mesh) || !(steel instanceof THREE.Mesh)) return

  const gun = makeServicePistol({ steel: steel.material, tile })
  undo.push(gun.dispose)
  for (const group of [fixed, upper, trigger]) {
    for (const mesh of group.children) if (mesh instanceof THREE.Mesh && !mesh.name) hide(mesh, undo)
  }
  // The release itself is a Mesh. Suppress only its draw, keeping its
  // animated transform and descendants visible.
  const silent = new THREE.MeshBasicMaterial({ visible: false })
  const original = button.material
  button.material = silent
  undo.push(() => { button.material = original; silent.dispose() })
  pistol.add(gun.root)
  slide.add(gun.slide)
  trigger.add(gun.trigger)
  gun.trigger.position.setScalar(0)
  button.add(gun.release)
  gun.release.position.setScalar(0)

  const falling = rig.children.find(c => c.children.some(m => m.name === 'round'))
  for (const holder of [seated, falling]) {
    if (!holder) continue
    // Leave the loaded/empty top round and the host's matrix untouched.
    for (const mesh of holder.children) if (mesh instanceof THREE.Mesh && !mesh.name) hide(mesh, undo)
    const body = holder === seated ? gun.magazine : gun.magazine.clone()
    body.position.setScalar(0)
    body.rotation.set(0, 0, 0)
    holder.add(body)
    if (body !== gun.magazine) undo.push(() => body.removeFromParent())
  }
  const right = grip.getObjectByName('Right glove'), left = grip.getObjectByName('Left glove')
  const restore = right && fitFiringHand(right)
  if (restore) undo.push(restore)
  const support = left && fitSupport(left)
  if (support) undo.push(support.dispose)
  const sleeves = rig.children.filter(c => c.name === 'sleeve' && c instanceof THREE.Mesh)
  const rack = left && support && sleeves.length === 2 && left.parent === grip && grip.parent === rig
    ? fitRack(grip, left, sleeves[1]) : undefined
  if (rack) undo.push(rack.restore)
  if (low) {
    for (const name of ['Right glove', 'Left glove']) {
      const hand = grip.getObjectByName(name)
      if (hand) undo.push(batchGlove(hand))
    }
  }
  publish(rig, pistol, gun, undo)
  return { support, rack }
}

function mountFallback(rig: THREE.Object3D, undo: Cleanup[], tile: THREE.DataTexture) {
  const frame = rig.getObjectByName('Pistol frame')
  const slide = rig.getObjectByName('Pistol slide')
  const mag = rig.getObjectByName('Pistol magazine')
  if (!(frame instanceof THREE.Mesh && slide instanceof THREE.Mesh && mag instanceof THREE.Mesh) || !frame.parent) return
  const gun = makeServicePistol({ fallback: true, pulse: frame.material.uniforms?.pulse, tile })
  undo.push(gun.dispose)
  const silent = new THREE.MeshBasicMaterial({ visible: false })
  undo.push(() => silent.dispose())
  for (const mesh of [frame, slide, mag]) {
    const original = mesh.material
    mesh.material = silent
    undo.push(() => { mesh.material = original })
  }
  // makePistol draws in mm under its own camera compression. Inherit its
  // travel and the visibility controlled by magazineDrop, including dry lock.
  const { offsetY } = layout(true)
  frame.add(gun.root)
  slide.add(gun.slide)
  mag.add(gun.magazine)
  gun.root.position.y = gun.slide.position.y = offsetY
  gun.magazine.position.setScalar(0)
  gun.magazine.rotation.set(0, 0, 0)
  for (const node of [gun.root, gun.slide, gun.magazine]) node.scale.setScalar(1 / mm)
  publish(rig, frame.parent, gun, undo)
}

export function registerBodycamModule(api: BodycamAPI) {
  const undo: Cleanup[] = []
  let contact: ReturnType<typeof mountPreferred>
  api.register({
    order: 31,
    onInit() {
      // singlePistol still owns arbitration, including a temporary fallback
      // when the preferred grip is hidden. No second pose or effects loop.
      const rigs = api.camera.children.filter(c => c.name === 'Bodycam viewmodel' || c.name === 'Bodycam pistol')
      if (!rigs.length) return
      const tile = surfaceTile()
      undo.push(() => tile.dispose())
      for (const rig of rigs) {
        if (rig.name === 'Bodycam viewmodel') contact = mountPreferred(rig, api.settings.quality === 'low', undo, tile)
        else mountFallback(rig, undo, tile)
      }
    },
    onUpdate() { contact?.support?.update() },
    onBeforeRender({ weapon }) {
      if (weapon.reloadRemaining > 0 && weapon.reloadTime > 0) {
        contact?.rack?.apply(1 - weapon.reloadRemaining / weapon.reloadTime, weapon.ammo === 0, api.camera.near)
      }
    },
    onAfterRender() { contact?.rack?.restore() },
    dispose() {
      contact = undefined
      while (undo.length) undo.pop()!()
    },
  })
}
