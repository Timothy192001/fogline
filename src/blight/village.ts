// Step 10 placeholder for Thornwick: flat frozen mud, a stone wall with an open timber gate, torches and braziers
// (fire light from fire.ts: only the nearest few are real lights).
// The dead come from the fields to the north (-z); the moon sits behind the village (+z).
// Phase E replaces this with the real village (blockout in Step 61).
import * as THREE from 'three'
import type { Walkable, Box } from '../engine/collide.ts'
import type { Tracker } from './memory.ts'
import { FireLights, type FireSource } from './fire.ts'
import { WET } from './wet.ts'
import type { FireKind } from './light.ts'
import type { TexSlot } from './textures.ts'
import type { PropLod } from './lod.ts'
import { mergeStatic, type MergeReport } from './merge.ts'

export const SQUARE = {
  /** The wall runs along z = wallZ, with the gate gap |x| < gateHalf. */
  wallZ: -12,
  gateHalf: 2.2,
  wallH: 3.6,
  wallLen: 26,
}

/** Where the lean-to shelter stands (probe test spot). */
export const SHELTER = { x: -13, z: 6 }
/** How often each shipped texture repeats on its surfaces (ground: tiles across the 240 m plane, ~3 m each). */
export const TEX_REPEAT = { mud: 80, stone: [4, 1] as [number, number], planks: [1, 1] as [number, number], barrel: [1, 1] as [number, number] }

export interface Torch { pos: THREE.Vector3; src: FireSource; flame: THREE.Sprite; size: number }

export interface Village {
  group: THREE.Group
  walk: Walkable
  torches: Torch[]
  fires: FireLights
  /** Barrel places, their stand-in cylinders, and the shared materials the packed model's wood / iron use. */
  barrels: { spots: { x: number; y: number; z: number; rot: number }[]; standIns: THREE.Mesh[]; wood: THREE.MeshStandardMaterial; iron: THREE.MeshStandardMaterial }
  /** Props with levels of detail (lod.ts), updated every frame against `lodDist` (the tier's). */
  props: PropLod[]
  lodDist: readonly number[]
  /** What merging static meshes did (null with ?merge=0). */
  mergeReport: MergeReport | null
  /** Material slots that wear the shipped texture sets (textures.ts); painted stand-ins until those load. */
  texSlots: TexSlot[]
  /** Materials that get darker and shinier in rain (wet.ts). */
  wetMats: THREE.MeshStandardMaterial[]
  ground(x: number, z: number): number
  update(dt: number, t: number, camera: THREE.Vector3): void
  /** Realism Stage 2: where the gate is (the dead outside head for it), where the player starts, where the dead come from. */
  gate: { x: number; z: number; half: number }
  start: { x: number; z: number; yaw: number }
  deadSpawn: { x: [number, number]; z: [number, number] }
}

/** A canvas texture made from a painter; tracked so leaving frees it. */
export function paintTexture(t: Tracker, size: number, paint: (g: CanvasRenderingContext2D, s: number) => void, repeat = 1, srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  paint(c.getContext('2d')!, size)
  const tex = t.track(new THREE.CanvasTexture(c))
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace // data maps stay linear
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeat, repeat)
  tex.anisotropy = 4
  return tex
}

const rnd = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }

export function buildVillage(t: Tracker, fireLights: number, fireShadows = 0, halos = false): Village {
  const group = new THREE.Group()
  group.name = 'village'
  const r = rnd(7)
  // frozen mud: dark brown blotches, pale frost specks
  const mud = paintTexture(t, 512, (g, s) => {
    g.fillStyle = '#2b241d'; g.fillRect(0, 0, s, s)
    for (let i = 0; i < 2600; i++) { const l = 10 + r() * 16; g.fillStyle = `hsla(28, 18%, ${l}%, ${0.25 + r() * 0.4})`; const w = 4 + r() * 26; g.beginPath(); g.ellipse(r() * s, r() * s, w, w * (0.3 + r() * 0.7), r() * 3, 0, 7); g.fill() }
    for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(190, 200, 215, ${0.05 + r() * 0.12})`; g.fillRect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2) }
  }, 40)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshStandardMaterial({ map: mud, roughness: 0.95, color: 0xa09a90 }))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  group.add(ground)
  // coursed rubble stone
  const stone = paintTexture(t, 512, (g, s) => {
    g.fillStyle = '#3e3d3a'; g.fillRect(0, 0, s, s)
    let y = 0
    while (y < s) {
      const h = 22 + r() * 26
      let x = -r() * 40
      while (x < s) { const w = 30 + r() * 60, l = 28 + r() * 22; g.fillStyle = `hsl(${30 + r() * 20}, ${6 + r() * 8}%, ${l}%)`; g.fillRect(x + 2, y + 2, w - 4, h - 4); x += w }
      y += h
    }
  }, 1)
  const wallMat = new THREE.MeshStandardMaterial({ map: stone, roughness: 0.92 })
  stone.repeat.set(4, 1)
  const boxes: Box[] = []
  const halfLen = SQUARE.wallLen / 2
  for (const side of [-1, 1]) {
    const len = halfLen - SQUARE.gateHalf
    const w = new THREE.Mesh(new THREE.BoxGeometry(len, SQUARE.wallH, 1.4), wallMat)
    const cx = side * (SQUARE.gateHalf + len / 2)
    w.position.set(cx, SQUARE.wallH / 2, SQUARE.wallZ)
    w.castShadow = w.receiveShadow = true
    group.add(w)
    boxes.push({ minX: cx - len / 2, maxX: cx + len / 2, minZ: SQUARE.wallZ - 0.7, maxZ: SQUARE.wallZ + 0.7, top: 99 })
    // a gate tower each side
    const tw = new THREE.Mesh(new THREE.BoxGeometry(2.6, SQUARE.wallH + 1.6, 2.6), wallMat)
    tw.position.set(side * (SQUARE.gateHalf + 1.3), (SQUARE.wallH + 1.6) / 2, SQUARE.wallZ)
    tw.castShadow = tw.receiveShadow = true
    group.add(tw)
  }
  // timber gate leaves, standing open inward
  const plank = paintTexture(t, 256, (g, s) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = `hsl(28, ${22 + r() * 10}%, ${16 + r() * 8}%)`; g.fillRect(i * s / 8, 0, s / 8 - 2, s) }
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.25})`; g.fillRect(r() * s, r() * s, 1, 6 + r() * 30) }
  })
  const leafMat = new THREE.MeshStandardMaterial({ map: plank, roughness: 0.85 })
  for (const side of [-1, 1]) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(SQUARE.gateHalf, 3.2, 0.14), leafMat)
    leaf.geometry.translate(side * -SQUARE.gateHalf / 2, 1.6, 0)
    leaf.position.set(side * SQUARE.gateHalf, 0, SQUARE.wallZ + 0.5)
    leaf.rotation.y = side * 1.25
    leaf.castShadow = true
    group.add(leaf)
  }
  // torches on posts by the gate, inside the wall
  const flameTex = paintTexture(t, 64, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s * 0.62, 1, s / 2, s * 0.6, s / 2)
    gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.25, 'rgba(255,170,70,0.9)'); gr.addColorStop(0.6, 'rgba(200,70,20,0.35)'); gr.addColorStop(1, 'rgba(120,30,0,0)')
    g.fillStyle = gr; g.fillRect(0, 0, s, s)
  })
  const postMat = new THREE.MeshStandardMaterial({ color: 0x2a1e14, roughness: 0.9 })
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1c1b1a, roughness: 0.6, metalness: 0.8 })
  const fires = new FireLights(t, fireLights, fireShadows, halos)
  group.add(fires.group)
  const torches: Torch[] = []
  const addFire = (kind: FireKind, x: number, z: number) => {
    const brazier = kind === 'brazier'
    const top = brazier ? 1.05 : 2.45
    if (brazier) {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.22, 0.3, 14, 1, true), ironMat)
      bowl.position.set(x, 0.85, z) // no shadow: embers inside light the ground under the rim too
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, 0.75, 6), ironMat)
      stand.position.set(x, 0.37, z); stand.castShadow = true
      group.add(bowl, stand)
      boxes.push({ minX: x - 0.42, maxX: x + 0.42, minZ: z - 0.42, maxZ: z + 0.42, top: 1.0 })
    } else {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.2, 8), postMat)
      post.position.set(x, 1.1, z); post.castShadow = true
      group.add(post)
    }
    const size = brazier ? 1.7 : 1
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }))
    flame.position.set(x, top + (brazier ? 0.25 : 0), z)
    group.add(flame)
    const pos = new THREE.Vector3(x, top + (brazier ? 0.42 : 0.05), z) // a brazier's flames stand well above the bowl rim
    torches.push({ pos, src: fires.add(kind, pos, 0), flame, size })
  }
  // torches by the gate and along the wall, braziers in the square: pools of warm light with dark gaps
  addFire('torch', -3.6, SQUARE.wallZ + 1.4)
  addFire('torch', 3.6, SQUARE.wallZ + 1.4)
  addFire('torch', -11, SQUARE.wallZ + 1.4)
  addFire('torch', 11, SQUARE.wallZ + 1.4)
  addFire('brazier', -5, -1)
  addFire('brazier', 6, 5)
  const shedMat = new THREE.MeshStandardMaterial({ map: plank, roughness: 0.9 })
  // a lean-to shelter (a roof on four posts) away from the fires: the light probe test spot (Step 17)
  {
    const x = SHELTER.x, z = SHELTER.z
    const roof = new THREE.Mesh(new THREE.BoxGeometry(4, 0.15, 3), shedMat)
    roof.position.set(x, 2.45, z); roof.rotation.x = 0.12; roof.castShadow = roof.receiveShadow = true
    group.add(roof)
    const back = new THREE.Mesh(new THREE.BoxGeometry(4, 2.4, 0.12), shedMat)
    back.position.set(x, 1.2, z + 1.45); back.castShadow = back.receiveShadow = true
    group.add(back)
    boxes.push({ minX: x - 2, maxX: x + 2, minZ: z + 1.38, maxZ: z + 1.52, top: 2.4 })
    for (const [dx, dz] of [[-1.9, -1.4], [1.9, -1.4]]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2.5, 8), postMat)
      post.position.set(x + dx, 1.25, z + dz); post.castShadow = true
      group.add(post)
    }
  }
  // puddles: glassy dark water in the low spots, catching the torches and braziers (Step 20)
  const puddleTex = paintTexture(t, 128, (g, s) => {
    g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, s, s)
    for (let i = 0; i < 7; i++) {
      const x = s / 2 + (r() - 0.5) * s * 0.35, y = s / 2 + (r() - 0.5) * s * 0.35, rad = s * (0.16 + r() * 0.14)
      const gr = g.createRadialGradient(x, y, rad * 0.6, x, y, rad)
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill()
    }
  })
  const puddleMat = new THREE.MeshStandardMaterial({ color: WET.puddle.color, roughness: WET.puddle.roughness, alphaMap: puddleTex, transparent: true, opacity: WET.puddle.opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })
  for (const [x, z, sx, sz, rot] of [[-3.4, 1.3, 2.2, 1.4, 0.4], [-6.8, 1.8, 1.4, 1.1, 1.2], [4.6, 2.6, 1.8, 1.2, 2.0], [7.6, 7.2, 2.4, 1.5, 0.2], [1.2, -6.2, 2.6, 1.6, 1.0], [-2.2, -8.8, 1.6, 1.2, 2.6], [2.8, -3.2, 1.2, 0.9, 0.7]]) {
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), puddleMat)
    pm.rotation.set(-Math.PI / 2, 0, rot)
    pm.scale.set(sx, sz, 1)
    pm.position.set(x, 0.008, z)
    pm.receiveShadow = true
    pm.renderOrder = 0
    group.add(pm)
  }
  // a few barrels and crates for scale
  const barrelMat = new THREE.MeshStandardMaterial({ map: plank, roughness: 0.8 })
  const standIns: THREE.Mesh[] = [], spots: { x: number; y: number; z: number; rot: number }[] = []
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.9, 14), barrelMat)
    const x = -9 + i * 0.7 + (i > 2 ? 14 : 0), z = -6 + (i % 2) * 0.8
    b.position.set(x, 0.45, z); b.castShadow = b.receiveShadow = true
    b.userData.dynamic = true // a stand-in: swapped for the packed barrel model once it loads (world.ts)
    group.add(b)
    standIns.push(b)
    spots.push({ x, y: 0, z, rot: i * 1.7 })
    boxes.push({ minX: x - 0.33, maxX: x + 0.33, minZ: z - 0.33, maxZ: z + 0.33, top: 0.9 })
  }
  // one mesh per material for everything static (walls + towers, posts, boards, iron): fewer draw calls
  const noMerge = typeof location !== 'undefined' && new URLSearchParams(location.search).get('merge') === '0'
  const mergeReport = noMerge ? null : mergeStatic(group)
  t.track(group)
  const walk: Walkable = { ground: () => 0, boxes, ladders: [], minX: -110, maxX: 110, minZ: -110, maxZ: 110 }
  return {
    group, walk, torches, ground: () => 0,
    gate: { x: 0, z: SQUARE.wallZ, half: SQUARE.gateHalf },
    start: { x: 0, z: -2, yaw: 0 },
    deadSpawn: { x: [-26, 26], z: [-24, -38] },
    wetMats: [ground.material as THREE.MeshStandardMaterial, wallMat, leafMat, barrelMat, postMat, shedMat],
    texSlots: [
      { set: 'mud', mats: [ground.material as THREE.MeshStandardMaterial], repeat: [TEX_REPEAT.mud, TEX_REPEAT.mud] },
      { set: 'stone', mats: [wallMat], repeat: TEX_REPEAT.stone },
      { set: 'wood', mats: [leafMat], repeat: TEX_REPEAT.planks, turn: 1 }, // gate boards upright
      { set: 'wood', mats: [shedMat], repeat: TEX_REPEAT.planks },
      { set: 'wood', mats: [barrelMat], repeat: TEX_REPEAT.barrel, turn: 1 }, // staves upright
    ],
    fires,
    barrels: { spots, standIns, wood: barrelMat, iron: ironMat },
    props: [],
    lodDist: [14, 40, 60],
    mergeReport,
    update(dt, _time, camera) {
      fires.update(dt, camera)
      for (const p of this.props) p.update(dt, p.object.position.distanceTo(camera), this.lodDist)
      for (const tc of torches) {
        const f = tc.src.f
        tc.flame.scale.set((0.38 + 0.1 * f) * tc.size, (0.5 + 0.25 * f) * tc.size, 1)
      }
    },
  }
}
