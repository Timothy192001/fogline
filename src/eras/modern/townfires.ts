// Realism stage 15 (B2): fires round Ridgeway at night. Burning barrels either side of the Holdfast gate, and
// bonfires out in the car park and on the playing field: turbulent flame cards (the WW1 game's fire shader), dark
// smoke lit orange from below, embers that rise and cool. Two real flickering lights go to the fires nearest the
// camera (a fixed count, so nothing recompiles as you walk); the rest only glow. Low quality: no lights.
import * as THREE from 'three'
import { Quads, flameTexture, smokeTexture, FIRE_TIME } from '../../game/fires.ts'
import type { Tracker } from '../../genre/track.ts'

/** Tim: where the fires are (x, z, size, barrel?) and how they look. */
export const TOWN_FIRES = {
  spots: [
    [-5.2, 17.6, 0.42, true], [5.2, 17.6, 0.42, true], // the gate
    [-44, -41, 1.25, false], // the car park
    [43, 44, 1.45, false], // the playing field
    [-28.4, 7, 0.42, true], [28.4, -12, 0.42, true], // barrels on the cross roads
  ] as [number, number, number, boolean][],
  flames: 12, smoke: 6, embers: 10,
  /** Light: intensity per size², range per size (m), how many real lights. */
  light: 70, range: 16, lights: 2,
  barrel: { r: 0.29, h: 0.86 },
  /** B3: the glow in the air round each fire (size m per fire size, strength at night). */
  haze: { size: 5.5, glow: 0.3 },
}

function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.1)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

interface Fire { p: THREE.Vector3; size: number; top: number; phase: number }
interface Puff { fire: number; t: number; life: number; x: number; z: number; spin: number; kind: 0 | 1 | 2 }

export class TownFires {
  private fires: Fire[] = []
  private puffs: Puff[] = []
  private flames: Quads
  private smoke: Quads
  private sparks: Quads
  private haze: Quads // B3: the air round a fire glows
  private lights: THREE.PointLight[] = []
  private time = 0
  /** Daylight share (0 night .. 1 day): the haze glow only shows in the dark. */
  dayK = 0
  private m4 = new THREE.Matrix4()
  private v = new THREE.Vector3()
  private s = new THREE.Vector3()
  private q = new THREE.Quaternion()

  constructor(t: Tracker, root: THREE.Object3D, tier: 'low' | 'medium' | 'high') {
    const T = TOWN_FIRES
    const steel = t.track(new THREE.MeshStandardMaterial({ color: 0x5a3a26, roughness: 0.82, metalness: 0.3 }))
    const charred = t.track(new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.9, emissive: 0x5a1a06, emissiveIntensity: 0.8 }))
    const barrelGeo = t.track(new THREE.CylinderGeometry(T.barrel.r, T.barrel.r * 0.96, T.barrel.h, 14, 1, true))
    barrelGeo.translate(0, T.barrel.h / 2, 0)
    const rimGeo = t.track(new THREE.TorusGeometry(T.barrel.r, 0.018, 4, 16)); rimGeo.rotateX(Math.PI / 2)
    const logGeo = t.track(new THREE.CylinderGeometry(0.08, 0.11, 1.5, 6))
    T.spots.forEach(([x, z, size, barrel], i) => {
      const top = barrel ? T.barrel.h - 0.12 : 0.15
      this.fires.push({ p: new THREE.Vector3(x, 0, z), size, top, phase: i * 1.7 })
      if (barrel) {
        const b = new THREE.Mesh(barrelGeo, steel); b.position.set(x, 0, z); b.castShadow = true; b.name = 'fire-barrel'
        for (const y of [0.2, 0.62]) { const r = new THREE.Mesh(rimGeo, steel); r.position.y = y; b.add(r) }
        root.add(b)
      } else for (let k = 0; k < 5; k++) {
        const l = new THREE.Mesh(logGeo, charred)
        l.position.set(x, 0.2, z); l.rotation.set(0, k * 1.26 + i, Math.PI / 2 - 0.5); l.scale.setScalar(size)
        l.name = 'fire-logs'
        root.add(l)
      }
    })
    const n = this.fires.length
    this.flames = new Quads(n * T.flames, t.track(flameTexture()), true)
    this.sparks = new Quads(n * T.embers, t.track(flameTexture()), true)
    this.smoke = new Quads(n * T.smoke, t.track(smokeTexture()), false)
    this.haze = new Quads(n, t.track(glowTexture()), false)
    this.haze.mat.blending = THREE.AdditiveBlending
    this.haze.mesh.renderOrder = 1
    for (const q of [this.flames, this.sparks, this.smoke, this.haze]) { t.track(q.mesh.geometry); t.track(q.mat); q.mesh.name = 'town-fire'; root.add(q.mesh) }
    let s = 23
    const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    this.fires.forEach((f, fi) => {
      const w = f.top > 0.5 ? 0.45 : 1.8 // a barrel's mouth is narrow
      for (let k = 0; k < T.flames; k++) this.puffs.push({ fire: fi, t: r(), life: 0.6 + r() * 0.5, x: (r() - 0.5) * w * f.size, z: (r() - 0.5) * w * f.size, spin: (r() - 0.5) * 0.5, kind: 0 })
      for (let k = 0; k < T.smoke; k++) this.puffs.push({ fire: fi, t: r(), life: 5 + r() * 3, x: (r() - 0.5) * f.size, z: (r() - 0.5) * f.size, spin: r() * 6, kind: 1 })
      for (let k = 0; k < T.embers; k++) this.puffs.push({ fire: fi, t: r(), life: 1.4 + r() * 1.4, x: (r() - 0.5) * w * f.size, z: (r() - 0.5) * w * f.size, spin: r() * 6.28, kind: 2 })
    })
    if (tier !== 'low') for (let i = 0; i < T.lights; i++) {
      const l = new THREE.PointLight(0xff8a3a, 0, T.range, 2)
      root.add(l)
      this.lights.push(l)
    }
  }

  update(dt: number, cam: THREE.Camera, fog: THREE.FogExp2 | null): void {
    const T = TOWN_FIRES
    this.time += dt
    FIRE_TIME.value = this.time
    for (const q of [this.flames, this.sparks, this.smoke, this.haze]) {
      if (fog) q.mat.uniforms.fogColor.value.copy(fog.color)
      q.mat.uniforms.fogDensity.value = fog ? fog.density * 0.7 : 0
    }
    let fi = 0, si = 0, ei = 0
    for (const p of this.puffs) {
      const f = this.fires[p.fire]
      p.t += dt / p.life
      if (p.t >= 1) p.t -= 1
      const t = p.t, base = f.p.y + f.top
      if (p.kind === 0) { // a flame tongue: rises, narrows, yellow to dark red
        const w = (1.2 - t * 0.75) * f.size, h = (1.6 + t * 0.6) * f.size
        this.v.set(f.p.x + p.x * (1 - t * 0.6) + Math.sin(this.time * 3 + p.spin * 9) * 0.08 * t, base + 0.3 * f.size + t * 2.4 * f.size, f.p.z + p.z * (1 - t * 0.6))
        this.m4.compose(this.v, this.q, this.s.set(w, h, 1))
        this.flames.mesh.setMatrixAt(fi, this.m4)
        this.flames.col.setXYZW(fi, 0.92, 0.5 - t * 0.32, 0.14 - t * 0.12, 0.9 * Math.sin(Math.PI * Math.min(1, t * 1.15))) // deep orange: bloom makes the core white
        this.flames.spin.setX(fi, p.spin * t)
        fi++
      } else if (p.kind === 1) { // smoke: rises and spreads, leaning downwind, lit from below near the flames
        const w = (1.0 + t * 4) * f.size
        this.v.set(f.p.x + p.x + t * t * 3, base + 1.3 * f.size + t * 8 * Math.sqrt(f.size), f.p.z + p.z + t * t * 1.2)
        this.m4.compose(this.v, this.q, this.s.set(w, w, 1))
        this.smoke.mesh.setMatrixAt(si, this.m4)
        const glow = Math.max(0, 1 - t * 3)
        this.smoke.col.setXYZW(si, 0.08 + glow * 0.4, 0.07 + glow * 0.16, 0.065 + glow * 0.03, Math.sin(Math.PI * t) * 0.45)
        this.smoke.spin.setX(si, p.spin + t * 0.6)
        si++
      } else { // an ember: a spark that rises, wanders and cools
        const k = 0.05 * Math.max(0.6, f.size) * (1 - t * 0.6)
        this.v.set(f.p.x + p.x + Math.sin(p.spin + t * 7) * 0.25 * t + t * t * 0.8, base + 0.4 * f.size + t * 3.2 * f.size + t * 1.2, f.p.z + p.z + Math.cos(p.spin * 1.3 + t * 5) * 0.25 * t)
        this.m4.compose(this.v, this.q, this.s.set(k, k * 1.6, 1))
        this.sparks.mesh.setMatrixAt(ei, this.m4)
        this.sparks.col.setXYZW(ei, 1.0, 0.75 - t * 0.5, 0.35 - t * 0.3, t < 0.85 ? 1 : (1 - t) / 0.15)
        this.sparks.spin.setX(ei, 0)
        ei++
      }
    }
    this.fires.forEach((f, i) => {
      const tt = this.time + f.phase, fl = 0.85 + Math.sin(tt * 9.1) * 0.08 + Math.sin(tt * 2.3) * 0.07
      const r = TOWN_FIRES.haze.size * Math.max(0.6, f.size)
      this.v.set(f.p.x, f.p.y + f.top + 0.7 * f.size, f.p.z)
      this.m4.compose(this.v, this.q, this.s.set(r, r, 1))
      this.haze.mesh.setMatrixAt(i, this.m4)
      this.haze.col.setXYZW(i, 1.0, 0.42, 0.14, TOWN_FIRES.haze.glow * fl * (1 - this.dayK))
      this.haze.spin.setX(i, 0)
    })
    for (const q of [this.flames, this.sparks, this.smoke, this.haze]) { q.mesh.instanceMatrix.needsUpdate = true; q.col.needsUpdate = true; q.spin.needsUpdate = true }
    // the real lights go to the fires nearest the camera, fading with distance so a hand-over does not pop
    if (!this.lights.length) return
    const cp = cam.position
    const order = this.fires.map((f, i) => ({ i, d: f.p.distanceTo(cp) })).sort((a, b) => a.d - b.d)
    this.lights.forEach((L, k) => {
      const o = order[k], f = this.fires[o.i], tt = this.time + f.phase
      const fl = 0.78 + Math.sin(tt * 11.3) * 0.08 + Math.sin(tt * 6.7) * 0.09 + Math.sin(tt * 1.9) * 0.08
      L.position.set(f.p.x + Math.sin(tt * 3.1) * 0.1, f.p.y + f.top + 0.9 * f.size + Math.sin(tt * 4.1) * 0.12, f.p.z)
      L.distance = T.range * Math.max(0.7, f.size)
      L.intensity = T.light * Math.max(0.35, f.size * f.size) * fl * (1 - THREE.MathUtils.smoothstep(o.d, 45, 70))
    })
  }
}
