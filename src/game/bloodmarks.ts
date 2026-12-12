// Realism Stage 8 (REALISM_PROGRESS.md): blood that stays in the world, Gore: Full only.
// - Spatter on walls: a bullet that goes through a body carries blood on; if a wall, sandbag, post or crate is
//   within reach behind it, a spray lands there, stretched the way it was flying.
// - Pools: a body that dies bleeds a dark pool on the ground under its chest, spreading over several seconds.
// - Drying: fresh blood is wet, glossy and red; over a minute or two it goes dark brown and dull.
// One instanced mesh (one draw call) in a fixed pool, oldest reused first; growth and drying run in the shader
// from each mark's birth time, so nothing is updated per frame but one clock. Gore: Reduced or Off adds nothing
// (and hides what is there). Counts by tier: BLOODMARKS.max.
import * as THREE from 'three'
import { groundAt } from './map.ts'
import { settings } from '../engine/settings.ts'
import { FEET } from './reactions.ts'

export const BLOODMARKS = {
  /** Marks kept at once per tier (oldest reused); Low keeps none. */
  max: { high: 200, medium: 60, low: 0 } as Record<'high' | 'medium' | 'low', number>,
  /** How far behind a body a spray can reach (m), and its size there (m, grows with distance a little). */
  reach: 2.2,
  spray: 0.32,
  /** Pool: radius (m), seconds to spread, delay after death before it starts (the body lands first). */
  pool: 0.55,
  poolGrow: 9,
  poolDelay: 1.1,
  /** Seconds from wet red to dried brown. */
  dry: 120,
  wet: [0.075, 0.004, 0.003] as [number, number, number],
  dried: [0.03, 0.013, 0.009] as [number, number, number],
}

function sprayTexture(): THREE.Texture {
  // a splash: a dense core thrown off-centre, a fan of droplets and streaks beyond it (along +x, the flight)
  const N = 128, c = document.createElement('canvas')
  c.width = c.height = N
  const g = c.getContext('2d')!
  let s = 11
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  g.fillStyle = '#fff'
  const blob = (x: number, y: number, rad: number, a: number) => { g.globalAlpha = a; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill() }
  for (let i = 0; i < 14; i++) blob(46 + (r() - 0.5) * 22, 64 + (r() - 0.5) * 22, 6 + r() * 10, 0.85)
  for (let i = 0; i < 70; i++) {
    const a = (r() - 0.5) * 1.3, d = 20 + r() * 42
    const x = 46 + Math.cos(a) * d, y = 64 + Math.sin(a) * d * 0.8
    blob(x, y, 0.8 + r() * 3.2 * (1 - d / 70), 0.9)
    if (r() < 0.3) { g.globalAlpha = 0.6; g.lineWidth = 1 + r() * 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6 + r() * 10, y + (r() - 0.5) * 3); g.strokeStyle = '#fff'; g.stroke() }
  }
  const t = new THREE.CanvasTexture(c)
  return t
}

function poolTexture(): THREE.Texture {
  // a pool: one lumpy body with a few fingers running off
  const N = 128, c = document.createElement('canvas')
  c.width = c.height = N
  const g = c.getContext('2d')!
  let s = 29
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  g.fillStyle = '#fff'
  for (let i = 0; i < 18; i++) { const a = r() * 6.28, d = r() * 26; g.globalAlpha = 0.9; g.beginPath(); g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 14 + r() * 16, 0, Math.PI * 2); g.fill() }
  for (let i = 0; i < 5; i++) { const a = r() * 6.28; g.lineWidth = 5 + r() * 6; g.lineCap = 'round'; g.globalAlpha = 0.9; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * (44 + r() * 14), 64 + Math.sin(a) * (44 + r() * 14)); g.strokeStyle = '#fff'; g.stroke() }
  return new THREE.CanvasTexture(c)
}

export class BloodMarks {
  readonly mesh: THREE.InstancedMesh
  private size: number
  private next = 0
  private used = 0
  private time = { value: 0 }
  private born: THREE.InstancedBufferAttribute
  private kind: THREE.InstancedBufferAttribute
  private waiting: { at: number; pos: () => THREE.Vector3 }[] = []
  private m4 = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private v = new THREE.Vector3()
  private s = new THREE.Vector3()
  private z = new THREE.Vector3(0, 0, 1)

  constructor(scene: THREE.Scene) {
    this.size = BLOODMARKS.max.high
    const g = new THREE.PlaneGeometry(1, 1)
    this.born = new THREE.InstancedBufferAttribute(new Float32Array(this.size).fill(-1e6), 1)
    this.kind = new THREE.InstancedBufferAttribute(new Float32Array(this.size), 1)
    g.setAttribute('aBorn', this.born)
    g.setAttribute('aKind', this.kind)
    const spray = sprayTexture(), pool = poolTexture()
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, alphaMap: spray, transparent: true, depthWrite: false, metalness: 0, roughness: 0.15,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    })
    mat.name = 'blood-marks'
    const T = this.time
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uBmTime = T
      sh.uniforms.tBmPool = { value: pool }
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uBmTime; attribute float aBorn; attribute float aKind; varying float vBmAge; varying float vBmKind;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vBmAge = uBmTime - aBorn; vBmKind = aKind;
          // a pool spreads out over its first seconds (a spray lands at once)
          transformed.xy *= aKind > 0.5 ? mix(0.15, 1.0, 1.0 - pow(1.0 - clamp(vBmAge / ${BLOODMARKS.poolGrow.toFixed(1)}, 0.0, 1.0), 2.0)) : 1.0;`)
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tBmPool; varying float vBmAge; varying float vBmKind;')
        .replace('#include <alphamap_fragment>', `
          float bmA = vBmKind > 0.5 ? texture2D(tBmPool, vAlphaMapUv).g : texture2D(alphaMap, vAlphaMapUv).g;
          diffuseColor.a *= bmA;
          float bmDry = clamp(vBmAge / ${BLOODMARKS.dry.toFixed(1)}, 0.0, 1.0);
          diffuseColor.rgb = mix(vec3(${BLOODMARKS.wet.join(', ')}), vec3(${BLOODMARKS.dried.join(', ')}), bmDry) * (vBmKind > 0.5 ? 1.0 : 1.9); // a thin spray is redder than a deep pool`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(0.12, 0.8, clamp(vBmAge / 40.0, 0.0, 1.0)); // wet shine dulls as it dries')
    }
    mat.customProgramCacheKey = () => 'blood-marks'
    this.mesh = new THREE.InstancedMesh(g, mat, this.size)
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = true
    this.mesh.count = 0
    this.mesh.name = 'blood-marks'
    for (let k = 0; k < this.size; k++) this.mesh.setMatrixAt(k, this.m4.makeScale(0, 0, 0))
    scene.add(this.mesh)
  }

  get on(): boolean { return settings.gore === 'full' && this.cap > 0 }
  private get cap(): number { return BLOODMARKS.max[FEET.tier()] }

  private put(pos: THREE.Vector3, normal: THREE.Vector3, along: THREE.Vector3 | null, sx: number, sy: number, kind: number): void {
    const cap = Math.min(this.size, this.cap)
    if (this.next >= cap) this.next = 0
    const k = this.next++
    this.used = Math.max(this.used, k + 1)
    // the quad faces along the surface normal; its +x points the way the blood was flying (pools: any way)
    this.q.setFromUnitVectors(this.z, normal)
    if (along) {
      const x = this.v.set(1, 0, 0).applyQuaternion(this.q)
      const want = along.clone().addScaledVector(normal, -along.dot(normal))
      if (want.lengthSq() > 1e-6) {
        want.normalize()
        const ang = Math.atan2(x.clone().cross(want).dot(normal), x.dot(want))
        this.q.premultiply(new THREE.Quaternion().setFromAxisAngle(normal, ang))
      }
    } else this.q.premultiply(new THREE.Quaternion().setFromAxisAngle(normal, Math.random() * 6.28))
    this.m4.compose(this.v.copy(pos).addScaledVector(normal, 0.004 + (k % 5) * 0.0006), this.q, this.s.set(sx, sy, 1))
    this.mesh.setMatrixAt(k, this.m4)
    this.mesh.instanceMatrix.needsUpdate = true
    this.born.setX(k, this.time.value); this.born.needsUpdate = true
    this.kind.setX(k, kind); this.kind.needsUpdate = true
    this.mesh.count = this.used
  }

  /** A bullet left a body at `exit` flying along `dir`; `wall` is what it struck behind (point, normal, distance). */
  spray(dir: THREE.Vector3, wall: { point: THREE.Vector3; normal: THREE.Vector3; t: number }): void {
    if (!this.on || wall.t > BLOODMARKS.reach) return
    const sz = BLOODMARKS.spray * (0.8 + wall.t * 0.35) * (0.75 + Math.random() * 0.5)
    // a glancing hit smears it longer
    const graze = 1 / Math.max(0.35, Math.abs(dir.dot(wall.normal)))
    this.put(wall.point, wall.normal, dir, sz * Math.min(2.2, graze), sz, 0)
  }

  /** A body died: in a moment a pool spreads on the ground under `pos()` (read when it starts). */
  pool(pos: () => THREE.Vector3): void {
    if (!this.on) return
    this.waiting.push({ at: this.time.value + BLOODMARKS.poolDelay, pos })
  }

  update(dt: number): void {
    this.time.value += dt
    this.mesh.visible = this.on
    for (let i = this.waiting.length - 1; i >= 0; i--) {
      const w = this.waiting[i]
      if (this.time.value < w.at) continue
      this.waiting.splice(i, 1)
      if (!this.on) continue
      const p = w.pos()
      const r = BLOODMARKS.pool * (0.75 + Math.random() * 0.5) * 2
      this.put(this.v.set(p.x, groundAt(p.x, p.z) + 0.006, p.z).clone(), new THREE.Vector3(0, 1, 0), null, r, r * (0.8 + Math.random() * 0.4), 1)
    }
  }
}
