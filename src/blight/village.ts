// Step 10 placeholder for Thornwick: flat frozen mud, a stone wall with an open timber gate, two torches.
// The dead come from the fields to the north (-z); the moon sits behind the village (+z).
// Phase E replaces this with the real village (blockout in Step 61).
import * as THREE from 'three'
import type { Walkable, Box } from '../engine/collide.ts'
import type { Tracker } from './memory.ts'
import { fireLight } from './light.ts'

export const SQUARE = {
  /** The wall runs along z = wallZ, with the gate gap |x| < gateHalf. */
  wallZ: -12,
  gateHalf: 2.2,
  wallH: 3.6,
  wallLen: 26,
}

export interface Torch { pos: THREE.Vector3; light: THREE.PointLight | null; flame: THREE.Sprite; seed: number }

export interface Village {
  group: THREE.Group
  walk: Walkable
  torches: Torch[]
  ground(x: number, z: number): number
  update(dt: number, t: number): void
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

export function buildVillage(t: Tracker, fireLights: number): Village {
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
  const torches: Torch[] = []
  ;[[-3.6, SQUARE.wallZ + 1.4], [3.6, SQUARE.wallZ + 1.4]].forEach(([x, z], i) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.2, 8), postMat)
    post.position.set(x, 1.1, z); post.castShadow = true
    group.add(post)
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }))
    flame.scale.set(0.45, 0.7, 1)
    flame.position.set(x, 2.45, z)
    group.add(flame)
    const light = i < fireLights ? fireLight('torch') : null
    if (light) { light.position.set(x, 2.5, z); group.add(light) }
    torches.push({ pos: new THREE.Vector3(x, 2.45, z), light, flame, seed: i * 3.7 })
  })
  // a few barrels and crates for scale
  const barrelMat = new THREE.MeshStandardMaterial({ map: plank, roughness: 0.8 })
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.9, 14), barrelMat)
    const x = -9 + i * 0.7 + (i > 2 ? 14 : 0), z = -6 + (i % 2) * 0.8
    b.position.set(x, 0.45, z); b.castShadow = b.receiveShadow = true
    group.add(b)
    boxes.push({ minX: x - 0.33, maxX: x + 0.33, minZ: z - 0.33, maxZ: z + 0.33, top: 0.9 })
  }
  t.track(group)
  const walk: Walkable = { ground: () => 0, boxes, ladders: [], minX: -110, maxX: 110, minZ: -110, maxZ: 110 }
  return {
    group, walk, torches, ground: () => 0,
    update(_dt, time) {
      for (const tc of torches) {
        const f = 0.82 + 0.12 * Math.sin(time * 7.3 + tc.seed) + 0.06 * Math.sin(time * 17.9 + tc.seed * 2)
        if (tc.light) tc.light.intensity = tc.light.userData.baseIntensity * f
        tc.flame.scale.set(0.42 + 0.06 * f, 0.62 + 0.14 * f, 1)
      }
    },
  }
}
