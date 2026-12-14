// Genre C2.3: Ridgeway's light rig. The shared clock (src/genre/clock.ts) sets the time; daysky.ts says how the sky
// and light look at that hour (a blue day, golden hour, sunset, the dark night, dawn) and where the sun is; the night
// keeps Fogline's moonlit look (the stage's own 'fogline' sky, dimmed: the night look). Street
// lights stand on the roads; they only glow (and the few real lights near the yard only shine) once Power is on.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Stage } from '../../engine/stage.ts'
import type { Tracker } from '../../genre/track.ts'
import { hourOf } from '../../genre/clock.ts'
import { skyAt, sunAt, dayLookHour, type SkyKey, type Rgb } from './daysky.ts'
import { settings } from '../../engine/settings.ts'

/** Tim: lights. The day's look is in daysky.ts; night keeps the stage's own (dimmed below); lamp spacing (m). */
export const TOWN_LIGHT = { indoorHemi: 0.9, lampEvery: 20, lampH: 6, realLights: 4, realRange: 18,
  /** Realism stage 15 (B3): a dimmer, cooler moon and fill at night, so fires and lamps carry the scene. */
  nightSun: 0.6, nightHemi: 0.65, nightSunColor: 0xa9bfd8, nightFog: 0.22, /* night look: was 0.55; the far wood fades to near black */
  /** Night look: the sky and its moonlit clouds this much as bright at night (the canopy against a near-black sky). */
  nightSky: 0.38 }

export class TownLights {
  private readonly stage: Stage
  /** The tuned night look (the stage's own sky and lights, dimmed), the key the day blends into. */
  private readonly night: SkyKey
  private readonly heads: THREE.MeshStandardMaterial
  private readonly real: THREE.PointLight[] = []
  power = false
  /** 0 night .. 1 full day (the look's, not the rules'): the night light round you, rim light and fire haze follow it. */
  level = -1
  private hour = -1
  private indoor = false
  private readonly u: Record<string, THREE.IUniform>
  /** Where the sun (by day) or the moon (by night) is: the light's direction and the sky's disc. */
  readonly sunDir = new THREE.Vector3(0, 1, 0)
  private readonly moonDir: THREE.Vector3

  constructor(stage: Stage, t: Tracker, root: THREE.Object3D, tier: 'low' | 'medium' | 'high') {
    this.stage = stage
    const fog = stage.scene.fog as THREE.Fog | THREE.FogExp2 | null
    this.u = (stage.sky.material as THREE.ShaderMaterial).uniforms ?? {}
    const u = this.u
    const rgb = (c: THREE.Color | undefined, k = 1): Rgb => { if (!c) return [0, 0, 0]; const o = { r: 0, g: 0, b: 0 }; c.getRGB(o, THREE.SRGBColorSpace); return [o.r * k, o.g * k, o.b * k] }
    const col = (k: string): THREE.Color | undefined => (u[k]?.value as THREE.Color | undefined)
    const L = TOWN_LIGHT
    this.night = {
      horizon: rgb(col('uHorizon'), L.nightSky), mid: rgb(col('uMid'), L.nightSky), zenith: rgb(col('uZenith'), L.nightSky),
      glow: rgb(col('uGlow'), L.nightSky), cloudLit: rgb(col('uCloudLit'), L.nightSky), cloudShade: rgb(col('uCloudShade'), L.nightSky),
      cover: (u.uCover?.value as number) ?? 0.8, haze: (u.uHaze?.value as number) ?? 1, stars: 1,
      sunColor: rgb(stage.sun.color.clone().lerp(new THREE.Color(L.nightSunColor), 0.5)), sun: stage.sun.intensity * L.nightSun,
      hemiSky: rgb(stage.hemi.color), hemiGround: rgb(stage.hemi.groundColor), hemi: stage.hemi.intensity * L.nightHemi,
      fog: rgb(fog?.color, L.nightFog), day: 0,
    }
    this.moonDir = ((u.uSun?.value as THREE.Vector3 | undefined) ?? new THREE.Vector3(0, 1, 0)).clone()
    // leave the stage as it was (the WW1 game's night) when Holdfast closes
    const keep = { sun: stage.sun.intensity, hemi: stage.hemi.intensity, sunC: stage.sun.color.clone(), hemiC: stage.hemi.color.clone(), hemiG: stage.hemi.groundColor.clone(), fog: fog?.color.clone(), bg: (stage.scene.background as THREE.Color | null)?.clone?.() }
    const keepU: [string, unknown][] = Object.entries(u).map(([k, v]) => [k, (v.value as { clone?: () => unknown })?.clone ? (v.value as { clone: () => unknown }).clone() : v.value])
    t.later(() => {
      stage.sun.intensity = keep.sun; stage.hemi.intensity = keep.hemi; stage.sun.color.copy(keep.sunC); stage.hemi.color.copy(keep.hemiC); stage.hemi.groundColor.copy(keep.hemiG)
      if (fog && keep.fog) fog.color.copy(keep.fog)
      if (keep.bg && (stage.scene.background as THREE.Color | null)?.isColor) (stage.scene.background as THREE.Color).copy(keep.bg)
      for (const [k, v] of keepU) { const cur = u[k].value as { copy?: (x: unknown) => void }; if (cur?.copy) cur.copy(v); else u[k].value = v }
    })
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

  /** The look at game hour `h`. */
  apply(h: number): void {
    const s = this.stage, k = skyAt(h, this.night), u = this.u
    const set = (name: string, v: Rgb): void => { (u[name]?.value as THREE.Color | undefined)?.setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace) }
    set('uHorizon', k.horizon); set('uMid', k.mid); set('uZenith', k.zenith); set('uGlow', k.glow); set('uCloudLit', k.cloudLit); set('uCloudShade', k.cloudShade)
    if (u.uCover) u.uCover.value = k.cover
    if (u.uHaze) u.uHaze.value = k.haze
    if (u.uStars) u.uStars.value = k.stars
    set('uFog', k.fog)
    s.sun.color.setRGB(k.sunColor[0], k.sunColor[1], k.sunColor[2], THREE.SRGBColorSpace)
    s.sun.intensity = k.sun
    s.hemi.color.setRGB(k.hemiSky[0], k.hemiSky[1], k.hemiSky[2], THREE.SRGBColorSpace)
    s.hemi.groundColor.setRGB(k.hemiGround[0], k.hemiGround[1], k.hemiGround[2], THREE.SRGBColorSpace)
    s.hemi.intensity = k.hemi + (this.indoor ? TOWN_LIGHT.indoorHemi : 0) // a room's fill: readable on a phone
    const fog = s.scene.fog as THREE.Fog | THREE.FogExp2 | null
    if (fog) fog.color.setRGB(k.fog[0], k.fog[1], k.fog[2], THREE.SRGBColorSpace)
    if ((s.scene.background as THREE.Color | null)?.isColor) (s.scene.background as THREE.Color).setRGB(k.fog[0], k.fog[1], k.fog[2], THREE.SRGBColorSpace)
    // the sun's place by day, the moon's by night, swapping while the sun is just under the horizon
    const sa = sunAt(h), e = THREE.MathUtils.degToRad(sa.elevation), a = THREE.MathUtils.degToRad(sa.azimuth)
    const sun = new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a))
    const w = THREE.MathUtils.smoothstep(sa.elevation, -6, 2)
    this.sunDir.copy(this.moonDir).lerp(sun, w).normalize()
    ;(u.uSun?.value as THREE.Vector3 | undefined)?.copy(this.sunDir)
    this.level = k.day
    const lamps = this.power ? 1 - k.day : 0
    this.heads.emissiveIntensity = lamps * 2.2
    for (const l of this.real) l.intensity = lamps * 30
  }

  /** Each frame: `t` = clock seconds (src/genre/clock.ts). */
  update(t: number, indoor = false): void {
    const h = settings.daylight ? dayLookHour(hourOf(t)) : hourOf(t) // Settings > Daylight: the sky never leaves the day
    if (Math.abs(h - this.hour) < 0.004 && indoor === this.indoor && this.level >= 0) return
    this.hour = h
    this.indoor = indoor
    this.apply(h)
  }

  /** After the stage has placed the sun over the player: put it where the clock says (shadows follow the sun). */
  placeSun(): void {
    const d = this.sunDir, s = this.stage.sun
    const y = Math.max(0.22, d.y), k = Math.hypot(d.x, d.z) || 1, f = Math.sqrt(1 - y * y) / k
    s.position.set(s.target.position.x + d.x * f * 80, y * 80, s.target.position.z + d.z * f * 80)
  }
}
