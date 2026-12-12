// The Storm Coil's arcs (plan Step 43). Rules: rules/coil.ts. Each shot draws jagged bolts from the gun to the
// first body and on down the chain, as one set of line segments (the bright core) plus one set of soft additive
// points along them (the glow), flickering for a moment. The light is the flamethrower's one fire light, borrowed
// and turned blue-white while the arcs show: no new light, so no shader changes and no extra cost per pixel.
import * as THREE from 'three'
import { flashK } from '../engine/accessui.ts'
import { COIL, bolt } from './rules/coil.ts'

const MAX_LINKS = 10
const PTS = 12 // points per bolt
const FIRE = new THREE.Color(0xff8a3a)
const ARC = new THREE.Color(0xa8d8ff)

function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16)
  r.addColorStop(0, 'rgba(255,255,255,1)')
  r.addColorStop(0.35, 'rgba(160,210,255,0.55)')
  r.addColorStop(1, 'rgba(80,140,255,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 32, 32)
  return new THREE.CanvasTexture(c)
}

export class CoilScene {
  private lines: THREE.LineSegments
  private glow: THREE.Points
  private linePos: Float32Array
  private glowPos: Float32Array
  /** The links of the last shot, kept to re-jag them as they flicker. */
  private links: [THREE.Vector3, THREE.Vector3][] = []
  private t = 1
  private borrowed = false
  private jitter = 0

  constructor(scene: THREE.Scene, private light: THREE.PointLight) {
    this.linePos = new Float32Array(MAX_LINKS * (PTS - 1) * 2 * 3)
    const lg = new THREE.BufferGeometry()
    lg.setAttribute('position', new THREE.BufferAttribute(this.linePos, 3))
    this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xe8f4ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
    this.glowPos = new Float32Array(MAX_LINKS * PTS * 3)
    const gg = new THREE.BufferGeometry()
    gg.setAttribute('position', new THREE.BufferAttribute(this.glowPos, 3))
    this.glow = new THREE.Points(gg, new THREE.PointsMaterial({ map: glowTexture(), color: 0x9fcfff, size: 0.55, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
    for (const o of [this.lines, this.glow]) { o.frustumCulled = false; o.visible = false; o.renderOrder = 5; scene.add(o) }
  }

  /** A shot: bolts from `from` through each of `to` in turn. */
  fire(from: THREE.Vector3, to: THREE.Vector3[]): void {
    this.links.length = 0
    let a = from
    for (const b of to.slice(0, MAX_LINKS)) { this.links.push([a.clone(), b.clone()]); a = b }
    if (!to.length) {
      // nothing in reach: a short crackle off the fork into the air
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(1.6)
      this.links.push([from.clone(), from.clone().add(d)])
    }
    this.t = 0
    this.jitter = 0
    this.build()
  }

  private build(): void {
    let li = 0, gi = 0
    for (let n = 0; n < this.links.length; n++) {
      const [a, b] = this.links[n]
      const p = bolt(a.x, a.y, a.z, b.x, b.y, b.z, PTS, 0.15, Math.random)
      for (let i = 0; i < PTS - 1; i++) {
        for (let k = 0; k < 3; k++) { this.linePos[li++] = p[i * 3 + k]; }
        for (let k = 0; k < 3; k++) { this.linePos[li++] = p[(i + 1) * 3 + k] }
      }
      // no glow on the first points out of the gun: right by the camera a soft point fills the screen
      for (let i = n === 0 ? 3 * 3 : 0; i < PTS * 3; i++) this.glowPos[gi++] = p[i]
    }
    this.lines.geometry.setDrawRange(0, li / 3)
    this.glow.geometry.setDrawRange(0, gi / 3)
    this.lines.geometry.attributes.position.needsUpdate = true
    this.glow.geometry.attributes.position.needsUpdate = true
  }

  /** Each frame, after the fire effects (it overrides their light while the arcs show). */
  update(dt: number): void {
    this.t += dt
    const on = this.t < COIL.show
    this.lines.visible = this.glow.visible = on
    if (on) {
      // re-jag a few times while showing, and flicker
      if ((this.jitter -= dt) <= 0) { this.jitter = 0.04; this.build() }
      const calm = flashK('coil') // Step 92: Reduce flashing: dimmer, no flicker
      const f = (1 - this.t / COIL.show) * (calm < 1 ? 0.8 * calm : 0.6 + Math.random() * 0.4)
      ;(this.lines.material as THREE.LineBasicMaterial).opacity = f
      ;(this.glow.material as THREE.PointsMaterial).opacity = f
      const [a, b] = this.links[0]
      this.light.position.copy(a).lerp(b, 0.5)
      this.light.color.copy(ARC)
      this.light.intensity = COIL.light * f * 2.4
      this.light.distance = COIL.lightRange
      this.borrowed = true
    } else if (this.borrowed) {
      this.borrowed = false
      this.light.color.copy(FIRE)
      this.light.distance = 14
      this.light.intensity = 0
    }
  }

  clear(): void { this.t = 1; this.update(0) }
}
