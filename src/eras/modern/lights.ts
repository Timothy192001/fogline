// Genre C2.3: Ridgeway's light rig. The shared clock (src/genre/clock.ts) sets how bright it is: day is a cool
// overcast sun, night keeps Fogline's moonlit look (the stage's own 'fogline' sky, GRAPHICS_PLAN G1/G2). Street
// lights stand on the roads; they only glow (and the few real lights near the yard only shine) once Power is on.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Stage } from '../../engine/stage.ts'
import type { Tracker } from '../../genre/track.ts'
import { lightLevel } from '../../genre/clock.ts'

/** Tim: daylight. sun/hemi = intensity at full day (night keeps the stage's own); fog = day fog colour; lamp spacing (m). */
export const TOWN_LIGHT = { indoorHemi: 0.9, daySun: 2.4, dayHemi: 1.1, daySunColor: 0xfff2dc, dayFog: 0x9aa0a6, lampEvery: 20, lampH: 6, realLights: 4, realRange: 18,
  /** Realism stage 15 (B3): a dimmer, cooler moon and fill at night, so fires and lamps carry the scene. */
  nightSun: 0.6, nightHemi: 0.65, nightSunColor: 0xa9bfd8, nightFog: 0.22, /* night look: was 0.55; the far wood fades to near black */
  /** Night look: the sky and its moonlit clouds this much as bright at night (the canopy against a near-black sky). */
  nightSky: 0.38 }

export class TownLights {
  private readonly stage: Stage
  private readonly night: { sun: number; hemi: number; sunColor: THREE.Color; fog: THREE.Color | null }
  private readonly heads: THREE.MeshStandardMaterial
  private readonly real: THREE.PointLight[] = []
  power = false
  level = -1
  private indoor = false
  /** The sky dome's colours as the stage made them, and the ones that dim at night. */
  private readonly skyCols: { c: THREE.Color; orig: THREE.Color }[] = []

  constructor(stage: Stage, t: Tracker, root: THREE.Object3D, tier: 'low' | 'medium' | 'high') {
    this.stage = stage
    const fog = stage.scene.fog as THREE.Fog | THREE.FogExp2 | null
    this.night = { sun: stage.sun.intensity * TOWN_LIGHT.nightSun, hemi: stage.hemi.intensity * TOWN_LIGHT.nightHemi, sunColor: stage.sun.color.clone().lerp(new THREE.Color(TOWN_LIGHT.nightSunColor), 0.5), fog: fog ? fog.color.clone().multiplyScalar(TOWN_LIGHT.nightFog) : null }
    const su = (stage.sky.material as THREE.ShaderMaterial).uniforms ?? {}
    for (const k of ['uHorizon', 'uMid', 'uZenith', 'uGlow', 'uCloudLit', 'uCloudShade']) { const c = su[k]?.value as THREE.Color | undefined; if (c?.isColor) this.skyCols.push({ c, orig: c.clone() }) }
    const orig = { sun: stage.sun.intensity, hemi: stage.hemi.intensity, color: stage.sun.color.clone(), fog: fog?.color.clone() }
    t.later(() => { this.apply(0); stage.sun.intensity = orig.sun; stage.hemi.intensity = orig.hemi; stage.sun.color.copy(orig.color); if (fog && orig.fog) fog.color.copy(orig.fog); for (const s of this.skyCols) s.c.copy(s.orig) }) // leave the stage as it was (night)
    // street lamps along both sides of the inner roads: one merged mesh for the poles, one for the heads
    const poles: THREE.BufferGeometry[] = [], heads: THREE.BufferGeometry[] = []
    for (const road of [-25, 25]) for (let a = -70; a <= 70; a += TOWN_LIGHT.lampEvery) for (const [x, z] of [[road - 4.6, a], [a, road - 4.6]]) {
      const p = new THREE.CylinderGeometry(0.07, 0.09, TOWN_LIGHT.lampH, 6); p.translate(x, TOWN_LIGHT.lampH / 2, z); poles.push(p)
      const h = new THREE.BoxGeometry(0.5, 0.16, 0.3); h.translate(x + (z === a ? 0.3 : 0), TOWN_LIGHT.lampH, z + (z === a ? 0 : 0.3)); heads.push(h)
    }
    const pg = t.track(mergeGeometries(poles)!), hg = t.track(mergeGeometries(heads)!)
    for (const g of [...poles, ...heads]) g.dispose()
    const pm = new THREE.Mesh(pg, t.track(new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.7, metalness: 0.4 })))
    this.heads = t.track(new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffc070, emissiveIntensity: 0 }))
    const hm = new THREE.Mesh(hg, this.heads)
    pm.name = 'lamp-poles'; hm.name = 'lamp-heads'
    root.add(pm, hm)
    // a few real lights at the yard's corners (none on Low)
    if (tier !== 'low') for (let i = 0; i < TOWN_LIGHT.realLights; i++) {
      const l = new THREE.PointLight(0xffc070, 0, TOWN_LIGHT.realRange, 2)
      l.position.set(i % 2 ? 20.4 : -20.4, TOWN_LIGHT.lampH, i < 2 ? -20.4 : 20.4)
      root.add(l)
      this.real.push(l)
    }
  }

  /** Light for daylight share `k` (0 night .. 1 day). */
  apply(k: number): void {
    const s = this.stage
    s.sun.intensity = THREE.MathUtils.lerp(this.night.sun, TOWN_LIGHT.daySun, k)
    s.hemi.intensity = THREE.MathUtils.lerp(this.night.hemi, TOWN_LIGHT.dayHemi, k) + (this.indoor ? TOWN_LIGHT.indoorHemi : 0) // a room's fill: readable on a phone
    s.sun.color.copy(this.night.sunColor).lerp(new THREE.Color(TOWN_LIGHT.daySunColor), k)
    const fog = s.scene.fog as THREE.Fog | THREE.FogExp2 | null
    if (fog && this.night.fog) fog.color.copy(this.night.fog).lerp(new THREE.Color(TOWN_LIGHT.dayFog), k)
    const sk = THREE.MathUtils.lerp(TOWN_LIGHT.nightSky, 1, k)
    for (const c of this.skyCols) c.c.copy(c.orig).multiplyScalar(sk)
    const lamps = this.power ? 1 - k : 0
    this.heads.emissiveIntensity = lamps * 2.2
    for (const l of this.real) l.intensity = lamps * 30
  }

  /** Each frame: `t` = clock seconds (src/genre/clock.ts). */
  update(t: number, indoor = false): void {
    const k = lightLevel(t)
    if (Math.abs(k - this.level) < 0.004 && indoor === this.indoor) return
    this.level = k
    this.indoor = indoor
    this.apply(k)
  }
}
