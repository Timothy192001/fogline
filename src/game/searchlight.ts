// The lookout and its searchlight (plan Step 79; rules in rules/searchlight.ts). A timber lookout behind the fire
// trench (one merged vertex-coloured mesh), a lamp drum that turns, one SpotLight (no shadows), a soft additive cone
// for the beam (one draw call) and soft rings marking the zombies the beam has found (one Points draw, not fogged, so
// they show through the fog). The light is always in the scene (intensity 0 when off) so materials never recompile.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { SEARCHLIGHT, inBeam, sweepAt, dirTo } from './rules/searchlight.ts'
import { T, outsideHeight } from './map.ts'
import { FOGLIGHT, beamFade, beamGain } from './rules/foglight.ts' // Step 96: the beam through the fog
import type { Zombie } from './zombie.ts'

const MAX_MARKS = 24

const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, rx = 0, rz = 0): THREE.BufferGeometry => {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed()
  g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z)
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { const k = 0.85 + ((i * 7919) % 13) / 60; col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

/** A soft round glow for the lens (drawn once). */
function lensTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.15, 'rgba(255,255,255,0.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g; x.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

export class Searchlight {
  readonly group = new THREE.Group()
  /** The lamp (world), and the crank on the trench's back wall (world, trench floor). */
  readonly lamp: THREE.Vector3
  readonly crank: THREE.Vector3
  /** Where the beam points (world); set each frame. */
  readonly target = new THREE.Vector3()
  on = false
  private drum: THREE.Mesh
  private light: THREE.SpotLight
  private cone: THREE.Mesh
  private marks: THREE.Points
  private markT = new Map<Zombie, number>()
  private time = 0
  private dir = new THREE.Vector3(0, 0, -1)
  private scene: THREE.Scene
  /** Step 96: the lens's soft glow (seen from the field and the line), and the beam's level (fades, never flashes). */
  private lens: THREE.Sprite
  private level = 0

  constructor(scene: THREE.Scene) {
    this.scene = scene
    const S = SEARCHLIGHT
    const gz = T.back + S.behind, gy = outsideHeight(S.x, gz)
    this.lamp = new THREE.Vector3(S.x, gy + S.lampY, gz)
    this.crank = new THREE.Vector3(S.x, T.floor, T.back - 0.25)
    // the lookout: four legs, cross braces, a platform with a rail, a ladder; the crank and a cable down the wall
    const wood = 0x5e4a30, dark = 0x3f3221, iron = 0x3a3c3a
    const parts: THREE.BufferGeometry[] = []
    const h = S.lampY - 0.9
    for (const [dx, dz] of [[-0.8, -0.7], [0.8, -0.7], [-0.8, 0.7], [0.8, 0.7]]) parts.push(box(0.14, h, 0.14, dx, h / 2, dz, wood))
    for (const y of [1.2, 2.6]) { parts.push(box(1.7, 0.08, 0.08, 0, y, -0.7, dark, 0, 0.5), box(1.7, 0.08, 0.08, 0, y, 0.7, dark, 0, -0.5)) }
    parts.push(box(2.0, 0.1, 1.8, 0, h, 0, wood))
    for (const [x, z, w, d] of [[0, -0.88, 2.0, 0.06], [0, 0.88, 2.0, 0.06], [-0.98, 0, 0.06, 1.8], [0.98, 0, 0.06, 1.8]]) parts.push(box(w!, 0.07, d!, x!, h + 0.9, z!, dark))
    for (const [x, z] of [[-0.95, -0.85], [0.95, -0.85], [-0.95, 0.85], [0.95, 0.85]]) parts.push(box(0.06, 0.9, 0.06, x!, h + 0.45, z!, dark))
    for (let y = 0.3; y < h; y += 0.35) parts.push(box(0.5, 0.05, 0.05, 0, y, 0.95, dark))
    parts.push(box(0.05, h, 0.05, -0.25, h / 2, 0.95, dark), box(0.05, h, 0.05, 0.25, h / 2, 0.95, dark))
    parts.push(box(0.3, 0.5, 0.3, 0, h + 0.3, 0, iron)) // the lamp's pedestal
    const tower = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))
    tower.geometry.computeVertexNormals()
    tower.position.set(S.x, gy, gz)
    // the crank: a box on the trench's back wall with a handle, and the cable running up
    const cparts = [box(0.3, 0.35, 0.18, 0, 1.25, 0, iron), box(0.04, 0.04, 0.22, 0.12, 1.25, -0.18, iron), box(0.03, 0.03, 0.12, 0.12, 1.1, -0.28, 0x8a7a5a)]
    cparts.push(box(0.025, gy - T.floor + 0.6, 0.025, 0, (gy - T.floor) / 2 + 0.9, 0.08, 0x222222))
    const crank = new THREE.Mesh(mergeGeometries(cparts)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.3 }))
    crank.geometry.computeVertexNormals()
    crank.position.set(S.x, T.floor, T.back - 0.12)
    // the lamp drum (turns to the beam), its lens glows when on
    const dg = new THREE.CylinderGeometry(0.28, 0.32, 0.55, 14, 1, false).rotateX(Math.PI / 2)
    this.drum = new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ color: 0x2e302c, roughness: 0.5, metalness: 0.6, emissive: 0xfff2d0, emissiveIntensity: 0 }))
    this.drum.position.copy(this.lamp)
    // the light
    this.light = new THREE.SpotLight(0xfff1d6, 0, S.range, S.angle, 0.55, 1.2)
    this.light.castShadow = false
    this.light.position.copy(this.lamp)
    this.light.target.position.set(S.x, 0, -30)
    // the beam: an open cone, apex at the lamp, soft at the edges and fading along its length
    const len = S.range * 0.7, r = Math.tan(S.angle) * len
    const cg = new THREE.ConeGeometry(r, len, 28, 1, true).translate(0, -len / 2, 0).rotateX(-Math.PI / 2) // apex at 0, opening along +z (Step 96: it said -z, so the beam shone backwards)
    const cm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uOn: { value: 0 }, uLen: { value: len }, uTime: { value: 0 } },
      // Step 96: fog drifting through the beam (slow world-space ripples), brighter in thicker fog (uOn carries the gain)
      vertexShader: 'varying float vAlong; varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ vAlong = position.z; vW = (modelMatrix * vec4(position,1.0)).xyz; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uOn; uniform float uLen; uniform float uTime; varying float vAlong; varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.0); float fade = pow(1.0 - clamp(vAlong / uLen, 0.0, 1.0), 1.6); float drift = 0.75 + 0.25 * sin(vW.x * 0.21 + vW.z * 0.13 + uTime * 0.6) * sin(vW.y * 0.5 - vW.z * 0.07 + uTime * 0.37); float near = smoothstep(0.0, 3.0, vAlong); gl_FragColor = vec4(vec3(1.0, 0.95, 0.82) * edge * fade * drift * (0.35 + 0.65 * near) * uOn, 1.0); }',
    })
    this.cone = new THREE.Mesh(cg, cm)
    this.cone.position.copy(this.lamp)
    this.cone.frustumCulled = false
    // the marks: soft rings at the chest of zombies the beam has found
    const pg = new THREE.BufferGeometry()
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_MARKS * 3), 3))
    pg.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(MAX_MARKS), 1))
    pg.setDrawRange(0, 0)
    const pm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = clamp(900.0 / -mv.z, 6.0, 64.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float ring = smoothstep(0.55, 0.78, d) * (1.0 - smoothstep(0.82, 1.0, d)); gl_FragColor = vec4(vec3(1.0, 0.93, 0.75) * ring * vA, 1.0); }',
    })
    this.marks = new THREE.Points(pg, pm)
    this.marks.frustumCulled = false
    // Step 96: the lens's glow, a soft additive sprite (drawn over the fog so you can see where the light comes from)
    this.lens = new THREE.Sprite(new THREE.SpriteMaterial({ map: lensTexture(), color: 0xfff0d0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, opacity: 0 }))
    this.lens.scale.setScalar(FOGLIGHT.beams.lens.size)
    this.lens.position.copy(this.lamp)
    this.lens.visible = false
    this.group.add(tower, crank, this.drum, this.light, this.light.target, this.cone, this.marks, this.lens)
    scene.add(this.group)
  }

  /** Each frame. `aim`: a point to shine at (the crank's being worked), else it sweeps. Returns the zombies newly
   *  caught in the beam this frame. */
  update(dt: number, on: boolean, aim: THREE.Vector3 | null, zombies: Zombie[]): Zombie[] {
    this.time += dt
    this.on = on
    const caught: Zombie[] = []
    if (aim) this.target.lerp(aim, Math.min(1, dt * 8))
    else { const s = sweepAt(this.time); this.target.lerp(new THREE.Vector3(s.x, outsideHeight(s.x, s.z), s.z), Math.min(1, dt * 2)) }
    const d = dirTo(this.lamp, this.target)
    this.dir.set(d.x, d.y, d.z)
    this.light.target.position.copy(this.target)
    this.light.target.updateMatrixWorld()
    // Step 96: the beam fades up and down (no flash) and shows more in thick fog
    this.level = beamFade(this.level, on ? 1 : 0, dt)
    const B = FOGLIGHT.beams, gain = beamGain((this.scene.fog as THREE.FogExp2 | null)?.density ?? B.ref)
    this.light.intensity = SEARCHLIGHT.intensity * this.level
    this.cone.visible = this.level > 0
    const cu = (this.cone.material as THREE.ShaderMaterial).uniforms
    cu.uOn!.value = this.level * gain * B.search; cu.uTime!.value = this.time
    this.lens.visible = this.level > 0
    this.lens.position.copy(this.lamp).addScaledVector(this.dir, 0.35)
    ;(this.lens.material as THREE.SpriteMaterial).opacity = this.level * B.lens.glow * Math.min(1.2, gain)
    this.cone.lookAt(this.cone.position.clone().add(this.dir)) // the cone opens along its +z (Step 96 fix)
    this.drum.lookAt(this.drum.position.clone().sub(this.dir))
    ;(this.drum.material as THREE.MeshStandardMaterial).emissiveIntensity = 2 * this.level
    // the zombies it falls on
    const chest = new THREE.Vector3()
    for (const [z, t] of this.markT) { const n = t - dt; if (n <= 0 || !z.alive) this.markT.delete(z); else this.markT.set(z, n) }
    if (on) for (const z of zombies) {
      if (!z.alive || !z.c.root.visible) continue
      z.chest(chest)
      if (!inBeam(this.lamp, d, chest)) continue
      if (!this.markT.has(z)) caught.push(z)
      this.markT.set(z, SEARCHLIGHT.revealFor)
    }
    const pos = this.marks.geometry.getAttribute('position') as THREE.BufferAttribute
    const al = this.marks.geometry.getAttribute('alpha') as THREE.BufferAttribute
    let n = 0
    for (const [z, t] of this.markT) {
      if (n >= MAX_MARKS) break
      z.chest(chest); pos.setXYZ(n, chest.x, chest.y, chest.z); al.setX(n, Math.min(1, t / SEARCHLIGHT.revealFor * 1.5)); n++
    }
    pos.needsUpdate = true; al.needsUpdate = true
    this.marks.geometry.setDrawRange(0, n)
    return caught
  }

  /** How many zombies are marked now. */
  get marked(): number { return this.markT.size }
  reset(): void { this.markT.clear(); this.time = 0 }
}
