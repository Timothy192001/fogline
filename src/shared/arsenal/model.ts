import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GRIP, WEAPON, gripAxis, magDrop, type WeaponFrame } from './handling.ts'
import type { Quality } from './finish.ts'
import { createPistolMaterials, type Kit } from './materials.ts'

// ---------------------------------------------------------------- baking

/** Merge every mesh under `root` into one mesh per
 * material, in root's space. The originals' geometries are disposed. */
function bake(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true)
  const inv = root.matrixWorld.clone().invert()
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>()
  root.traverse(o => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    let g = mesh.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld))
    if (g.index) g = g.toNonIndexed()
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name)
    const m = mesh.material as THREE.Material
    if (!byMaterial.has(m)) byMaterial.set(m, [])
    byMaterial.get(m)!.push(g)
    mesh.geometry.dispose()
  })
  const out = new THREE.Group()
  for (const [material, list] of byMaterial) {
    const merged = mergeGeometries(list, false)
    list.forEach(g => g.dispose())
    if (merged) out.add(new THREE.Mesh(merged, material))
  }
  return out
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geometry, material)
  m.position.set(x, y, z)
  m.rotation.set(rx, ry, rz)
  return m
}
const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2) * 0.999)
export interface Pistol {
  root: THREE.Group
  slide: THREE.Group
  trigger: THREE.Object3D
  release: THREE.Object3D
  /** Seated magazine (shown when a magazine is in the well). */
  seated: THREE.Group
  /** The bore's exit, the ejection port, and the magazine's seated frame, in gun space. */
  muzzle: THREE.Vector3
  port: THREE.Vector3
  magSeat: THREE.Matrix4
}

const BORE = 0.036
const SLIDE = { w: 0.0245, top: 0.052, bottom: 0.021, rear: 0.032, front: -0.157 }
const MUZZLE = [0, BORE, SLIDE.front - 0.004] as const
const PORT = [0.012, SLIDE.top - 0.004, -0.024] as const

/** A magazine. Magazine space: top of the feed lips at the origin, body down -Y,
 * front toward -Z. `loaded` shows the top round. */
export function buildMagazine(kit: Kit, loaded: boolean): THREE.Group {
  const g = new THREE.Group()
  const body = rbox(0.0205, 0.112, 0.031, 0.006).translate(0, -0.056, 0.001)
  g.add(new THREE.Mesh(body, kit.steel))
  // Witness holes down the back.
  for (let i = 0; i < 4; i++) g.add(mesh(new THREE.CircleGeometry(0.0018, 8), kit.dark, -0.01035, -0.03 - i * 0.017, 0.009, 0, -Math.PI / 2, 0))
  // Polymer base plate with a finger ledge at the front.
  g.add(mesh(rbox(0.0245, 0.011, 0.037, 0.0035), kit.polymer, 0, -0.1155, -0.0015))
  g.add(mesh(rbox(0.0235, 0.006, 0.008, 0.0025), kit.polymer, 0, -0.112, -0.0195))
  const top = new THREE.Group()
  top.add(mesh(new THREE.CylinderGeometry(0.0046, 0.0046, 0.0165, 10).rotateX(Math.PI / 2), kit.brass, 0, 0.004, 0.004))
  top.add(mesh(new THREE.SphereGeometry(0.0046, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), kit.copper, 0, 0.004, -0.0043))
  top.visible = loaded
  top.name = 'round'
  g.add(top)
  return g
}

export function buildPistol(kit: Kit): Pistol {
  const root = new THREE.Group()
  root.name = 'Pistol'

  // Frame: one bevelled side profile, extruded across the width.
  const frame = new THREE.Shape()
  const ax = Math.sin(GRIP.angle), ay = Math.cos(GRIP.angle)
  const P = (s: number, y: number) => new THREE.Vector2(s, y) // s = forward (-z)
  const pts = [
    P(-0.04, 0.019), P(0.152, 0.021), P(0.153, 0.004), P(0.082, 0.002),
    P(0.077, -0.004), P(0.073, -0.028), P(0.064, -0.034), P(0.03, -0.035), P(0.022, -0.03),
    P(0.022 - ax * 0.084, -0.03 - ay * 0.084),
    P(-0.03 - ax * 0.114, 0.006 - ay * 0.114),
    P(-0.03 - ax * 0.02, 0.006 - ay * 0.02),
    // Beavertail over the web of the hand.
    P(-0.044, 0.006), P(-0.05, 0.012),
  ]
  frame.setFromPoints(pts)
  // Finger grooves on the front strap.
  frame.holes.push(new THREE.Path([P(0.067, -0.004), P(0.062, -0.026), P(0.034, -0.028), P(0.028, -0.022), P(0.029, -0.004)].reverse()))
  const width = 0.0215
  const frameGeo = new THREE.ExtrudeGeometry(frame, { depth: width - 0.004, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0016, bevelSegments: 2, curveSegments: 4 })
  frameGeo.rotateY(Math.PI / 2).translate(-(width - 0.004) / 2, 0, 0)
  const statics = new THREE.Group()
  statics.add(new THREE.Mesh(frameGeo, kit.polymer))
  // Grip panels: stippled, slightly proud of the frame.
  for (const s of [-1, 1]) {
    const panel = rbox(0.004, 0.068, 0.042, 0.0018)
    statics.add(mesh(panel, kit.polymer, s * 0.0112, -0.012 - ay * 0.05, 0.003 + ax * 0.05, -GRIP.angle, 0, 0))
  }
  // Accessory rail slots under the dust cover.
  for (let i = 0; i < 3; i++) statics.add(mesh(new THREE.BoxGeometry(0.019, 0.003, 0.004), kit.dark, 0, 0.0015, -0.1 - i * 0.012))
  // Slide stop lever and takedown on the left.
  statics.add(mesh(rbox(0.003, 0.005, 0.03, 0.0012), kit.steel, -0.0122, 0.017, -0.035))
  statics.add(mesh(rbox(0.003, 0.004, 0.008, 0.0012), kit.steel, -0.0122, 0.012, -0.075))
  // Barrel hood visible in the ejection port, and the barrel at the muzzle.
  statics.add(mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.04, 12).rotateX(Math.PI / 2), kit.steel, 0, BORE + 0.002, -0.022))
  statics.add(mesh(new THREE.CylinderGeometry(0.0066, 0.0066, 0.16, 12).rotateX(Math.PI / 2), kit.steel, 0, BORE, -0.08))
  // Rail light: body, bezel, lens and the switch paddles.
  statics.add(mesh(rbox(0.024, 0.021, 0.07, 0.007), kit.polymer, 0, -0.0085, -0.123))
  statics.add(mesh(new THREE.CylinderGeometry(0.0128, 0.0118, 0.018, 18).rotateX(Math.PI / 2), kit.steel, 0, -0.0095, -0.163))
  statics.add(mesh(new THREE.CircleGeometry(0.0105, 18), kit.lens, 0, -0.0095, -0.1722, 0, Math.PI, 0))
  statics.add(mesh(new THREE.CircleGeometry(0.0105, 18), kit.lens, 0, -0.0095, -0.1721))
  for (const s of [-1, 1]) statics.add(mesh(rbox(0.005, 0.012, 0.014, 0.002), kit.armour, s * 0.0135, -0.006, -0.093))
  root.add(bake(statics))

  // Slide, moving part. Origin unchanged so its z offset is travel.
  const slide = new THREE.Group()
  slide.name = 'Slide'
  const slideBody = new THREE.Group()
  const sh = SLIDE.top - SLIDE.bottom, sl = SLIDE.rear - SLIDE.front, sz = (SLIDE.rear + SLIDE.front) / 2
  const body = rbox(SLIDE.w, sh, sl, 0.0035)
  {
    // Chamfered top edges and a nose that tapers.
    const p = body.attributes.position
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), z = p.getZ(i)
      if (y > sh * 0.25) p.setX(i, p.getX(i) * (1 - (y - sh * 0.25) * 6))
      if (z < -sl * 0.42) p.setY(i, y - Math.max(0, -z - sl * 0.42) * 0.12 * Math.sign(y + sh * 0.5))
    }
    body.computeVertexNormals()
  }
  slideBody.add(mesh(body, kit.steel, 0, (SLIDE.top + SLIDE.bottom) / 2, sz))
  // Ejection port and the muzzle bore cut-out read as near black.
  slideBody.add(mesh(new THREE.BoxGeometry(0.0112, 0.0012, 0.034), kit.dark, 0.0045, SLIDE.top - 0.0001, -0.024))
  slideBody.add(mesh(new THREE.BoxGeometry(0.0013, 0.009, 0.034), kit.dark, SLIDE.w / 2 + 0.0002, SLIDE.top - 0.0055, -0.024))
  slideBody.add(mesh(new THREE.CircleGeometry(0.0046, 14), kit.dark, 0, BORE, SLIDE.front - 0.0002, 0, Math.PI, 0))
  // Cocking serrations, rear and front, both sides.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) slideBody.add(mesh(new THREE.BoxGeometry(0.0008, 0.019, 0.0016), kit.dark, s * (SLIDE.w / 2 + 0.0001), BORE - 0.001, 0.027 - i * 0.0036))
    for (let i = 0; i < 4; i++) slideBody.add(mesh(new THREE.BoxGeometry(0.0008, 0.016, 0.0014), kit.dark, s * (SLIDE.w / 2 - 0.0002), BORE - 0.002, -0.12 - i * 0.0034))
  }
  // Sights: rear notch with two dots, front post with one.
  for (const s of [-1, 1]) {
    slideBody.add(mesh(rbox(0.0072, 0.0068, 0.0075, 0.0012), kit.steel, s * 0.0062, SLIDE.top + 0.0032, 0.026))
    slideBody.add(mesh(new THREE.CircleGeometry(0.0011, 8), kit.tritium, s * 0.0062, SLIDE.top + 0.0045, 0.0298))
  }
  slideBody.add(mesh(rbox(0.0042, 0.0064, 0.006, 0.0012), kit.steel, 0, SLIDE.top + 0.003, -0.149))
  slideBody.add(mesh(new THREE.CircleGeometry(0.0012, 8), kit.tritium, 0, SLIDE.top + 0.0042, -0.1458))
  // Rear face.
  slideBody.add(mesh(new THREE.BoxGeometry(0.016, 0.02, 0.0008), kit.polymer, 0, BORE, SLIDE.rear + 0.0003))
  slide.add(bake(slideBody))
  root.add(slide)

  // Trigger: a curved blade on a pivot at the top of the guard.
  const trigger = new THREE.Group()
  trigger.position.set(0, -0.002, -0.052)
  trigger.add(mesh(rbox(0.0055, 0.022, 0.006, 0.002), kit.polymer, 0, -0.011, 0.002, -0.25, 0, 0))
  root.add(trigger)
  // Magazine release button, left side behind the guard.
  const release = mesh(rbox(0.004, 0.009, 0.009, 0.0018), kit.polymer, -0.0118, -0.009, -0.024)
  root.add(release)

  // Seated magazine frame: feed lips under the slide, axis down the grip.
  const seat = new THREE.Object3D()
  seat.position.set(0, -0.002, 0.004)
  seat.rotation.x = -GRIP.angle
  seat.updateMatrix()
  const seated = buildMagazine(kit, true)
  seated.name = 'Seated magazine'
  seated.applyMatrix4(seat.matrix)
  root.add(seated)

  return {
    root,
    slide,
    trigger,
    release,
    seated,
    muzzle: new THREE.Vector3(...MUZZLE),
    port: new THREE.Vector3(...PORT),
    magSeat: seat.matrix.clone(),
  }
}

export const SLIDE_TRAVEL = WEAPON.slideTravel

/** Spent case (or a live round when `live`), long axis along Z. */
export function buildCase(kit: Kit, live: boolean): THREE.Group {
  const g = new THREE.Group()
  g.add(mesh(new THREE.CylinderGeometry(0.0047, 0.0047, 0.019, 10, 1, !live).rotateX(Math.PI / 2), kit.brass))
  if (live) g.add(mesh(new THREE.SphereGeometry(0.0046, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), kit.copper, 0, 0, -0.0095))
  return g
}

/** Attach points without duplicating geometry when a host already has its
 * own hand rig. The port follows the slide, the bore stays on the receiver. */
export function pistolAnchors(root: THREE.Object3D, slide: THREE.Object3D, magazine: THREE.Object3D) {
  const muzzle = new THREE.Object3D(), ejectPort = new THREE.Object3D()
  muzzle.position.set(...MUZZLE)
  ejectPort.position.set(...PORT)
  root.add(muzzle)
  slide.add(ejectPort)
  return {
    id: 'pistol', root, slide, muzzle, ejectPort, magazine,
    dispose() { muzzle.removeFromParent(); ejectPort.removeFromParent() },
  }
}

/** Model space in metres, grip at the origin. Pass an existing kit to share
 * finishes with another model. Only a private kit is disposed here. */
export function createPistol(options: { kit?: Kit; quality?: Quality } = {}) {
  const own = options.kit ? null : createPistolMaterials(options.quality)
  const pistol = buildPistol(options.kit ?? own!)
  const { root, slide, seated, magSeat, trigger, release } = pistol
  const anchors = pistolAnchors(root, slide, seated)
  const geometries = new Set<THREE.BufferGeometry>()
  root.traverse(o => { if (o instanceof THREE.Mesh) geometries.add(o.geometry) })
  const offset = new THREE.Matrix4(), rotation = new THREE.Euler()
  const round = seated.getObjectByName('round')!
  // The dropped copy shares meshes with the fresh magazine. Freeze the
  // release in world space so the old magazine cannot follow the new grip.
  const falling = seated.clone()
  const oldRound = falling.getObjectByName('round')!
  falling.name = 'Released magazine'
  falling.visible = falling.matrixAutoUpdate = false
  root.add(falling)
  const origin = new THREE.Matrix4(), axis = new THREE.Vector3()
  const at = new THREE.Vector3(), displacement = new THREE.Vector3()
  let lastDrop = -1
  function drop(t: number, loaded: boolean) {
    falling.visible = t >= 0 && t < 0.8
    if (falling.visible) {
      root.updateWorldMatrix(true, false)
      if (lastDrop < 0 || t < lastDrop) {
        origin.multiplyMatrices(root.matrixWorld, magSeat)
        const a = gripAxis()
        axis.set(a.x, a.y, a.z).transformDirection(root.matrixWorld)
        oldRound.visible = loaded
      }
      const d = magDrop(t)
      displacement.copy(axis).multiplyScalar(Math.min(0.05, d.along))
      displacement.y -= Math.max(0, d.along - 0.05)
      displacement.x += d.side
      displacement.z += d.back
      at.setFromMatrixPosition(origin).add(displacement)
      offset.makeRotationFromEuler(rotation.set(d.tumble * 0.6, 0, -d.tumble))
      falling.matrix.copy(origin).setPosition(at).multiply(offset)
      falling.matrix.premultiply(offset.copy(root.matrixWorld).invert())
      falling.matrixWorldNeedsUpdate = true
    }
    lastDrop = t
  }
  seated.matrixAutoUpdate = false
  seated.updateMatrix()
  function apply(frame: WeaponFrame, ammo: number) {
    slide.position.z = frame.slide * SLIDE_TRAVEL
    trigger.rotation.x = -0.32 * frame.trigger
    release.position.x = -0.0118 + 0.0022 * frame.release
    drop(frame.drop, frame.oldMagLoaded)
    const m = frame.mag
    seated.visible = !frame.reloading || !!m || frame.drop < 0
    seated.matrix.copy(magSeat)
    if (m) {
      offset.makeRotationFromEuler(rotation.set(m.pitch, m.yaw, m.roll))
      seated.matrix.multiply(offset.setPosition(m.x, m.y, m.z))
    }
    seated.matrixWorldNeedsUpdate = true
    round.visible = !!m || ammo > 0 || frame.reloading
  }
  function dispose() {
    if (!geometries.size) return
    root.removeFromParent()
    anchors.dispose()
    for (const geometry of geometries) geometry.dispose()
    geometries.clear()
    own?.dispose()
  }
  return { ...pistol, anchors, falling, apply, dispose }
}
