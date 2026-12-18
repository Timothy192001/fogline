// Genre plan Step A5: the far crowd for genre modes (the idea of src/blight/impostor.ts, copied, not imported).
// Each body variant is baked once at load from 8 angles x 4 walk phases into one atlas; every far member is one
// camera-facing card in a single instanced draw, picking the view by the angle it is seen from, its variant's row
// and its walk phase. Per member: variant (8), scale 0.9-1.1, phase offset (the Days Gone trick: never cloned).
// Cards fade out with a 0.25 s dither as the member becomes a full zombie (crowdrules.ts decides who).
import * as THREE from 'three'
import type { Character } from '../engine/character.ts'
import { setDetail } from '../engine/character.ts'
import { Body } from '../engine/body.ts'
import { shamble } from '../game/poses.ts'
import { CROWD, type Member } from './crowdrules.ts'
import type { Tracker } from './track.ts'

/** Tim: the size of one baked view (px), the cards' colour multiplier, the walk bob and step rate, and the near
 *  zombies' detail distances by tier (full model inside [0], simpler model to [1], simplest beyond). */
export const CROWD_LOOK = { detail: { low: [3, 9], medium: [4, 10], high: [7, 24] } as Record<'low' | 'medium' | 'high', [number, number]>, cell: [64, 128] as [number, number], tint: 0x8a8c94, bob: 0.03, stepRate: 1.7 }

export interface CrowdAtlas { texture: THREE.Texture; size: THREE.Vector2; views: number; rows: number; phases: number; undead: boolean }

/** How a body is posed for its cards (default: the zombie walk). `pose` runs after the clip at each walk phase p
 *  (0..CROWD.phases-1) for variant vi; it may hang things (a rifle) on c.root, taken off after the bake. */
export interface BakeOpts { phases?: number; clip?: string; falling?: boolean; sprintVariant?: number; pose?: (body: Body, p: number, vi: number, c: Character) => void; light?: number }

/** Bake every variant (posed in its walk at CROWD.phases points) from `views` angles into one atlas. */
export function bakeCrowd(t: Tracker, r: THREE.WebGLRenderer, bodies: Character[], views = 8, o: BakeOpts = {}): CrowdAtlas {
  const [cw, ch] = o.falling ? [192, 96] : CROWD_LOOK.cell
  const phases = o.phases ?? CROWD.phases, rows = bodies.length * phases
  const target = t.track(new THREE.WebGLRenderTarget(cw * views, ch * rows, { samples: o.falling ? 0 : 4 }))
  target.texture.colorSpace = THREE.SRGBColorSpace
  target.texture.generateMipmaps = false
  target.texture.minFilter = target.texture.magFilter = THREE.LinearFilter
  const h = 2.05, w = h * cw / ch
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h, 0, -10, 10)
  cam.position.set(0, 0, 5)
  // A slightly elevated view keeps a prone body readable behind the parapet.
  if (o.falling) { cam.position.y = .7; cam.lookAt(0, 0, 0) }
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x3a3530, 1.6 * (o.light ?? 1)))
  const key = new THREE.DirectionalLight(0xffffff, 2.4)
  key.position.set(0.6, 1.2, 1)
  scene.add(key)
  // Bake a cold edge into the silhouettes. No extra lights at runtime.
  if (o.sprintVariant !== undefined) {
    const rim = new THREE.DirectionalLight(0x9dcaff, 3.8)
    rim.position.set(-1, .8, -1.4)
    scene.add(rim)
    key.color.setHex(0xffdfbd)
  }
  const prev = { target: r.getRenderTarget(), color: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha(), auto: r.autoClear, tm: r.toneMapping }
  r.setRenderTarget(target); r.setClearColor(0x000000, 0); r.clear(); r.autoClear = false
  bodies.forEach((c, vi) => {
    const parent = c.root.parent
    const pos = c.root.position.clone(), rot = c.root.rotation.y
    c.root.position.set(0, 0, 0)
    setDetail(c, 'high')
    scene.add(c.root)
    const body = new Body(c)
    const clip = vi === o.sprintVariant && c.clips.has('Sprint_Loop') ? 'Sprint_Loop' : o.clip ?? 'Walk_Loop'
    body.play(clip, 0)
    const a = body.action(clip)!
    const extras = c.root.children.slice()
    const dur = a.getClip().duration
    for (let p = 0; p < phases; p++) {
      a.time = (o.falling ? .999 * p / (phases - 1) : p / phases) * dur
      body.update(0)
      if (o.pose) o.pose(body, p, vi, c)
      else if (o.sprintVariant !== undefined) {
        const runner = vi === o.sprintVariant
        const stride = Math.sin(2 * Math.PI * p / phases)
        shamble(body, stride + vi, .24 + vi * .17, runner ? .24 : .77 + stride * .17)
      } else if (!o.falling) shamble(body, p * 0.4, 0.3 + vi * 0.08)
      for (let k = 0; k < views; k++) {
        c.root.rotation.y = k * 2 * Math.PI / views
        c.root.updateMatrixWorld(true)
        const row = vi * phases + p
        target.viewport.set(k * cw, row * ch, cw, ch)
        target.scissor.set(k * cw, row * ch, cw, ch)
        target.scissorTest = true
        r.setRenderTarget(target)
        r.render(scene, cam)
      }
    }
    for (const ch of c.root.children.slice()) if (!extras.includes(ch)) c.root.remove(ch) // what the pose hung on
    body.mixer.stopAllAction()
    body.mixer.uncacheRoot(c.model)
    c.root.rotation.y = rot
    c.root.position.copy(pos)
    if (parent) parent.add(c.root); else scene.remove(c.root)
  })
  target.scissorTest = false
  target.viewport.set(0, 0, cw * views, ch * rows)
  r.setRenderTarget(prev.target); r.setClearColor(prev.color, prev.alpha); r.autoClear = prev.auto
  return { texture: target.texture, size: new THREE.Vector2(w, h), views, rows, phases, undead: o.sprintVariant !== undefined }
}

/** Many far members, one draw call. */
export class FarCrowd {
  readonly mesh: THREE.InstancedMesh
  readonly flash = { value: 0 }
  private readonly time = { value: 0 }
  private readonly info: THREE.InstancedBufferAttribute
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly v = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly phases: number
  private readonly variants: number

  constructor(t: Tracker, atlas: CrowdAtlas, max: number) {
    this.phases = atlas.phases
    this.variants = Math.max(1, Math.round(atlas.rows / atlas.phases))
    const geo = t.track(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0))
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4) // variant row base, phase, fade, speed
    this.info.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aCrowd', this.info)
    const mat = t.track(new THREE.MeshBasicMaterial({ map: atlas.texture, alphaTest: 0.5, color: CROWD_LOOK.tint }))
    const u = { gcSize: { value: atlas.size }, gcViews: { value: atlas.views }, gcRows: { value: atlas.rows }, gcTime: this.time }
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u)
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          uniform vec2 gcSize; uniform float gcViews; uniform float gcRows; uniform float gcTime;
          attribute vec4 aCrowd; varying float vFade;`)
        .replace('#include <project_vertex>', `
          vec3 gcC = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 gcF = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz;
          float gcScale = length(gcF);
          vec3 gcT = cameraPosition - gcC; gcT.y = 0.0; gcT = normalize(gcT);
          gcF.y = 0.0; gcF = normalize(gcF);
          vec3 gcR = vec3(gcT.z, 0.0, -gcT.x);
          float gcPh = fract(gcTime * ${CROWD_LOOK.stepRate.toFixed(3)} * aCrowd.w + aCrowd.y);
          float gcBob = step(0.0, aCrowd.w) * abs(sin(gcPh * 6.2831853)) * ${CROWD_LOOK.bob.toFixed(3)};
          vec3 gcW = gcC + (gcR * position.x * gcSize.x + vec3(0.0, position.y * gcSize.y + gcBob, 0.0)) * gcScale;
          float gcA = atan(gcF.x * gcT.z - gcF.z * gcT.x, dot(gcF, gcT));
          float gcK = mod(floor(gcA / 6.2831853 * gcViews + 0.5) + gcViews, gcViews);
          float gcRow = aCrowd.x + floor(gcPh * ${atlas.phases.toFixed(1)});
          #ifdef USE_MAP
            vMapUv = vec2((gcK + uv.x) / gcViews, (gcRow + uv.y) / gcRows);
          #endif
          vFade = aCrowd.z;
          vec4 mvPosition = viewMatrix * vec4(gcW, 1.0);
          gl_Position = projectionMatrix * mvPosition;`)
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vFade;')
        .replace('void main() {', `void main() {
          if (vFade < 0.999 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) > vFade) discard;`)
    }
    if (atlas.undead) {
      // Simulate nearby firelight at the vertices, with no additional scene lights or draws.
      const base = mat.onBeforeCompile
      mat.onBeforeCompile = (s, renderer) => {
        base.call(mat, s, renderer)
        s.uniforms.gcFlash = this.flash
        s.vertexShader = 'uniform float gcFlash; varying float gcNear; varying vec3 gcCloth;\n' + s.vertexShader.replace(
          'gl_Position = projectionMatrix * mvPosition;',
          `// Match the near infantry dye seed across the transition. Keep the
           // boots in shadow and catch the sky on shoulders above the crowd.
           float dye = fract(gcScale * 73.13 + (aCrowd.x / ${atlas.phases.toFixed(1)}) * .31);
           gcCloth = mix(vec3(.82,.94,1.09), vec3(1.12,.94,.79), dye)
             * mix(.64,1.16,position.y);
           gcNear = (1.0 - smoothstep(2.0, 16.0, -mvPosition.z)) * (0.24 + gcFlash);
           gl_Position = projectionMatrix * mvPosition;`)
        s.fragmentShader = 'varying float gcNear; varying vec3 gcCloth;\n' + s.fragmentShader.replace('#include <color_fragment>', `
          #include <color_fragment>
          diffuseColor.rgb *= gcCloth;
          diffuseColor.rgb += gcNear * (vec3(.024,.014,.008) + diffuseColor.rgb * vec3(1.4,.76,.32));`)
      }
    }
    mat.customProgramCacheKey = () => 'genre-crowd-' + atlas.phases + '-' + atlas.undead
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.castShadow = false
    this.mesh.name = 'genre-far-crowd'
  }

  /** Draw every member whose card still shows. */
  sync(ms: readonly Member[], ground: (x: number, z: number, m: Member) => number = () => 0, skipNear=false): void {
    let n = 0
    const a = this.info.array as Float32Array
    for (const m of ms) {
      if (m.card <= 0 || (skipNear && m.near) || n >= this.mesh.instanceMatrix.count) continue
      this.q.setFromAxisAngle(this.up, m.heading)
      this.m.compose(this.v.set(m.x, ground(m.x, m.z, m), m.z), this.q, this.s.setScalar(m.scale))
      this.mesh.setMatrixAt(n, this.m)
      a[n * 4] = (m.variant % this.variants) * this.phases; a[n * 4 + 1] = m.phase; a[n * 4 + 2] = m.card; a[n * 4 + 3] = m.speed
      n++
    }
    this.mesh.count = n
    this.mesh.instanceMatrix.needsUpdate = true
    this.info.needsUpdate = true
  }

  update(dt: number): void { this.time.value += dt }
}
