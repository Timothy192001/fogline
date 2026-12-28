// Bodycam Trial (pillar 8): AI co-op partner. A second operator in dark kit
// who takes point a few metres ahead, sweeps their own weapon light across
// walls and doorways (lit surfaces, a visible hazy cone with drifting dust,
// a hot lens glare when it swings toward the camera), slices corners, waits
// for the player, turns the light on anything that moves and talks on the
// radio. A thin green teammate box with a callsign sits on them, as the
// reference does for its squad mate.
//
// Decisions live in ../partnerBrain.ts, radio lines in ../partnerRadio.ts, the
// walk in ../partnerPose.ts and screen maths in ../partnerView.ts, all tested
// without three. This file owns meshes, lights, raycasts and DOM.
//
// For other modules:
// - Radio callouts go out as `window` CustomEvent 'bodycam:radio' with detail
//   `{ text, duration, speaker: 'partner', kind }`; the subtitle HUD prints them
//   as ">> " lines. Without that HUD present this module shows its own captions.
// - Foley hooks go out as 'bodycam:partner' with detail `{ type: 'step' |
//   'shot' | 'reload' | 'callout', x, y, z, kind?, text? }`.
// - `scene.userData.bodycamPartner` = { root, brain, say(kind), place(x, z) } for QA.
// - Every partner mesh carries `userData.bodycamNoCollide`, so zombie floor
//   probes and the tracker's occlusion rays ignore them.
// - `?partnertag=0` hides the teammate box.
import * as THREE from 'three'
import { fitFov } from '../../../engine/orient.ts'
import {
  PARTNER, createPartner, noteDeath, notePlayerReload, notePlayerShot, partnerTwist, stepPartner,
  type PartnerBrain, type PartnerEvent, type PartnerInput, type PartnerWorld, type ZombieSighting,
} from '../partnerBrain.ts'
import { createRadio, pickRequest, say, type CalloutKind, type Direction } from '../partnerRadio.ts'
import { partnerPose } from '../partnerPose.ts'
import { bounceBoost, cameraInCone, followRect, glareFacing, tagRect, type Rect } from '../partnerView.ts'

export const CALLSIGN = 'MARSH'

// Structural subset of the trial registry, so this file type-checks and
// imports on its own (the scaffold may not be on this branch).
interface PartnerState {
  time: number
  player: { position: THREE.Vector3; velocity: THREE.Vector3; yaw: number }
  zombies?: { root: THREE.Object3D; alive: boolean }[]
  lights?: THREE.Light[]
}
interface PartnerHooks {
  order?: number
  onUpdate?(dt: number): void
  onBeforeRender?(): void
  onAfterRender?(): void
  onShot?(): void
  onReload?(): void
  onResize?(width: number, height: number): void
  dispose?(): void
}
interface PartnerHost {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  ui: HTMLElement
  settings?: { quality?: string }
  state: PartnerState
  register(hooks: PartnerHooks): void
}

interface ZombieHandle { kill?: (id?: number) => void }

// Same optional lens as the tracker HUD: when the chest camera warps the
// image, warp the tag's corners the same way.
interface Lens { CHEST_CAMERA: { fov: number }; barrelNdc(x: number, y: number, aspect: number): { x: number; y: number } }
const lens = import.meta.env
  ? import.meta.glob<Lens>('../cameraMotion.ts', { eager: true })['../cameraMotion.ts']
  : undefined

const BEAM = {
  color: 0xe2ebff,
  intensity: 78,
  distance: 18,
  angle: 0.33,
  penumbra: 0.78,
  decay: 1.45,
  maxCone: 9.5,
}

// --- world probe ---------------------------------------------------------------------------------------

const _o = new THREE.Vector3()
const _d = new THREE.Vector3()

class Probe implements PartnerWorld {
  private ray = new THREE.Raycaster()
  private meshes: THREE.Object3D[] = []
  private collectedAt = -1e9
  /** Height of the feet the casts are taken from. */
  baseY = 0

  constructor(private host: PartnerHost, private own: THREE.Object3D) {}

  refresh(time: number) {
    if (time - this.collectedAt < 1.5) return
    this.collectedAt = time
    const { scene, camera, state } = this.host
    const skip = new Set<THREE.Object3D>([this.own, camera])
    for (const z of state.zombies ?? []) skip.add(z.root)
    const out: THREE.Object3D[] = []
    const walk = (node: THREE.Object3D) => {
      if (!node.visible || skip.has(node) || node.userData.bodycamNoCollide) return
      const mesh = node as THREE.Mesh
      if (mesh.isMesh && !(mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        if (materials.some(m => m.visible && !m.transparent && m.depthWrite)) out.push(mesh)
      }
      for (const child of node.children) walk(child)
    }
    walk(scene)
    this.meshes = out
  }

  first(origin: THREE.Vector3, dir: THREE.Vector3, far: number, extra?: THREE.Object3D[]): number {
    this.ray.set(origin, dir)
    this.ray.near = 0
    this.ray.far = far
    const hits = this.ray.intersectObjects(extra ? this.meshes.concat(extra) : this.meshes, false)
    return hits.length ? hits[0].distance : far
  }

  cast(x: number, z: number, dx: number, dz: number, max: number): number {
    _d.set(dx, 0, dz)
    if (_d.lengthSq() < 1e-9) return max
    _d.normalize()
    // Knee height catches low furniture, chest height catches walls and rails.
    const low = this.first(_o.set(x, this.baseY + 0.42, z), _d, max)
    const high = this.first(_o.set(x, this.baseY + 1.15, z), _d, max)
    return Math.min(low, high)
  }

  sight(ax: number, az: number, bx: number, bz: number): boolean {
    _d.set(bx - ax, 0, bz - az)
    const dist = _d.length()
    if (dist < 0.3) return true
    _d.divideScalar(dist)
    return this.first(_o.set(ax, this.baseY + 1.35, az), _d, dist) >= dist - 0.25
  }

  floor(x: number, z: number, fallback: number): number {
    this.ray.set(_o.set(x, fallback + 1.6, z), _d.set(0, -1, 0))
    this.ray.near = 0
    this.ray.far = 3.4
    const hit = this.ray.intersectObjects(this.meshes, false)[0]
    if (!hit || Math.abs(hit.point.y - fallback) > 1.4) return fallback
    return hit.point.y
  }
}

// --- textures ------------------------------------------------------------------------------------------

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')
  if (g) draw(g)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function glowTexture() {
  return canvasTexture(128, 128, g => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    r.addColorStop(0, 'rgba(255,255,255,1)')
    r.addColorStop(0.08, 'rgba(250,252,255,0.95)')
    r.addColorStop(0.22, 'rgba(215,228,255,0.38)')
    r.addColorStop(0.5, 'rgba(170,190,230,0.09)')
    r.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 128, 128)
  })
}

function flashTexture() {
  return canvasTexture(128, 128, g => {
    g.translate(64, 64)
    const r = g.createRadialGradient(0, 0, 0, 0, 0, 60)
    r.addColorStop(0, 'rgba(255,250,225,1)')
    r.addColorStop(0.25, 'rgba(255,200,120,0.75)')
    r.addColorStop(1, 'rgba(255,120,40,0)')
    g.fillStyle = r
    for (let i = 0; i < 7; i++) {
      g.rotate((Math.PI * 2) / 7 + (i % 2) * 0.2)
      g.beginPath()
      g.moveTo(0, -8)
      g.lineTo(i % 2 ? 34 : 60, 0)
      g.lineTo(0, 8)
      g.fill()
    }
    g.beginPath()
    g.arc(0, 0, 22, 0, Math.PI * 2)
    g.fill()
  })
}

/** Back panel ID patch: worn reflective grey with stencilled callsign. */
function patchTexture() {
  return canvasTexture(256, 112, g => {
    g.fillStyle = '#a5a49c'
    g.fillRect(0, 0, 256, 112)
    g.fillStyle = 'rgba(40,38,34,0.25)'
    for (let i = 0; i < 260; i++) g.fillRect(Math.random() * 256, Math.random() * 112, 2 + Math.random() * 6, 1 + Math.random() * 2)
    g.strokeStyle = '#3b3a35'
    g.lineWidth = 6
    g.strokeRect(5, 5, 246, 102)
    g.fillStyle = '#1d1c19'
    g.font = 'bold 64px Arial, Helvetica, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(CALLSIGN, 128, 60)
  })
}

/** Fine weave so the kit is not flat plastic under a hard light. */
function fabricTexture() {
  const t = canvasTexture(64, 64, g => {
    const img = g.createImageData(64, 64)
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const weave = ((x + y) % 4 < 2 ? 12 : -8) + ((x * 7 + y * 13) % 11) - 5
        const v = 150 + weave + (Math.random() - 0.5) * 30
        const i = (y * 64 + x) * 4
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v
        img.data[i + 3] = 255
      }
    }
    g.putImageData(img, 0, 0)
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(3, 3)
  return t
}

// --- body ----------------------------------------------------------------------------------------------

interface Body {
  root: THREE.Group
  hips: THREE.Group
  spine: THREE.Group
  chest: THREE.Group
  head: THREE.Group
  aim: THREE.Group
  thighs: [THREE.Group, THREE.Group]
  knees: [THREE.Group, THREE.Group]
  ankles: [THREE.Group, THREE.Group]
  lamp: THREE.Object3D
  muzzle: THREE.Object3D
  lens: THREE.Mesh
  support: { upper: THREE.Mesh; fore: THREE.Mesh; hand: THREE.Mesh }
  meshes: THREE.Mesh[]
  dispose(): void
}

const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
const _q = new THREE.Quaternion()

/** Orient a unit-length Y capsule/cylinder mesh between two points in its parent's space. */
function setLimb(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  _a.subVectors(b, a)
  const len = _a.length()
  mesh.position.addVectors(a, b).multiplyScalar(0.5)
  mesh.quaternion.setFromUnitVectors(_up, _a.divideScalar(Math.max(len, 1e-6)))
  mesh.scale.set(1, len, 1)
}

function buildBody(low: boolean): Body {
  const disposables: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x }
  const weave = keep(fabricTexture())
  const patchMap = keep(patchTexture())
  const fabric = keep(new THREE.MeshStandardMaterial({ color: 0x2d2f2b, roughness: 0.94, map: weave }))
  const pants = keep(new THREE.MeshStandardMaterial({ color: 0x272925, roughness: 0.95, map: weave }))
  const carrier = keep(new THREE.MeshStandardMaterial({ color: 0x1c1e1b, roughness: 0.88, map: weave }))
  const webbing = keep(new THREE.MeshStandardMaterial({ color: 0x151614, roughness: 0.8 }))
  const helmet = keep(new THREE.MeshStandardMaterial({ color: 0x2b2d2a, roughness: 0.62, metalness: 0.05 }))
  const black = keep(new THREE.MeshStandardMaterial({ color: 0x0f1010, roughness: 0.55, metalness: 0.35 }))
  const glove = keep(new THREE.MeshStandardMaterial({ color: 0x161615, roughness: 0.75 }))
  const balaclava = keep(new THREE.MeshStandardMaterial({ color: 0x1a1a19, roughness: 0.97 }))
  const boot = keep(new THREE.MeshStandardMaterial({ color: 0x181614, roughness: 0.7 }))
  const patch = keep(new THREE.MeshStandardMaterial({ map: patchMap, roughness: 0.45, metalness: 0.1 }))
  const lensMat = keep(new THREE.MeshBasicMaterial({ color: 0xf4f8ff, toneMapped: false }))

  const seg = low ? 6 : 10
  const box = keep(new THREE.BoxGeometry(1, 1, 1))
  const capsule = keep(new THREE.CapsuleGeometry(1, 1, 3, seg)) // radius 1, scaled per use
  const unitLimb = keep(new THREE.CylinderGeometry(1, 1, 1, seg, 1))
  const sphere = keep(new THREE.SphereGeometry(1, seg + 4, seg))
  const dome = keep(new THREE.SphereGeometry(1, seg + 6, seg, 0, Math.PI * 2, 0, Math.PI * 0.56))
  const cyl = keep(new THREE.CylinderGeometry(1, 1, 1, seg))
  const plane = keep(new THREE.PlaneGeometry(1, 1))

  const meshes: THREE.Mesh[] = []
  function part(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material,
    x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.scale.set(sx, sy, sz)
    m.rotation.set(rx, ry, rz)
    m.castShadow = true
    m.receiveShadow = true
    m.userData.bodycamNoCollide = true
    parent.add(m)
    meshes.push(m)
    return m
  }
  /** Capsule of radius r between two points (capsule geometry is radius 1, length 1 + caps). */
  function limb(parent: THREE.Object3D, mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, r: number) {
    const m = part(parent, unitLimb, mat, 0, 0, 0, 1, 1, 1)
    setLimb(m, a, b)
    m.scale.x = m.scale.z = r
    const ends = [a, b].map(p => part(parent, sphere, mat, p.x, p.y, p.z, r, r, r))
    return { m, ends }
  }
  const group = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    parent.add(g)
    return g
  }

  const root = new THREE.Group()
  root.name = 'Bodycam partner'
  root.userData.bodycamNoCollide = true
  const hips = group(root, 0, 0.95, 0)
  part(hips, capsule, pants, 0, -0.02, 0, 0.16, 0.06, 0.11, 0, 0, Math.PI / 2)
  part(hips, box, webbing, 0, 0.05, 0, 0.36, 0.06, 0.24)
  // Belt kit: dump pouch, holster, mag pouches.
  part(hips, box, carrier, 0.2, -0.04, 0.02, 0.07, 0.17, 0.13)
  part(hips, box, black, 0.21, -0.12, 0.03, 0.05, 0.13, 0.08, 0.1)
  part(hips, box, carrier, -0.08, 0.0, -0.13, 0.07, 0.09, 0.05)
  part(hips, box, carrier, -0.17, 0.0, 0.1, 0.13, 0.12, 0.09)

  const thighs: Body['thighs'] = [group(hips, -0.1, -0.04, 0), group(hips, 0.1, -0.04, 0)]
  const knees: Body['knees'] = [group(thighs[0], 0, -0.43, 0), group(thighs[1], 0, -0.43, 0)]
  const ankles: Body['ankles'] = [group(knees[0], 0, -0.44, 0), group(knees[1], 0, -0.44, 0)]
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1
    part(thighs[i], capsule, pants, 0, -0.21, 0, 0.078, 0.29, 0.082)
    part(thighs[i], box, carrier, s * 0.075, -0.2, 0.0, 0.04, 0.16, 0.1) // thigh pocket
    part(knees[i], box, black, 0, -0.02, -0.06, 0.1, 0.1, 0.05) // knee pad
    part(knees[i], capsule, pants, 0, -0.21, 0.005, 0.062, 0.3, 0.066)
    part(ankles[i], box, boot, 0, -0.045, -0.04, 0.11, 0.1, 0.28)
    part(ankles[i], box, boot, 0, 0.03, 0.0, 0.1, 0.1, 0.13)
  }

  const spine = group(hips, 0, 0.08, 0)
  part(spine, capsule, fabric, 0, 0.13, 0, 0.14, 0.12, 0.1)
  const chest = group(spine, 0, 0.27, 0)
  part(chest, capsule, fabric, 0, 0.1, 0, 0.17, 0.2, 0.12)
  // Plate carrier: front + back plates, cummerbund, shoulder straps, kit.
  part(chest, box, carrier, 0, 0.08, -0.115, 0.33, 0.37, 0.07)
  part(chest, box, carrier, 0, 0.1, 0.11, 0.34, 0.4, 0.07)
  part(chest, box, carrier, 0, -0.04, 0, 0.36, 0.14, 0.25)
  for (const s of [-1, 1]) part(chest, box, webbing, s * 0.12, 0.29, 0, 0.07, 0.03, 0.26)
  for (let i = 0; i < 3; i++) part(chest, box, carrier, (i - 1) * 0.095, -0.02, -0.17, 0.085, 0.13, 0.06)
  part(chest, box, carrier, 0.09, 0.2, -0.16, 0.08, 0.06, 0.04) // admin
  part(chest, box, black, -0.12, 0.25, -0.155, 0.04, 0.1, 0.035) // radio PTT
  part(chest, box, black, -0.15, 0.08, 0.16, 0.06, 0.2, 0.05) // radio
  part(chest, cyl, black, -0.15, 0.27, 0.16, 0.006, 0.18, 0.006, 0.1) // antenna
  part(chest, box, carrier, 0.06, -0.02, 0.17, 0.16, 0.18, 0.06) // hydration/back pouch
  const id = part(chest, plane, patch, 0, 0.2, 0.147, 0.19, 0.083, 1)
  id.castShadow = false

  const head = group(chest, 0, 0.34, -0.01)
  part(head, capsule, balaclava, 0, -0.02, 0, 0.055, 0.06, 0.055)
  part(head, sphere, balaclava, 0, 0.1, -0.01, 0.1, 0.115, 0.108)
  part(head, dome, helmet, 0, 0.12, 0.0, 0.128, 0.13, 0.138)
  part(head, box, helmet, 0, 0.115, 0.0, 0.26, 0.018, 0.28) // rim
  for (const s of [-1, 1]) part(head, box, black, s * 0.122, 0.13, 0, 0.02, 0.03, 0.14) // rails
  part(head, box, black, 0, 0.2, -0.12, 0.05, 0.04, 0.03) // NVG shroud
  part(head, box, black, 0, 0.21, 0.115, 0.06, 0.05, 0.035) // counterweight
  part(head, box, webbing, 0, 0.05, 0.03, 0.2, 0.02, 0.17, 0.2) // chin strap line

  // Weapon + arms ride in the aim group at the shoulders. Its world rotation
  // is set to the brain's beam direction every frame.
  const aim = group(chest, 0, 0.22, -0.04)
  const gun = group(aim, 0.05, -0.1, -0.12)
  part(gun, box, black, 0, 0, -0.2, 0.045, 0.07, 0.3) // receiver
  part(gun, box, black, 0, 0.045, -0.2, 0.02, 0.02, 0.26) // rail
  part(gun, box, black, 0, -0.005, -0.42, 0.05, 0.055, 0.17) // handguard
  part(gun, cyl, black, 0, 0.005, -0.55, 0.012, 0.12, 0.012, Math.PI / 2) // barrel
  part(gun, box, black, 0, -0.085, -0.17, 0.035, 0.11, 0.06, -0.25) // magazine
  part(gun, box, black, 0, -0.07, -0.06, 0.03, 0.09, 0.04, 0.35) // grip
  part(gun, box, black, 0, 0.0, 0.06, 0.04, 0.06, 0.16) // stock into shoulder
  part(gun, cyl, black, 0.04, -0.008, -0.47, 0.019, 0.11, 0.019, Math.PI / 2) // light body
  const lens = part(gun, cyl, lensMat, 0.04, -0.008, -0.527, 0.016, 0.004, 0.016, Math.PI / 2)
  lens.castShadow = false
  const lamp = new THREE.Object3D()
  lamp.position.set(0.04, -0.008, -0.54)
  gun.add(lamp)
  const muzzle = new THREE.Object3D()
  muzzle.position.set(0, 0.005, -0.63)
  gun.add(muzzle)

  // Arms, in aim space. Right hand on the grip, left on the handguard.
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  const rs = v(0.18, 0.0, 0.02), re = v(0.21, -0.2, -0.08), rh = v(0.06, -0.17, -0.2)
  limb(aim, fabric, rs, re, 0.05)
  limb(aim, fabric, re, rh, 0.042)
  part(aim, box, glove, rh.x - 0.01, rh.y + 0.01, rh.z - 0.02, 0.05, 0.08, 0.09)
  const ls = v(-0.18, 0.0, 0.02)
  const upper = part(aim, unitLimb, fabric, 0, 0, 0, 0.05, 1, 0.05)
  const fore = part(aim, unitLimb, fabric, 0, 0, 0, 0.042, 1, 0.042)
  const hand = part(aim, box, glove, 0, 0, 0, 0.055, 0.07, 0.1)
  part(aim, sphere, fabric, ls.x, ls.y, ls.z, 0.06, 0.06, 0.06)
  // Shoulders.
  for (const s of [-1, 1]) part(chest, sphere, fabric, s * 0.18, 0.22, -0.02, 0.075, 0.075, 0.08)

  return {
    root, hips, spine, chest, head, aim, thighs, knees, ankles, lamp, muzzle, lens,
    support: { upper, fore, hand }, meshes,
    dispose() { for (const d of disposables) d.dispose() },
  }
}

const SUPPORT = {
  shoulder: new THREE.Vector3(-0.18, 0.0, 0.02),
  elbow: new THREE.Vector3(-0.16, -0.21, -0.22),
  hand: new THREE.Vector3(0.03, -0.13, -0.47),
  pouch: new THREE.Vector3(-0.1, -0.38, -0.12),
}
const _e = new THREE.Vector3()
const _h = new THREE.Vector3()

function poseSupport(body: Body, drop: number) {
  // Support hand leaves the handguard and dips to the chest pouches for a mag.
  const k = Math.min(1, drop / 0.22)
  _h.lerpVectors(SUPPORT.hand, SUPPORT.pouch, k)
  _e.copy(SUPPORT.elbow).add(_a.set(-0.05 * k, -0.04 * k, 0.12 * k))
  setLimb(body.support.upper, SUPPORT.shoulder, _e)
  body.support.upper.scale.x = body.support.upper.scale.z = 0.05
  setLimb(body.support.fore, _e, _h)
  body.support.fore.scale.x = body.support.fore.scale.z = 0.042
  body.support.hand.position.copy(_h)
  body.support.hand.rotation.set(0.3 * k, 0, 0)
}

// --- beam ----------------------------------------------------------------------------------------------

const coneVertex = /* glsl */ `
  varying vec3 vWorld;
  varying float vT;
  void main() {
    vT = -position.z;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`
// Brightness follows the length of the eye ray inside the cone: the ray's
// closest approach to the beam axis, relative to the local radius, gives
// the chord; looking along the beam lengthens it. Seen from behind the
// partner the haze still glows around the axis, as it does in the reference.
const coneFragment = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  uniform float time;
  uniform vec3 apex;
  uniform vec3 axis;
  uniform float slope;
  varying vec3 vWorld;
  varying float vT;
  void main() {
    vec3 view = normalize(vWorld - cameraPosition);
    vec3 rel = vWorld - apex;
    vec3 n = cross(view, axis);
    float s = length(n);
    float radius = max(slope * dot(rel, axis), 0.01);
    float u = s > 1e-3 ? abs(dot(rel, n / s)) / radius : 0.0;
    float chord = sqrt(max(0.0, 1.0 - u * u)) * min(3.0, 1.0 / max(s, 0.33));
    float t = clamp(vT, 0.0, 1.0);
    float along = smoothstep(0.0, 0.05, t) * pow(1.0 - t, 1.4) / (1.0 + 2.2 * t);
    vec3 p = vWorld * 2.3 + vec3(time * 0.11, time * 0.05, -time * 0.08);
    float haze = 0.72 + 0.28 * sin(p.x * 1.7 + sin(p.y * 2.1)) * sin(p.z * 1.3 + p.y * 0.7);
    gl_FragColor = vec4(color * strength * chord * along * haze, 1.0);
  }
`

const dustVertex = /* glsl */ `
  attribute float seed;
  uniform vec3 centre;
  uniform vec3 size;
  uniform vec3 apex;
  uniform vec3 axis;
  uniform float slope;
  uniform float reach;
  uniform float time;
  uniform float scale;
  varying float vLight;
  void main() {
    vec3 drift = vec3(sin(time * 0.13 + seed * 6.3), -0.35 + 0.2 * sin(time * 0.07 + seed * 11.0), cos(time * 0.11 + seed * 4.1)) * 0.06;
    vec3 p = position * size + drift * time + size * 4.0;
    p = centre + (fract((p - centre) / size) - 0.5) * size;
    vec3 v = p - apex;
    float along = dot(v, axis);
    float radial = length(v - axis * along);
    float edge = slope * max(along, 0.0) + 0.02;
    vLight = step(0.12, along) * (1.0 - smoothstep(edge * 0.55, edge, radial)) * (1.0 - smoothstep(reach * 0.55, reach, along))
      / (1.0 + 0.35 * along) * (0.5 + 0.5 * fract(seed * 13.7));
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = vLight > 0.001 ? scale * (0.6 + seed) / max(-mv.z, 0.2) : 0.0;
  }
`
const dustFragment = /* glsl */ `
  uniform vec3 color;
  varying float vLight;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float a = smoothstep(0.5, 0.0, length(c));
    gl_FragColor = vec4(color * a * vLight, 1.0);
  }
`

// --- module --------------------------------------------------------------------------------------------

export function registerBodycamModule(host: PartnerHost): void {
  let partner: Partner | null = null
  const size = { width: 0, height: 0 }
  host.register({
    order: 30,
    onUpdate(dt) {
      // Built on the first frame, once every module's init has put its level in the scene.
      partner ??= new Partner(host, size)
      partner.update(dt)
    },
    onBeforeRender() { partner?.sync() },
    onAfterRender() { partner?.overlay() },
    onShot() { partner?.playerShot() },
    onReload() { partner?.playerReload() },
    onResize(width, height) {
      size.width = width
      size.height = height
      partner?.resize()
    },
    dispose() {
      partner?.dispose()
      partner = null
    },
  })
}

class Partner {
  private brain: PartnerBrain = createPartner(0x2b1d ^ ((Math.random() * 0xffff) | 0))
  private radio = createRadio(0x51ab ^ ((Math.random() * 0xffff) | 0))
  private body: Body
  private probe: Probe
  private group = new THREE.Group()
  private beam: THREE.SpotLight
  private cone: THREE.Mesh
  private coneMat: THREE.ShaderMaterial
  private dust: THREE.Points
  private dustMat: THREE.ShaderMaterial
  private glare: THREE.Sprite
  private halo: THREE.Sprite
  private flash: THREE.Sprite
  private flashLight: THREE.PointLight
  private textures: THREE.Texture[] = []
  private y: number
  private coneLength = 4
  private reach = BEAM.distance
  private reachClock = 0
  private occlusion = 0
  private glareVisibility = 1
  private occlusionClock = 0
  private sinceShot = 9
  private lastFoot = 0
  private input: PartnerInput
  private sprinting = new Map<number, number>()
  /** Per zombie: last position, smoothed ground speed, last alive flag. */
  private tracks = new Map<number, { x: number; z: number; speed: number; alive: boolean }>()
  /** Deaths already reported, whether by event or by watching `alive`. */
  private dead = new Set<number>()
  private ids = new WeakMap<THREE.Object3D, number>()
  private nextId = 1e6
  private layer: HTMLDivElement
  private tag: HTMLDivElement
  private tagBox: Rect | null = null
  private tagSeen = 0
  private tagClock = 0
  private tagLast = 0
  private captions: HTMLDivElement
  private captionLines: { node: HTMLDivElement; end: number }[] = []
  private showTag = new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('partnertag') !== '0'
  private listener = (event: Event) => this.zombieEvent(event)

  constructor(private host: PartnerHost, private size: { width: number; height: number }) {
    const { scene, state } = host
    const low = host.settings?.quality === 'low'
    this.group.name = 'Bodycam partner rig'
    this.group.userData.bodycamNoCollide = true
    this.body = buildBody(low)
    this.group.add(this.body.root)
    this.probe = new Probe(host, this.group)
    this.y = state.player.position.y

    // Weapon light. Always in the scene (toggling lights recompiles shaders).
    this.beam = new THREE.SpotLight(BEAM.color, BEAM.intensity, BEAM.distance, BEAM.angle, BEAM.penumbra, BEAM.decay)
    this.beam.name = 'Partner weapon light'
    if (!low) {
      this.beam.castShadow = true
      this.beam.shadow.mapSize.setScalar(512)
      this.beam.shadow.camera.near = 0.15
      this.beam.shadow.bias = -0.0002
      this.beam.shadow.normalBias = 0.02
    }
    this.group.add(this.beam, this.beam.target)

    const coneGeo = new THREE.ConeGeometry(1, 1, low ? 16 : 28, 1, true)
    coneGeo.translate(0, -0.5, 0)
    coneGeo.rotateX(Math.PI / 2)
    this.coneMat = new THREE.ShaderMaterial({
      uniforms: {
        color: { value: new THREE.Color(0xc9d6f0) }, strength: { value: 0.1 }, time: { value: 0 },
        apex: { value: new THREE.Vector3() }, axis: { value: new THREE.Vector3(0, 0, -1) }, slope: { value: Math.tan(BEAM.angle * 0.92) },
      },
      vertexShader: coneVertex, fragmentShader: coneFragment,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    })
    this.cone = new THREE.Mesh(coneGeo, this.coneMat)
    this.cone.frustumCulled = false
    this.cone.renderOrder = 5
    this.cone.userData.bodycamNoCollide = true

    const count = low ? 70 : 170
    const positions = new Float32Array(count * 3), seeds = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      positions[i * 3] = Math.random(); positions[i * 3 + 1] = Math.random(); positions[i * 3 + 2] = Math.random()
      seeds[i] = Math.random()
    }
    const dustGeo = new THREE.BufferGeometry()
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    dustGeo.setAttribute('seed', new THREE.BufferAttribute(seeds, 1))
    this.dustMat = new THREE.ShaderMaterial({
      uniforms: {
        centre: { value: new THREE.Vector3() }, size: { value: new THREE.Vector3(6, 3, 6) },
        apex: { value: new THREE.Vector3() }, axis: { value: new THREE.Vector3(0, 0, -1) },
        slope: { value: Math.tan(BEAM.angle) }, reach: { value: 6 }, time: { value: 0 },
        scale: { value: 22 }, color: { value: new THREE.Color(0.85, 0.88, 0.95) },
      },
      vertexShader: dustVertex, fragmentShader: dustFragment,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
    this.dust = new THREE.Points(dustGeo, this.dustMat)
    this.dust.frustumCulled = false
    this.dust.renderOrder = 6
    this.dust.userData.bodycamNoCollide = true

    const glow = glowTexture(), star = flashTexture()
    this.textures.push(glow, star)
    const sprite = (map: THREE.Texture, color: number) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      }))
      s.renderOrder = 7
      s.frustumCulled = false
      s.userData.bodycamNoCollide = true
      return s
    }
    this.glare = sprite(glow, 0xffffff)
    this.halo = sprite(glow, 0x9fb4e0)
    this.flash = sprite(star, 0xffffff)
    this.flash.visible = false
    this.flashLight = new THREE.PointLight(0xffc489, 0, 7, 1.6)
    this.group.add(this.cone, this.dust, this.glare, this.halo, this.flash, this.flashLight)
    scene.add(this.group)
    state.lights?.push(this.beam, this.flashLight)

    // DOM: teammate box + fallback captions.
    this.layer = document.createElement('div')
    this.layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;user-select:none'
    this.tag = document.createElement('div')
    this.tag.setAttribute('aria-hidden', 'true')
    this.tag.dataset.bodycamPartnerTag = ''
    this.tag.hidden = true
    this.tag.style.cssText = `position:absolute;top:0;left:0;box-sizing:border-box;border:1px solid rgba(78,170,82,.5);
      color:rgba(121,213,121,.78);font:clamp(8px,1vw,11px)/1 monospace;will-change:transform`
    const label = document.createElement('span')
    label.style.cssText = 'position:absolute;bottom:calc(100% + .55em);left:50%;transform:translateX(-50%);text-shadow:0 1px 2px #000;letter-spacing:.04em'
    label.textContent = CALLSIGN.charAt(0) + CALLSIGN.slice(1).toLowerCase()
    this.tag.append(label)
    this.captions = document.createElement('div')
    this.captions.style.cssText = `position:absolute;left:max(4.15%,env(safe-area-inset-left));bottom:max(1.6%,calc(env(safe-area-inset-bottom) + 4px));
      max-width:19em;font:400 clamp(14px,min(2.8vw,5vh),26px)/1.22 "Helvetica Neue",Arial,sans-serif;color:white;
      text-shadow:0 1px 2px #000,0 0 4px #000`
    this.layer.append(this.tag, this.captions)
    host.ui.append(this.layer)
    window.addEventListener('bodycam:zombie', this.listener)

    this.input = {
      time: state.time,
      player: { x: 0, z: 0, yaw: 0, vx: 0, vz: 0 },
      zombies: [],
      canKill: false,
    }

    scene.userData.bodycamPartner = {
      root: this.body.root,
      brain: this.brain,
      say: (kind: CalloutKind, dir?: Direction) => this.transmit(kind, dir, true),
      place: (x: number, z: number) => { this.brain.x = x; this.brain.z = z; this.brain.vx = this.brain.vz = 0 },
    }
    this.body.root.userData.bodycamPartner = { name: CALLSIGN, head: this.body.head, chest: this.body.chest }
  }

  resize() {
    this.tagBox = null
  }

  // --- simulation --------------------------------------------------------------------------------------

  private zombieId(root: THREE.Object3D): number {
    const id = root.userData.bodycamZombie?.id
    if (typeof id === 'number') return id
    let own = this.ids.get(root)
    if (own === undefined) { own = this.nextId++; this.ids.set(root, own) }
    return own
  }

  private readInput() {
    const { state } = this.host
    const p = state.player
    const input = this.input
    input.time = state.time
    input.player.x = p.position.x
    input.player.z = p.position.z
    input.player.yaw = p.yaw
    input.player.vx = p.velocity.x
    input.player.vz = p.velocity.z
    const list: ZombieSighting[] = []
    for (const z of state.zombies ?? []) {
      const id = this.zombieId(z.root)
      const track = this.tracks.get(id)
      if (!z.alive) {
        // Works with zombie systems that announce nothing: watch the flag.
        if (track?.alive) this.died(id)
        if (track) track.alive = false
        continue
      }
      z.root.getWorldPosition(_a)
      if (!track) this.tracks.set(id, { x: _a.x, z: _a.z, speed: 0, alive: true })
      else {
        if (this.frameDt > 0) {
          const v = Math.hypot(_a.x - track.x, _a.z - track.z) / this.frameDt
          if (v < 12) track.speed += (v - track.speed) * Math.min(1, this.frameDt * 6)
        }
        track.x = _a.x; track.z = _a.z; track.alive = true
        this.dead.delete(id)
      }
      const chestBone: THREE.Object3D | undefined = z.root.userData.bodycamZombie?.chest
      const chest = chestBone ? chestBone.getWorldPosition(_b).y - this.y : 1.3
      const sprinting = (this.sprinting.get(id) ?? -1) > state.time || (this.tracks.get(id)?.speed ?? 0) > 2.3
      list.push({ id, x: _a.x, z: _a.z, chest: Math.max(0.4, Math.min(1.8, chest)), alive: true, sprinting })
    }
    input.zombies = list
    const handle = this.host.scene.userData.bodycamZombies as ZombieHandle | undefined
    input.canKill = typeof handle?.kill === 'function'
    return input
  }

  private frameDt = 0

  private died(id: number) {
    if (this.dead.has(id)) return
    this.dead.add(id)
    this.sprinting.delete(id)
    noteDeath(this.brain, id)
  }

  update(dt: number) {
    const { state } = this.host
    this.frameDt = dt
    this.probe.baseY = this.y
    this.probe.refresh(state.time)
    const input = this.readInput()
    stepPartner(this.brain, input, this.probe, dt)
    this.y += (this.probe.floor(this.brain.x, this.brain.z, this.y) - this.y) * (1 - Math.exp(-12 * dt))
    if (!Number.isFinite(this.y)) this.y = state.player.position.y
    this.sinceShot += dt
    this.drain()
    this.footsteps()
    this.coneMat.uniforms.time.value = state.time
    this.dustMat.uniforms.time.value = state.time
  }

  private footsteps() {
    const step = Math.floor(this.brain.stride / 0.725)
    if (step !== this.lastFoot) {
      this.lastFoot = step
      if (Math.hypot(this.brain.vx, this.brain.vz) > 0.3) this.emit({ type: 'step', heavy: Math.hypot(this.brain.vx, this.brain.vz) > 2 })
    }
  }

  private drain() {
    const events = this.brain.events
    if (!events.length) return
    const says: { kind: CalloutKind; dir?: Direction }[] = []
    for (const e of events) this.handle(e, says)
    events.length = 0
    if (says.length) {
      const pick = pickRequest(says, this.radio, this.host.state.time)
      if (pick) this.transmit(pick.kind, pick.dir)
    }
  }

  private handle(e: PartnerEvent, says: { kind: CalloutKind; dir?: Direction }[]) {
    switch (e.type) {
      case 'say': says.push(e.dir ? { kind: e.kind, dir: e.dir } : { kind: e.kind }); break
      case 'shot': {
        this.sinceShot = 0
        this.emit({ type: 'shot', target: e.id, hit: e.hit })
        if (e.kill) {
          const handle = this.host.scene.userData.bodycamZombies as ZombieHandle | undefined
          try { handle?.kill?.(e.id) } catch (error) { console.warn('Partner could not resolve a kill', error) }
        }
        break
      }
      case 'reload': this.emit({ type: 'reload' }); break
      case 'snap': this.y = this.host.state.player.position.y; break
    }
  }

  private emit(detail: Record<string, unknown>) {
    if (typeof CustomEvent !== 'function') return
    this.body.root.getWorldPosition(_a)
    window.dispatchEvent(new CustomEvent('bodycam:partner', { detail: { ...detail, x: _a.x, y: _a.y, z: _a.z } }))
  }

  private transmit(kind: CalloutKind, dir?: Direction, force = false) {
    const now = this.host.state.time
    const line = say(this.radio, kind, force ? now + 1e9 : now, dir)
    if (!line) return
    if (force) { this.radio.lastAt = now; this.radio.said[kind] = now }
    const detail = { text: line.text, duration: line.duration, speaker: 'partner', kind }
    window.dispatchEvent(new CustomEvent('bodycam:radio', { detail }))
    this.emit({ type: 'callout', kind, text: line.text })
    // Captions are the HUD's job; only show our own if it is not on this build.
    if (!this.host.ui.querySelector('[role="log"]')) {
      const node = document.createElement('div')
      node.textContent = '>> ' + line.text
      this.captions.append(node)
      this.captionLines.push({ node, end: now + line.duration })
      while (this.captionLines.length > 2) this.captionLines.shift()?.node.remove()
    }
  }

  private zombieEvent(event: Event) {
    const detail = (event as CustomEvent).detail
    if (!detail || typeof detail.id !== 'number') return
    if (detail.type === 'burst') this.sprinting.set(detail.id, this.host.state.time + 2.5)
    if (detail.type === 'death') this.died(detail.id)
  }

  playerShot() { notePlayerShot(this.brain, this.input) }
  playerReload() { notePlayerReload(this.brain) }

  // --- presentation ------------------------------------------------------------------------------------

  /** Pose the body, aim the weapon and place the light, after all camera motion. */
  sync() {
    const { camera, state } = this.host
    const b = this.brain
    const body = this.body
    const speed = Math.hypot(b.vx, b.vz)
    const reload = b.reloading > 0 ? 1 - b.reloading / PARTNER.reloadTime : 0
    const pose = partnerPose({
      stride: b.stride, speed, twist: partnerTwist(b), aimPitch: b.aimPitch,
      alert: b.mode === 'engage' ? 1 : b.mode === 'check' ? 0.6 : 0.15,
      time: state.time, reload, sinceShot: this.sinceShot,
    })
    body.root.position.set(b.x, this.y, b.z)
    body.root.rotation.set(0, b.heading, 0)
    body.hips.position.set(pose.hipSway, 0.95 + pose.hipY, 0)
    body.hips.rotation.set(0, 0, pose.hipRoll)
    body.spine.rotation.set(-pose.spineLean, pose.spineTwist, -pose.hipRoll * 0.6, 'YXZ')
    body.chest.rotation.set(pose.chestPitch * 0.5, 0, 0)
    body.head.rotation.set(pose.headPitch, pose.headYaw, 0, 'YXZ')
    const legs = [[pose.thighL, pose.kneeL, pose.footL], [pose.thighR, pose.kneeR, pose.footR]]
    for (let i = 0; i < 2; i++) {
      body.thighs[i].rotation.x = -legs[i][0]
      body.knees[i].rotation.x = -legs[i][1]
      body.ankles[i].rotation.x = legs[i][2] * 0.6 + legs[i][1] * 0.35
    }
    poseSupport(body, pose.supportDrop)

    // Point the weapon exactly along the brain's beam (world space).
    body.root.updateMatrixWorld(true)
    body.aim.parent!.getWorldQuaternion(_q).invert()
    const world = new THREE.Quaternion().setFromEuler(new THREE.Euler(b.aimPitch + pose.gunKick, b.aimYaw, 0, 'YXZ'))
    body.aim.quaternion.copy(_q.multiply(world))
    body.aim.position.set(0, 0.22, -0.04 + pose.gunPull)
    body.aim.updateMatrixWorld(true)

    // Light.
    const apex = body.lamp.getWorldPosition(new THREE.Vector3())
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(body.lamp.getWorldQuaternion(new THREE.Quaternion())).normalize()
    this.beam.position.copy(apex)
    this.beam.target.position.copy(apex).addScaledVector(dir, 4)
    this.beam.target.updateMatrixWorld()

    // Reach of the volume: the first surface along the beam (10 Hz).
    this.reachClock -= 1
    if (this.reachClock <= 0) {
      this.reachClock = 6
      this.reach = this.probe.first(apex, dir, BEAM.distance)
    }
    const length = Math.min(BEAM.maxCone, Math.max(0.6, this.reach))
    this.coneLength += (length - this.coneLength) * 0.35
    this.beam.intensity = BEAM.intensity * bounceBoost(this.reach)

    const camPos = camera.getWorldPosition(new THREE.Vector3())
    const inside = cameraInCone(apex, dir, BEAM.angle, this.coneLength, camPos)
    const radius = Math.tan(BEAM.angle * 0.92) * this.coneLength
    this.cone.position.copy(apex)
    this.cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir)
    this.cone.scale.set(radius, radius, this.coneLength)
    const cu = this.coneMat.uniforms
    cu.apex.value.copy(apex)
    cu.axis.value.copy(dir)
    cu.strength.value = 0.075 * (1 - 0.85 * inside)

    const u = this.dustMat.uniforms
    u.apex.value.copy(apex)
    u.axis.value.copy(dir)
    u.reach.value = this.coneLength
    u.centre.value.copy(apex).addScaledVector(dir, Math.min(2.6, this.coneLength * 0.5))
    u.scale.value = 26 * (this.size.height > 0 ? this.size.height / 720 : 1)

    // Lens glare toward the camera, hidden behind walls and the partner's own back.
    const toCam = camPos.clone().sub(apex)
    const distance = toCam.length()
    this.occlusionClock -= 1
    if (this.occlusionClock <= 0) {
      this.occlusionClock = 5
      const blocked = distance > 0.2 &&
        this.probe.first(apex.clone().addScaledVector(toCam, 0.04 / distance), toCam.clone().normalize(), distance - 0.1, body.meshes.filter(m => m !== body.lens)) < distance - 0.12
      this.occlusion = blocked ? 1 : 0
    }
    const facing = glareFacing(dir, toCam, BEAM.angle)
    this.glareVisibility += ((1 - this.occlusion) - this.glareVisibility) * 0.3
    const glareOn = facing * this.glareVisibility
    const far = Math.max(1, distance / 5)
    const near = apex.clone().addScaledVector(toCam, Math.min(0.05, distance * 0.5) / Math.max(distance, 1e-3))
    this.glare.position.copy(near)
    this.halo.position.copy(near)
    this.glare.scale.setScalar((0.05 + 0.28 * facing) * far)
    this.halo.scale.setScalar((0.25 + 1.7 * facing * facing) * far)
    ;(this.glare.material as THREE.SpriteMaterial).opacity = Math.min(1, glareOn * 1.4)
    ;(this.halo.material as THREE.SpriteMaterial).opacity = glareOn * glareOn * 0.75
    this.glare.visible = this.halo.visible = glareOn > 0.01

    // Muzzle flash: a single bright frame or two, lights the corridor warm.
    const flash = Math.max(0, 1 - this.sinceShot / 0.06)
    const muzzle = body.muzzle.getWorldPosition(new THREE.Vector3())
    this.flashLight.position.copy(muzzle)
    this.flashLight.intensity = flash * 55
    this.flash.visible = flash > 0
    if (flash > 0) {
      this.flash.position.copy(muzzle)
      this.flash.scale.setScalar(0.22 + 0.25 * flash)
      ;(this.flash.material as THREE.SpriteMaterial).rotation = state.time * 37
    }
  }

  /** Green teammate box, after the frame is drawn so matrices are final. */
  overlay() {
    const now = this.host.state.time
    for (let i = this.captionLines.length - 1; i >= 0; i--) {
      const line = this.captionLines[i]
      if (now >= line.end) { line.node.remove(); this.captionLines.splice(i, 1) }
    }
    const { width, height } = this.size
    if (!this.showTag || !(width > 0 && height > 0)) { this.tag.hidden = true; return }
    const { camera } = this.host
    const body = this.body
    const camPos = camera.getWorldPosition(new THREE.Vector3())
    const chest = body.chest.getWorldPosition(new THREE.Vector3())
    const dist = camPos.distanceTo(chest)
    // Line of sight to the chest or head, re-checked at ~12 Hz.
    this.tagClock -= 1
    if (this.tagClock <= 0) {
      this.tagClock = 5
      const head = body.head.getWorldPosition(new THREE.Vector3()).add(_a.set(0, 0.1, 0))
      const clear = (p: THREE.Vector3) => {
        const d = p.clone().sub(camPos)
        const len = d.length()
        return this.probe.first(camPos, d.divideScalar(len), len) >= len - 0.15
      }
      if (dist < 24 && (clear(chest) || clear(head))) this.tagSeen = now
    }
    const visible = now - this.tagSeen < 0.25
    let rect: Rect | null = null
    if (visible) {
      const right = _b.set(1, 0, 0).applyQuaternion(camera.quaternion)
      right.y = 0
      right.normalize()
      const feet = body.root.getWorldPosition(new THREE.Vector3())
      const top = body.head.getWorldPosition(new THREE.Vector3()).add(_a.set(0, 0.22, 0))
      const pts: THREE.Vector3[] = []
      for (const p of [top, chest, feet]) {
        for (const s of [-1, 1]) pts.push(p.clone().addScaledVector(right, s * (p === chest ? 0.3 : 0.2)))
      }
      camera.updateMatrixWorld()
      const warp = lens && camera.fov === fitFov(lens.CHEST_CAMERA.fov, camera.aspect) ? lens.barrelNdc : undefined
      const ndc: { x: number; y: number }[] = []
      let behind = false
      for (const p of pts) {
        const v = p.applyMatrix4(camera.matrixWorldInverse)
        if (-v.z < camera.near) { behind = true; break }
        v.applyMatrix4(camera.projectionMatrix)
        ndc.push(warp ? warp(v.x, v.y, camera.aspect) : { x: v.x, y: v.y })
      }
      if (!behind) rect = tagRect(ndc, width, height)
    }
    if (!rect) {
      this.tag.hidden = true
      this.tagBox = null
      return
    }
    this.tagBox = followRect(this.tagBox, rect, now - this.tagLast)
    this.tagLast = now
    const r = this.tagBox
    this.tag.hidden = false
    this.tag.style.transform = `translate(${r.left.toFixed(1)}px,${r.top.toFixed(1)}px)`
    this.tag.style.width = r.width.toFixed(1) + 'px'
    this.tag.style.height = r.height.toFixed(1) + 'px'
  }

  dispose() {
    const { scene, state } = this.host
    window.removeEventListener('bodycam:zombie', this.listener)
    scene.remove(this.group)
    if (state.lights) {
      for (const light of [this.beam, this.flashLight]) {
        const i = state.lights.indexOf(light)
        if (i >= 0) state.lights.splice(i, 1)
      }
    }
    this.body.dispose()
    this.beam.shadow.map?.dispose()
    this.beam.dispose()
    this.flashLight.dispose()
    this.cone.geometry.dispose()
    this.coneMat.dispose()
    this.dust.geometry.dispose()
    this.dustMat.dispose()
    for (const s of [this.glare, this.halo, this.flash]) s.material.dispose()
    for (const t of this.textures) t.dispose()
    this.layer.remove()
    if (scene.userData.bodycamPartner?.brain === this.brain) delete scene.userData.bodycamPartner
  }
}
