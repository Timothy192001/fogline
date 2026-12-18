// Bullets hitting the world: holes that stay (splintered holes in timber, small craters in mud and sandbags),
// debris thrown out of the hole (wood splinters, mud clods, a spurt of sand), and sparks off iron with a
// ping and, now and then, the whine of a ricochet. Three instanced meshes in fixed pools: three draw calls,
// nothing created while playing. combat.ts calls hit() for every bullet that strikes something other
// than a zombie, next to its dust puffs.
import * as THREE from 'three'
import { groundAt } from './map.ts'
import type { Audio } from '../engine/audio.ts'
import { FEET } from './reactions.ts'

/** Tuning. */
export const IMPACTS = {
  /** Bullet holes kept at once (the oldest is reused). */
  holes: 96,
  /** On the low tier only this many holes are kept, and debris/sparks per hit are scaled by `lowK`. */
  holesLow: 40,
  lowK: 0.4,
  /** Debris pieces that may be thrown per second (mounted guns land ~10 rounds/s, a shotgun 8 pellets at
   *  once): a budget that refills at this rate, up to the same amount. */
  budget: 30,
  /** Size of a hole mark (m): timber, earth/sandbags, iron. */
  holeSize: { wood: 0.055, soft: 0.13, metal: 0.035 } as Record<Kind, number>,
  /** Debris pieces in flight or lying about, and per hit. */
  debris: 160,
  perHit: { wood: 5, soft: 6, metal: 0 } as Record<Kind, number>,
  /** Seconds debris lies on the floor before it is gone. */
  linger: 25,
  sparks: 48,
  /** Chance a hit on iron whines off as a ricochet. */
  ricochet: 0.45,
}

type Kind = 'wood' | 'soft' | 'metal' | 'water'
/** What a mesh name (map.ts) is made of. */
export function material(what: string): Kind {
  if (/water/.test(what)) return 'water'
  // same split as combat.ts's hit sound: ground, the mud floor, sandbags and tents are soft
  if (what === 'ground' || /sandbags|floor|tents/.test(what)) return 'soft'
  if (/iron|pickets|lantern/.test(what)) return 'metal'
  if (/revetment|posts|duck|frames|ladders|crates|trees/.test(what)) return 'wood'
  return 'soft'
}

/** A bullet hole: black hole, torn ring around it (white, tinted per hit), soft ragged edge. */
function holeTexture(): THREE.Texture {
  const N = 64, c = document.createElement('canvas')
  c.width = c.height = N
  const g = c.getContext('2d')!
  const img = g.createImageData(N, N)
  // jagged outline: radius per angle
  const jag = Array.from({ length: 32 }, () => 0.75 + Math.random() * 0.5)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (x + 0.5) / N * 2 - 1, dy = (y + 0.5) / N * 2 - 1
    const r = Math.hypot(dx, dy), a = Math.atan2(dy, dx)
    const k = (a / (Math.PI * 2) + 1) * 32
    const j = jag[Math.floor(k) % 32] * (1 - (k % 1)) + jag[Math.ceil(k) % 32] * (k % 1)
    const rr = r / j
    let v = 0, al = 0
    if (rr < 0.22) { v = 0.02; al = 1 } // the hole itself
    else if (rr < 0.3) { v = 0.25; al = 1 } // its scorched lip
    else if (rr < 0.9) {
      // torn fibres / thrown earth: streaky, fading out
      const streak = 0.6 + 0.4 * Math.sin(a * 23 + Math.sin(a * 7) * 3)
      v = 0.75 + 0.25 * Math.random()
      al = Math.max(0, 1 - (rr - 0.3) / 0.6) * streak * 0.9
    }
    al *= Math.min(1, Math.max(0, (1 - r) / 0.15)) // never reach the square's edge
    const i = (y * N + x) * 4
    img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(v * 255)
    img.data[i + 3] = Math.round(al * 255)
  }
  g.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

interface Bit { p: THREE.Vector3; v: THREE.Vector3; rot: THREE.Euler; w: THREE.Vector3; s: THREE.Vector3; t: number; rest: boolean; live: boolean }

export class Impacts {
  private holes: THREE.InstancedMesh
  private hi = 0
  private debris: THREE.InstancedMesh
  private bits: Bit[] = []
  private di = 0
  private sparks: THREE.InstancedMesh
  private sp: { p: THREE.Vector3; v: THREE.Vector3; t: number; life: number }[] = []
  private si = 0
  private m4 = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private roll = new THREE.Quaternion()
  private reflected = new THREE.Vector3()
  private v = new THREE.Vector3()
  private s = new THREE.Vector3()
  private col = new THREE.Color()
  private zero = new THREE.Matrix4().makeScale(0, 0, 0)
  private z = new THREE.Vector3(0, 0, 1)
  private left = IMPACTS.budget
  /** Detail tier (game.ts sets perf.tier through FEET.tier; read each hit). */
  tier: () => 'high' | 'medium' | 'low' = () => FEET.tier()

  constructor(scene: THREE.Scene, private audio: Audio) {
    const holeMat = new THREE.MeshStandardMaterial({
      map: holeTexture(), transparent: true, depthWrite: false, roughness: 0.95,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    })
    this.holes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), holeMat, IMPACTS.holes)
    this.holes.receiveShadow = true
    // Shave the corners of the shared block into an uneven wedge. The same
    // eight corners read as split fibres when stretched and clods when squat.
    const chip = new THREE.BoxGeometry(1, 1, 1)
    const corners = chip.getAttribute('position')
    for (let i = 0; i < corners.count; i++) {
      const x = corners.getX(i), y = corners.getY(i), z = corners.getZ(i)
      corners.setXYZ(i, x * (.78 - .44*z) + .28*z, y * (.71 - .52*z) - .19*x, z + .3*x*y)
    }
    chip.computeVertexNormals()
    this.debris = new THREE.InstancedMesh(chip, new THREE.MeshStandardMaterial({ roughness: 0.9 }), IMPACTS.debris)
    const sparkGeo = new THREE.BoxGeometry(1, 1, 1)
    sparkGeo.translate(0, 0, -0.5) // a streak trailing behind its head
    const points = sparkGeo.getAttribute('position')
    const heat = new THREE.Float32BufferAttribute(new Float32Array(points.count*3), 3)
    for (let i = 0; i < points.count; i++) {
      if (points.getZ(i) < 0) {
        points.setXY(i, points.getX(i)*.15, points.getY(i)*.15)
        heat.setXYZ(i, .065, .006, .001)
      } else heat.setXYZ(i, 1.5, 1, .67)
    }
    sparkGeo.setAttribute('color', heat)
    this.sparks = new THREE.InstancedMesh(sparkGeo, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }), IMPACTS.sparks)
    for (const m of [this.holes, this.debris, this.sparks]) {
      m.frustumCulled = false
      m.castShadow = false
      for (let k = 0; k < m.count; k++) m.setMatrixAt(k, this.zero)
      scene.add(m)
    }
    for (let k = 0; k < IMPACTS.holes; k++) this.holes.setColorAt(k, this.col.set(0xffffff))
    for (let k = 0; k < IMPACTS.debris; k++) {
      this.debris.setColorAt(k, this.col.set(0xffffff))
      this.bits.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), rot: new THREE.Euler(), w: new THREE.Vector3(), s: new THREE.Vector3(), t: 0, rest: true, live: false })
    }
    for (let k = 0; k < IMPACTS.sparks; k++) {
      this.sparks.setColorAt(k, this.col.set(0xffffff))
      this.sp.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 1, life: 0 })
    }
    // idle instances still cost triangles: draw only up to the highest one in use
    this.holes.count = this.debris.count = this.sparks.count = 0
  }

  /** A bullet struck `what` (a map mesh name) at `point`, surface facing `normal`, flying along `dir`. */
  hit(point: THREE.Vector3, normal: THREE.Vector3, what: string, dir: THREE.Vector3): void {
    const kind = material(what)
    if (kind === 'water') return // the dust puff does for a splash
    // ---- the hole
    const size = IMPACTS.holeSize[kind] * (0.8 + Math.random() * 0.45)
    this.q.setFromUnitVectors(this.z, normal)
    // A grazing hit gouges along the bullet's projection onto the surface.
    // Rotate the shot vector into decal space to keep the slash on its plane.
    this.v.copy(dir).applyQuaternion(this.roll.copy(this.q).invert())
    const grazing = 1 - Math.min(1, Math.abs(this.v.z))
    const turn = grazing > .1 ? Math.atan2(this.v.y, this.v.x) : Math.random()*Math.PI*2
    this.q.multiply(this.roll.setFromAxisAngle(this.z, turn))
    this.v.copy(point).addScaledVector(normal, 0.003)
    this.m4.compose(this.v, this.q, this.s.set(size*(1+1.45*grazing*grazing), size, 1))
    this.holes.setMatrixAt(this.hi, this.m4)
    this.holes.count = Math.max(this.holes.count, this.hi + 1)
    // freshly torn timber shows pale; earth shows dark and wet; iron a bright scrape
    const tint = kind === 'wood' ? 0xc9ab80 : kind === 'metal' ? 0x9a948a : what === 'sandbags' ? 0x6b5a40 : 0x2c2219
    this.holes.setColorAt(this.hi, this.col.set(tint).multiplyScalar(0.85 + Math.random() * 0.3))
    this.holes.instanceMatrix.needsUpdate = true
    if (this.holes.instanceColor) this.holes.instanceColor.needsUpdate = true
    const low = this.tier() === 'low'
    this.hi = (this.hi + 1) % (low ? IMPACTS.holesLow : IMPACTS.holes)
    // ---- debris, thrown back out of the hole (mostly along the surface normal, a little along the bullet)
    // when many rounds land at once (mounted gun, shotgun pellets) the budget thins the debris out
    const n = Math.min(Math.floor(this.left), Math.round(IMPACTS.perHit[kind] * (low ? IMPACTS.lowK : 1)))
    this.left -= n
    for (let c = 0; c < n; c++) {
      const b = this.bits[this.di]
      const sp = kind === 'wood' ? 2 + Math.random() * 3 : 1.5 + Math.random() * 2.5
      b.p.copy(point).addScaledVector(normal, 0.01)
      b.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(1.1).add(normal).addScaledVector(dir, 0.25).normalize().multiplyScalar(sp)
      b.v.y += Math.random() * 1.2
      b.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)
      b.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(kind === 'wood' ? 40 : 15)
      if (kind === 'wood') {
        const l = 0.02 + Math.random() * 0.05
        b.s.set(0.004 + Math.random() * 0.004, 0.003 + Math.random() * 0.003, l)
        this.debris.setColorAt(this.di, this.col.set(Math.random() < 0.6 ? 0xb8996c : 0x5e4630))
      } else {
        const r = what === 'sandbags' ? 0.006 + Math.random() * 0.008 : 0.01 + Math.random() * 0.02
        b.s.set(r * (0.8 + Math.random() * 0.5), r * (0.6 + Math.random() * 0.4), r * (0.8 + Math.random() * 0.5))
        this.debris.setColorAt(this.di, this.col.set(what === 'sandbags' ? 0x7a6a4c : 0x2f261c).multiplyScalar(0.8 + Math.random() * 0.4))
      }
      b.t = 0; b.rest = false; b.live = true
      this.di = (this.di + 1) % IMPACTS.debris
    }
    if (n && this.debris.instanceColor) this.debris.instanceColor.needsUpdate = true
    // ---- iron: sparks, a ping, sometimes a ricochet whining away
    if (kind === 'metal') this.strikeIron(point, normal, dir)
  }

  /** Iron struck (and the Brute's armour, Step 54): sparks, a ping, sometimes a ricochet whining away. No hole. */
  strikeIron(point: THREE.Vector3, normal: THREE.Vector3, dir: THREE.Vector3): void {
    const low = this.tier() === 'low'
    {
      const k = Math.max(1, Math.round((4 + Math.floor(Math.random() * 5)) * (low ? IMPACTS.lowK : 1) * Math.min(1, this.left / 8 + 0.3)))
      // the bullet glances off: reflect it about the surface
      const out = this.reflected.copy(dir).reflect(normal).normalize()
      for (let c = 0; c < k; c++) {
        const s = this.sp[this.si]
        s.p.copy(point).addScaledVector(normal, 0.01)
        // One fast shaving follows the reflected round. Smaller fragments fan out.
        s.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
          .multiplyScalar(c === 0 ? .22 : 1.85).add(out).addScaledVector(normal, c === 0 ? .14 : .72)
          .normalize().multiplyScalar(c === 0 ? 12 : 3 + Math.random() * 6)
        if (s.v.dot(normal) < 0) s.v.reflect(normal)
        s.t = 0; s.life = 0.12 + Math.random() * 0.25
        this.si = (this.si + 1) % IMPACTS.sparks
      }
      this.audio.play('ping', { at: point, volume: 0.8, ref: 4, rate: 0.9 + Math.random() * 0.25 })
      if (Math.random() < IMPACTS.ricochet) this.audio.play('ricochet', { at: point, volume: 0.75, ref: 6, rate: 0.85 + Math.random() * 0.3 })
    }
  }

  update(dt: number): void {
    this.left = Math.min(IMPACTS.budget, this.left + IMPACTS.budget * dt)
    // debris: fly, tumble, land on the trench floor or ground, lie a while
    let moved = false, top = -1
    for (let k = 0; k < this.bits.length; k++) {
      const b = this.bits[k]
      if (!b.live) continue
      b.t += dt
      if (b.t > IMPACTS.linger) { b.live = false; this.debris.setMatrixAt(k, this.zero); moved = true; continue }
      top = k
      if (b.rest) continue
      moved = true
      b.v.y -= 9.8 * dt
      b.v.multiplyScalar(1 - dt * 0.6)
      b.p.addScaledVector(b.v, dt)
      b.rot.x += b.w.x * dt; b.rot.y += b.w.y * dt; b.rot.z += b.w.z * dt
      const gy = groundAt(b.p.x, b.p.z) + b.s.y * 0.5
      if (b.p.y < gy) {
        b.p.y = gy
        b.v.y = -b.v.y * 0.25
        b.v.x *= 0.35; b.v.z *= 0.35
        b.w.multiplyScalar(0.3)
        if (b.v.lengthSq() < 0.2) { b.rest = true; b.rot.x = (Math.random() - 0.5) * 0.3; b.rot.z = (Math.random() - 0.5) * 0.3 }
      }
      this.q.setFromEuler(b.rot)
      this.debris.setMatrixAt(k, this.m4.compose(b.p, this.q, b.s))
    }
    this.debris.count = top + 1
    if (moved) this.debris.instanceMatrix.needsUpdate = true
    // sparks: fast streaks that fall and die
    let lit = false, stop = -1
    for (let k = 0; k < this.sp.length; k++) {
      const s = this.sp[k]
      if (s.t >= s.life) continue
      s.t += dt
      lit = true
      if (s.t >= s.life) { this.sparks.setMatrixAt(k, this.zero); continue }
      stop = k
      const oldY = s.p.y
      s.v.multiplyScalar(Math.exp(-3.2*dt))
      s.v.y -= 9.8 * dt
      s.p.addScaledVector(s.v, dt)
      const floor = groundAt(s.p.x, s.p.z)
      if (oldY >= floor && s.p.y < floor) {
        s.p.y = floor + .003
        s.v.y *= -.38
        s.v.x *= .65; s.v.z *= .65
      }
      const sp = s.v.length()
      this.q.setFromUnitVectors(this.z, this.v.copy(s.v).divideScalar(sp || 1))
      const fade = 1 - s.t / s.life
      const width = .003 + .009*fade
      this.sparks.setMatrixAt(k, this.m4.compose(s.p, this.q, this.s.set(width, width, sp * .021)))
      this.sparks.setColorAt(k, this.col.setRGB(fade, fade*fade*.85, fade*fade*fade*.73))
    }
    this.sparks.count = stop + 1
    if (lit) {
      this.sparks.instanceMatrix.needsUpdate = true
      if (this.sparks.instanceColor) this.sparks.instanceColor.needsUpdate = true
    }
  }
}
