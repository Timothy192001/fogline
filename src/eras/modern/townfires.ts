// Realism stage 15 (B2): fires round Ridgeway at night. Burning barrels either side of the Holdfast gate, and
// bonfires out in the car park and on the playing field: turbulent flame cards (the WW1 game's fire shader), dark
// smoke lit orange from below, embers that rise and cool. Two real flickering lights go to the fires nearest the
// camera (a fixed count, so nothing recompiles as you walk); the rest only glow. Low quality: no lights.
import * as THREE from 'three'
import { Quads, flameTexture, smokeTexture, FIRE_TIME } from '../../game/fires.ts'

/** The flame flipbook (tools/forge/fire/flipbook.py). */
function flameBook(): THREE.Texture {
  const t = new THREE.TextureLoader().load('./eras/modern/fx/flame_book.png')
  t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter // no mip bleed between frames
  return t
}
import type { Tracker } from '../../genre/track.ts'
import { carGeometry, carMaterials } from './carwreck.ts'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

/** Tim: where the fires are (x, z, size, barrel?) and how they look. */
export const TOWN_FIRES = {
  spots: [
    [-5.2, 17.6, 0.42, true], [5.2, 17.6, 0.42, true], // the gate
    [-44, -41, 1.5, false, 12, 0.35], // a burning car in the car park, its spilt fuel a wall of fire (night look)
    [43, 44, 1.8, false, 16, 1.2], // a burning car on the playing field, the same
    [-28.4, 7, 0.42, true], [28.4, -12, 0.42, true], // barrels on the cross roads
  ] as [number, number, number, boolean, number?, number?][],
  flames: 12, smoke: 6, embers: 10,
  /** Light: intensity per size², range per size (m), how many real lights. */
  light: 55, range: 16, lights: 2,
  barrel: { r: 0.29, h: 0.86 },
  /** C4: a big fire gets more flames, smoke and sparks (per size above 1). */
  bigMore: 1.6,
  /** B3: the glow in the air round each fire (size m per fire size, strength at night). */
  haze: { size: 5.5, glow: 0.3 },
  /** Night look: a wall of fire (spilt fuel burning along a line): tongues per metre of it, how bright each is,
   *  and the dark soot that breaks it up (wisps per metre, how dark). */
  wall: { tongues: 5.5, alpha: 0.5, soot: 2.2, sootAlpha: 0.78, embers: 3, depth: 2.6 },
  /** Step 2: flames are cards playing a simulated-flame flipbook. Per fire (×more for big ones) / per metre of a
   *  wall; the card's width per fire size (its height is twice that); how long each card burns before it is
   *  re-placed (s); its brightness. */
  book: { flames: 5, wallPer: 1.1, w: 1.5, wallW: 1.9, life: [1.8, 1.4] as [number, number], hot: 1.0, alpha: 0.75 },
}

function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.1)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

interface Fire { p: THREE.Vector3; size: number; top: number; phase: number; len: number; dir: THREE.Vector3 }
interface Puff { fire: number; t: number; life: number; x: number; z: number; spin: number; kind: 0 | 1 | 2 | 3 }

export class TownFires {
  private fires: Fire[] = []
  private puffs: Puff[] = []
  private flames: Quads
  private smoke: Quads
  private sparks: Quads
  private haze: Quads // B3: the air round a fire glows
  private soot: Quads // night look: dark smoke torn through a wall of fire
  private lights: THREE.PointLight[] = []
  private time = 0
  /** Daylight share (0 night .. 1 day): the haze glow only shows in the dark. */
  dayK = 0
  private m4 = new THREE.Matrix4()
  private v = new THREE.Vector3()
  private s = new THREE.Vector3()
  private q = new THREE.Quaternion()
  /** where old tyres lie by the wrecks (x, z, seed) */
  private readonly tyreSpots: [number, number, number][] = []

  constructor(t: Tracker, root: THREE.Object3D, tier: 'low' | 'medium' | 'high') {
    const T = TOWN_FIRES
    const steel = t.track(new THREE.MeshStandardMaterial({ color: 0x5a3a26, roughness: 0.82, metalness: 0.3 }))
    const barrelGeo = t.track(new THREE.CylinderGeometry(T.barrel.r, T.barrel.r * 0.96, T.barrel.h, 14, 1, true))
    barrelGeo.translate(0, T.barrel.h / 2, 0)
    const rimGeo = t.track(new THREE.TorusGeometry(T.barrel.r, 0.018, 4, 16)); rimGeo.rotateX(Math.PI / 2)
    const carGeo = carGeometry(); t.track(carGeo.shell); t.track(carGeo.rims)
    const carMat = carMaterials(t)
    const barrels: THREE.Mesh[] = []
    T.spots.forEach(([x, z, size, barrel, len = 0, yaw = 0], i) => {
      const top = barrel ? T.barrel.h - 0.12 : 0.85
      this.fires.push({ p: new THREE.Vector3(x, 0, z), size, top: len ? 0.1 : top, phase: i * 1.7, len, dir: new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)) })
      if (barrel) {
        const b = new THREE.Mesh(barrelGeo, steel); b.position.set(x, 0, z); b.castShadow = true; b.name = 'fire-barrel'
        for (const y of [0.2, 0.62]) { const r = new THREE.Mesh(rimGeo, steel); r.position.y = y; b.add(r) }
        root.add(b); barrels.push(b)
      } else { // a burnt-out car (carwreck.ts), the fire inside it and spilt fuel burning round it; old tyres by it
        const car = new THREE.Group(); car.position.set(x, 0, z); car.rotation.y = i * 1.9; car.name = 'fire-car'
        const shell = new THREE.Mesh(carGeo.shell, carMat.shell), rims = new THREE.Mesh(carGeo.rims, carMat.rims)
        shell.castShadow = rims.castShadow = true; shell.receiveShadow = true
        car.add(shell, rims)
        root.add(car)
        this.tyreSpots.push([x + Math.cos(i * 1.9 + 0.8) * 3.2, z - Math.sin(i * 1.9 + 0.8) * 3.2, i], [x + Math.cos(i * 1.9 + 2.9) * 3.6, z - Math.sin(i * 1.9 + 2.9) * 3.6, i + 1])
      }
    })
    this.loadProps(t, root, barrels)
    const n = this.fires.length
    const more = (f: Fire): number => f.size > 1 ? Math.round(f.size * T.bigMore) : 1
    const sum = (k: number): number => this.fires.reduce((a, f) => a + k * more(f), 0)
    const wallN = (per: number): number => this.fires.reduce((a, f) => a + Math.round(f.len * per), 0)
    this.flames = new Quads(sum(T.book.flames) + wallN(T.book.wallPer), t.track(flameBook()), true, 'book')
    this.sparks = new Quads(sum(T.embers) + wallN(T.wall.embers), t.track(flameTexture()), true)
    this.smoke = new Quads(sum(T.smoke) + wallN(0.4), t.track(smokeTexture()), false)
    this.soot = new Quads(Math.max(1, wallN(T.wall.soot)), t.track(smokeTexture()), false)
    this.soot.mesh.renderOrder = 4 // over the flames: the fire shows through the gaps
    this.haze = new Quads(n, t.track(glowTexture()), false)
    this.haze.mat.blending = THREE.AdditiveBlending
    this.haze.mesh.renderOrder = 1
    for (const q of [this.flames, this.sparks, this.smoke, this.haze, this.soot]) { t.track(q.mesh.geometry); t.track(q.mat); q.mesh.name = 'town-fire'; root.add(q.mesh) }
    let s = 23
    const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    this.fires.forEach((f, fi) => {
      const w = f.top > 0.5 ? 0.45 : 1.8 // a barrel's mouth is narrow
      const mm = more(f)
      for (let k = 0; k < T.book.flames * mm; k++) this.puffs.push({ fire: fi, t: r(), life: T.book.life[0] + r() * T.book.life[1], x: (r() - 0.5) * w * f.size, z: (r() - 0.5) * w * f.size, spin: (r() - 0.5) * 0.5, kind: 0 })
      for (let k = 0; k < T.smoke * mm; k++) this.puffs.push({ fire: fi, t: r(), life: 5 + r() * 3, x: (r() - 0.5) * f.size, z: (r() - 0.5) * f.size, spin: r() * 6, kind: 1 })
      for (let k = 0; k < T.embers * mm; k++) this.puffs.push({ fire: fi, t: r(), life: 1.4 + r() * 1.4, x: (r() - 0.5) * w * f.size, z: (r() - 0.5) * w * f.size, spin: r() * 6.28, kind: 2 })
      if (!f.len) return
      // a wall: tongues all along the line (x = along it, z = across), soot through it, sparks over it, smoke above
      const along = (): number => (r() - 0.5) * f.len, across = (): number => (r() - 0.5) * T.wall.depth
      for (let k = 0; k < Math.round(f.len * T.book.wallPer); k++) this.puffs.push({ fire: fi, t: r(), life: T.book.life[0] + r() * T.book.life[1], x: along(), z: across(), spin: (r() - 0.5) * 0.6, kind: 0 })
      for (let k = 0; k < Math.round(f.len * T.wall.soot); k++) this.puffs.push({ fire: fi, t: r(), life: 1.1 + r() * 0.9, x: along(), z: across(), spin: r() * 6.28, kind: 3 })
      for (let k = 0; k < Math.round(f.len * T.wall.embers); k++) this.puffs.push({ fire: fi, t: r(), life: 1.2 + r() * 1.6, x: along(), z: across(), spin: r() * 6.28, kind: 2 })
      for (let k = 0; k < Math.round(f.len * 0.4); k++) this.puffs.push({ fire: fi, t: r(), life: 5 + r() * 3, x: along(), z: across(), spin: r() * 6, kind: 1 })
    })
    if (tier !== 'low') for (let i = 0; i < T.lights; i++) {
      const l = new THREE.PointLight(0xff8a3a, 0, T.range, 2)
      root.add(l)
      this.lights.push(l)
    }
  }

  /** The scanned oil drum (Poly Haven Barrel_01, CC0) in place of the plain cylinder once it has loaded, scorched;
   *  old tyres (old_tyre) lying by the wrecks. */
  private loadProps(t: Tracker, root: THREE.Object3D, barrels: THREE.Mesh[]): void {
    const L = new GLTFLoader(), T = TOWN_FIRES
    const piece = (id: string, then: (geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial) => void): void => {
      L.loadAsync(`./eras/modern/scans/${id}.glb`).then((g) => {
        let mesh: THREE.Mesh | null = null
        g.scene.updateMatrixWorld(true)
        g.scene.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh })
        const m = mesh as THREE.Mesh | null
        if (!m || t.disposed) { g.scene.traverse((o) => { const q = o as THREE.Mesh; if (q.isMesh) { q.geometry.dispose(); (q.material as THREE.Material).dispose() } }); return }
        const geo = t.track(m.geometry.clone().applyMatrix4(m.matrixWorld)); geo.computeBoundingBox()
        const bb = geo.boundingBox!, c = bb.getCenter(new THREE.Vector3()); geo.translate(-c.x, -bb.min.y, -c.z)
        const mat = t.track((m.material as THREE.MeshStandardMaterial).clone())
        g.scene.traverse((o) => { const q = o as THREE.Mesh; if (q.isMesh) { q.geometry.dispose(); (q.material as THREE.Material).dispose() } })
        then(geo, mat)
      }).catch((e) => console.warn('fire prop', id, e))
    }
    piece('Barrel_01', (geo, mat) => {
      const h = geo.boundingBox!.max.y - geo.boundingBox!.min.y, k = T.barrel.h / h
      mat.color.multiplyScalar(0.55) // scorched
      for (const b of barrels) {
        const m = new THREE.Mesh(geo, mat); m.scale.setScalar(k); m.position.copy(b.position); m.rotation.y = b.position.x * 3.1
        m.castShadow = true; m.name = 'fire-barrel'
        root.add(m); b.visible = false
      }
    })
    piece('old_tyre', (geo, mat) => {
      mat.color.multiplyScalar(0.7)
      for (const [x, z, sd] of this.tyreSpots) {
        const m = new THREE.Mesh(geo, mat); m.position.set(x, 0, z); m.rotation.set(0, sd * 2.3, sd % 2 ? 0 : 0.12)
        m.castShadow = m.receiveShadow = true; m.name = 'fire-tyre'
        root.add(m)
      }
    })
  }

  update(dt: number, cam: THREE.Camera, fog: THREE.FogExp2 | null): void {
    const T = TOWN_FIRES
    this.time += dt
    FIRE_TIME.value = this.time
    for (const q of [this.flames, this.sparks, this.smoke, this.haze, this.soot]) {
      if (fog) q.mat.uniforms.fogColor.value.copy(fog.color)
      q.mat.uniforms.fogDensity.value = fog ? fog.density * 0.7 : 0
    }
    let fi = 0, si = 0, ei = 0, oi = 0
    for (const p of this.puffs) {
      const f = this.fires[p.fire]
      p.t += dt / p.life
      if (p.t >= 1) p.t -= 1
      const t = p.t, base = f.p.y + f.top
      // a wall's puffs sit along its line (x along, z across); a round fire's round its middle
      const ox = f.len ? f.dir.x * p.x - f.dir.z * p.z : p.x, oz = f.len ? f.dir.z * p.x + f.dir.x * p.z : p.z
      if (p.kind === 0) { // a flame card: stands on the fire's bed, the flipbook moves inside it; fades in and out
        // as it is re-placed. A barrel's flames are narrow (its mouth); a wall's wider and lower, overlapping
        const B = T.book, barrel = f.top > 0.5
        const w = (f.len ? B.wallW : barrel ? B.w * 0.95 : B.w) * f.size * (0.8 + 0.4 * Math.abs(Math.sin(p.spin * 17))), h = w * 2
        this.v.set(f.p.x + ox, base + h * 0.44, f.p.z + oz) // the bed's bottom row just under the ground
        this.m4.compose(this.v, this.q, this.s.set(w, h, 1))
        this.flames.mesh.setMatrixAt(fi, this.m4)
        const life = Math.sin(Math.PI * t)
        this.flames.col.setXYZW(fi, B.hot * (0.55 + 0.45 * life), 0, 0, B.alpha * Math.min(1, life * 2.2))
        this.flames.spin.setX(fi, p.spin * 0.25)
        fi++
        continue
      }
      if (p.kind === 3) { // soot: dark wisps rising through the flames, breaking the wall into tongues
        const w = (1.0 + t * 2.0) * f.size
        this.v.set(f.p.x + ox + t * 0.4, base + 0.6 * f.size + t * 3.6 * f.size, f.p.z + oz)
        this.m4.compose(this.v, this.q, this.s.set(w, w * 1.3, 1))
        this.soot.mesh.setMatrixAt(oi, this.m4)
        this.soot.col.setXYZW(oi, 0.03 + (1 - t) * 0.05, 0.02 + (1 - t) * 0.02, 0.015, T.wall.sootAlpha * Math.sin(Math.PI * t))
        this.soot.spin.setX(oi, p.spin + t)
        oi++
        continue
      }
      if (p.kind === 1) { // smoke: rises and spreads, leaning downwind, lit from below near the flames
        const w = (1.0 + t * 4) * f.size
        this.v.set(f.p.x + ox + t * t * 3, base + 1.3 * f.size + t * 8 * Math.sqrt(f.size), f.p.z + oz + t * t * 1.2)
        this.m4.compose(this.v, this.q, this.s.set(w, w, 1))
        this.smoke.mesh.setMatrixAt(si, this.m4)
        const glow = Math.max(0, 1 - t * 3)
        this.smoke.col.setXYZW(si, 0.08 + glow * 0.4, 0.07 + glow * 0.16, 0.065 + glow * 0.03, Math.sin(Math.PI * t) * 0.45)
        this.smoke.spin.setX(si, p.spin + t * 0.6)
        si++
      } else { // an ember: a spark that rises, wanders and cools
        const k = 0.05 * Math.max(0.6, f.size) * (1 - t * 0.6)
        this.v.set(f.p.x + ox + Math.sin(p.spin + t * 7) * 0.25 * t + t * t * 0.8, base + 0.4 * f.size + t * 3.2 * f.size + t * 1.2, f.p.z + oz + Math.cos(p.spin * 1.3 + t * 5) * 0.25 * t)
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
      this.m4.compose(this.v, this.q, this.s.set(r + f.len * 0.8, r * (f.len ? 1.3 : 1), 1))
      this.haze.mesh.setMatrixAt(i, this.m4)
      this.haze.col.setXYZW(i, 1.0, 0.42, 0.14, TOWN_FIRES.haze.glow * fl * (1 - this.dayK))
      this.haze.spin.setX(i, 0)
    })
    for (const q of [this.flames, this.sparks, this.smoke, this.haze, this.soot]) { q.mesh.instanceMatrix.needsUpdate = true; q.col.needsUpdate = true; q.spin.needsUpdate = true }
    // the real lights go to the fires nearest the camera, fading with distance so a hand-over does not pop
    if (!this.lights.length) return
    const cp = cam.position
    const order = this.fires.map((f, i) => ({ i, d: f.p.distanceTo(cp) })).sort((a, b) => a.d - b.d)
    this.lights.forEach((L, k) => {
      const o = order[k], f = this.fires[o.i], tt = this.time + f.phase
      const fl = 0.78 + Math.sin(tt * 11.3) * 0.08 + Math.sin(tt * 6.7) * 0.09 + Math.sin(tt * 1.9) * 0.08
      L.position.set(f.p.x + Math.sin(tt * 3.1) * 0.1, f.p.y + f.top + 0.9 * f.size + Math.sin(tt * 4.1) * 0.12, f.p.z)
      L.distance = T.range * Math.max(0.7, f.size) + f.len * 0.8
      L.intensity = T.light * Math.max(0.35, f.size * f.size) * (1 + f.len * 0.06) * fl * (1 - THREE.MathUtils.smoothstep(o.d, 45, 70))
    })
  }
}
