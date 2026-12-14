// Step 3 of "look like the video": mist in the air and shafts of light through it. Mist: wide, soft, low cards
// drifting round you (each has a place in a square tile wrapped round the camera, like the grass carpet), thicker
// in the wood, faded out close to the camera and at the tile's edge so you never see one start or end; lit by the
// sky (brighter than the fog behind it, so it reads as haze hanging between the trees). Light shafts: a few long,
// faint, slanted planes along the moon's (or the low sun's) direction in the wood near you, turned to face the
// camera round their own length, fading when seen edge-on. Two draw calls. None on Low.
import * as THREE from 'three'
import { terrainAt } from './terrain.ts'
import { Quads } from '../../game/fires.ts'
import type { Tracker } from '../../genre/track.ts'

/** Tim: the mist and the light shafts. */
export const MIST = {
  cards: { low: 0, medium: 36, high: 64 } as Record<string, number>,
  /** the tile wrapped round the camera (m, half its side) */
  radius: 42,
  /** no mist nearer the camera than near[0], full from near[1] (m) */
  near: [4, 11] as [number, number],
  size: { w: [10, 18] as [number, number], h: [3.5, 7] as [number, number] },
  /** how thick: in the wood / in town, by night and by day (dawn and dusk get the night's) */
  alpha: { wood: 0.8, town: 0.25, day: 0.35 },
  /** mist colour: by day the fog colour × lift; at night this moonlit grey (linear) */
  lift: 1.15, moon: [0.1, 0.115, 0.135] as [number, number, number],
  drift: 0.35,
  woodFrom: 82,
  shafts: { low: 0, medium: 5, high: 9 } as Record<string, number>,
  shaft: { len: 26, w: [1.2, 2.6] as [number, number], radius: 30, alpha: 0.2, color: 0xb8c8e0 },
}

function mistTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96
  const g = c.getContext('2d')!
  let s = 5
  const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  for (let i = 0; i < 60; i++) { // soft lumps along a band, thinning to the ends and the top
    const x = 30 + r() * 196, y = 48 + (r() - 0.35) * 30, rad = 14 + r() * 30
    const k = Math.sin(Math.PI * (x / 256)) * 0.3
    const gr = g.createRadialGradient(x, y, 0, x, y, rad)
    gr.addColorStop(0, `rgba(255,255,255,${k})`); gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr; g.fillRect(0, 0, 256, 96)
  }
  const t = new THREE.CanvasTexture(c)
  return t
}

function shaftTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 32; c.height = 128
  const g = c.getContext('2d')!
  const img = g.createImageData(32, 128)
  for (let y = 0; y < 128; y++) for (let x = 0; x < 32; x++) {
    const u = x / 31, v = y / 127
    const across = Math.pow(Math.sin(Math.PI * u), 2.2), along = Math.pow(Math.sin(Math.PI * v), 0.8) * (0.7 + 0.3 * Math.sin(v * 19 + u * 3))
    const a = Math.max(0, across * along) * 255, i = (y * 32 + x) * 4
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = a
  }
  g.putImageData(img, 0, 0)
  return new THREE.CanvasTexture(c)
}

interface Card { ox: number; oz: number; w: number; h: number; phase: number }

export class Mist {
  private quads: Quads | null = null
  private readonly cards: Card[] = []
  private shafts: THREE.InstancedMesh | null = null
  private readonly shaftSeeds: { ox: number; oz: number; w: number }[] = []
  private time = 0
  private readonly m4 = new THREE.Matrix4()
  private readonly v = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly q = new THREE.Quaternion()
  private readonly col = new THREE.Color()
  private readonly moonCol = new THREE.Color()
  private readonly ax = new THREE.Vector3()
  private readonly side = new THREE.Vector3()
  private readonly nrm = new THREE.Vector3()
  private readonly basis = new THREE.Matrix4()

  constructor(t: Tracker, root: THREE.Object3D, tier: string) {
    const M = MIST, n = M.cards[tier] ?? 0, ns = M.shafts[tier] ?? 0
    let s = 41
    const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    if (n) {
      const q = new Quads(n, t.track(mistTexture()), false)
      q.mesh.name = 'mist'; q.mesh.renderOrder = 1
      t.track(q.mesh.geometry); t.track(q.mat)
      root.add(q.mesh)
      this.quads = q
      for (let i = 0; i < n; i++) this.cards.push({ ox: (r() * 2 - 1) * M.radius, oz: (r() * 2 - 1) * M.radius, w: M.size.w[0] + r() * (M.size.w[1] - M.size.w[0]), h: M.size.h[0] + r() * (M.size.h[1] - M.size.h[0]), phase: r() * 6.28 })
    }
    if (ns) {
      const g = t.track(new THREE.PlaneGeometry(1, 1))
      const mat = t.track(new THREE.MeshBasicMaterial({ map: t.track(shaftTexture()), color: M.shaft.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true, opacity: M.shaft.alpha }))
      const m = new THREE.InstancedMesh(g, mat, ns)
      m.name = 'light-shafts'; m.frustumCulled = false; m.renderOrder = 2
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(ns * 3).fill(1), 3)
      root.add(m)
      this.shafts = m
      for (let i = 0; i < ns; i++) this.shaftSeeds.push({ ox: (r() * 2 - 1) * M.shaft.radius, oz: (r() * 2 - 1) * M.shaft.radius, w: M.shaft.w[0] + r() * (M.shaft.w[1] - M.shaft.w[0]) })
    }
  }

  /** `dark` 0 (day) .. 1 (night); `sunDir` points to the sun or moon; `fog` the scene's fog colour. */
  update(dt: number, cam: THREE.Camera, dark: number, sunDir: THREE.Vector3, fog: THREE.Color | null, indoor: boolean): void {
    this.time += dt
    const M = MIST, cx = cam.position.x, cz = cam.position.z, R = M.radius
    const wrap = (o: number, c: number, span: number): number => c + ((((o - c + span) % (2 * span)) + 2 * span) % (2 * span)) - span
    const inWood = (x: number, z: number): number => THREE.MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(z)), M.woodFrom - 10, M.woodFrom + 6)
    const thick = (indoor ? 0 : 1) * (dark + (1 - dark) * M.alpha.day)
    if (this.quads) {
      const q = this.quads
      this.col.copy(fog ?? this.col.setRGB(0.1, 0.1, 0.1)).multiplyScalar(M.lift)
      this.col.lerp(this.moonCol.setRGB(M.moon[0], M.moon[1], M.moon[2]), dark)
      this.cards.forEach((c, i) => {
        const drift = this.time * M.drift
        const x = wrap(c.ox + drift, cx, R), z = wrap(c.oz + drift * 0.4, cz, R)
        const d = Math.hypot(x - cx, z - cz)
        const fade = THREE.MathUtils.smoothstep(d, M.near[0], M.near[1]) * (1 - THREE.MathUtils.smoothstep(d, R * 0.65, R))
        const a = thick * fade * THREE.MathUtils.lerp(M.alpha.town, M.alpha.wood, inWood(x, z)) * (0.8 + 0.2 * Math.sin(this.time * 0.3 + c.phase))
        this.v.set(x, terrainAt(x, z) + c.h * 0.36, z)
        this.m4.compose(this.v, this.q, this.s.set(c.w, c.h, 1))
        q.mesh.setMatrixAt(i, this.m4)
        q.col.setXYZW(i, this.col.r, this.col.g, this.col.b, a)
        q.spin.setX(i, 0)
      })
      if (fog) q.mat.uniforms.fogColor.value.copy(fog)
      q.mat.uniforms.fogDensity.value = 0 // the mist is the fog: not fogged again
      q.mesh.instanceMatrix.needsUpdate = true; q.col.needsUpdate = true; q.spin.needsUpdate = true
    }
    if (this.shafts) {
      const S = M.shaft, m = this.shafts
      // the shaft runs down from the light: along -sunDir, but never flatter than 35° (a low sun's shafts stay slanted)
      this.ax.copy(sunDir).normalize()
      if (this.ax.y < 0.57) { this.ax.y = 0.57; this.ax.normalize() }
      const strong = thick * (indoor ? 0 : 1)
      this.shaftSeeds.forEach((sd, i) => {
        const x = wrap(sd.ox, cx, S.radius), z = wrap(sd.oz, cz, S.radius)
        const wood = inWood(x, z), d = Math.hypot(x - cx, z - cz)
        // centre halfway along it, its foot on the ground at (x, z)
        this.v.set(x + this.ax.x * S.len * 0.5, terrainAt(x, z) + this.ax.y * S.len * 0.5, z + this.ax.z * S.len * 0.5)
        // turned round its own length to face the camera
        this.side.subVectors(cam.position, this.v).cross(this.ax).normalize()
        this.nrm.crossVectors(this.side, this.ax).normalize()
        const facing = Math.abs(this.nrm.dot(this.v.clone().sub(cam.position).normalize()))
        this.basis.makeBasis(this.side, this.ax, this.nrm)
        this.q.setFromRotationMatrix(this.basis)
        this.m4.compose(this.v, this.q, this.s.set(sd.w, S.len, 1))
        m.setMatrixAt(i, this.m4)
        const k = strong * wood * facing * THREE.MathUtils.smoothstep(d, 3, 9) * (1 - THREE.MathUtils.smoothstep(d, S.radius * 0.6, S.radius))
        m.setColorAt(i, this.col.setRGB(k, k, k))
      })
      this.q.identity()
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
  }
}
