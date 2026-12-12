// Far crowds as impostors (Step 25.2): a character is drawn from IMPOSTOR.views angles into one atlas once, at load;
// past TIERS[tier].lod[2] each crowd member is a single camera-facing card (all of them one instanced draw call)
// showing the atlas view that matches the angle it is seen from. Cards take the scene's fog; they don't cast
// shadows or take ambient occlusion. A small walking bob is done in the vertex shader.
import * as THREE from 'three'
import { AO_UNIFORMS } from './post.ts'
import type { Tracker } from './memory.ts'

/** Tim: tune here. */
export const IMPOSTOR = {
  /** Angles baked around the character, and the size of one view in the atlas (px). */
  views: 8,
  cell: [96, 192] as [number, number],
  /** Brightness/colour multiplier: the bake is lit by plain white light, the village at night is not. */
  tint: 0x60626c,
  /** Walking bob: height (m) and steps per second. */
  bob: 0.035,
  stepRate: 1.7,
}

/** Step 45: how many of `n` asked-for dead are full characters (up to the tier's `maxDead`) and how many far impostors. */
export function crowdSplit(n: number, maxDead: number): { real: number; far: number } {
  const all = Math.max(0, Math.floor(Number.isFinite(n) ? n : 0))
  const real = Math.min(all, maxDead)
  return { real, far: all - real }
}

export interface ImpostorAtlas { texture: THREE.Texture; target: THREE.WebGLRenderTarget; size: THREE.Vector2; views: number }

/** Which atlas view shows a figure facing `heading` seen from `toCamera` (both on the ground plane). */
export function viewIndex(heading: number, toCamX: number, toCamZ: number, views = IMPOSTOR.views): number {
  const fx = Math.sin(heading), fz = Math.cos(heading)
  const ang = Math.atan2(fx * toCamZ - fz * toCamX, fx * toCamX + fz * toCamZ) // signed angle facing -> camera
  return ((Math.round(ang / (2 * Math.PI) * views) % views) + views) % views
}

/** Draw `object` (posed, at the origin, facing +z) from every angle into an atlas. */
export function bakeImpostor(t: Tracker, r: THREE.WebGLRenderer, object: THREE.Object3D, views = IMPOSTOR.views): ImpostorAtlas {
  const [cw, ch] = IMPOSTOR.cell
  const target = t.track(new THREE.WebGLRenderTarget(cw * views, ch, { type: THREE.HalfFloatType, samples: 4 }))
  target.texture.generateMipmaps = false
  target.texture.minFilter = target.texture.magFilter = THREE.LinearFilter
  const box = new THREE.Box3().setFromObject(object, true)
  const h = box.max.y * 1.04, w = h * cw / ch
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h, 0, -10, 10)
  cam.position.set(0, 0, 5)
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x3a3530, 1.4))
  const key = new THREE.DirectionalLight(0xffffff, 2.2)
  key.position.set(0.6, 1.2, 1)
  scene.add(key)
  const parent = object.parent
  scene.add(object)
  // the screen-space AO patch reads a shared uniform: off while baking
  const ao = AO_UNIFORMS.bfAoParams.value[0].z
  AO_UNIFORMS.bfAoParams.value[0].z = 0
  const prev = { target: r.getRenderTarget(), color: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha(), auto: r.autoClear }
  r.setRenderTarget(target)
  r.setClearColor(0x000000, 0)
  r.clear()
  r.autoClear = false
  const rot = object.rotation.y
  for (let k = 0; k < views; k++) {
    object.rotation.y = rot + k * 2 * Math.PI / views
    object.updateMatrixWorld(true)
    target.viewport.set(k * cw, 0, cw, ch)
    target.scissor.set(k * cw, 0, cw, ch)
    target.scissorTest = true
    r.setRenderTarget(target)
    r.render(scene, cam)
  }
  object.rotation.y = rot
  target.scissorTest = false
  target.viewport.set(0, 0, cw * views, ch)
  r.setRenderTarget(prev.target)
  r.setClearColor(prev.color, prev.alpha)
  r.autoClear = prev.auto
  AO_UNIFORMS.bfAoParams.value[0].z = ao
  if (parent) parent.add(object); else scene.remove(object)
  return { texture: target.texture, target, size: new THREE.Vector2(w, h), views }
}

/** Many far figures, one draw call. Set each with `set(i, x, z, heading)`; `count` how many are shown. */
export class ImpostorCrowd {
  readonly mesh: THREE.InstancedMesh
  private readonly time = { value: 0 }
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly up = new THREE.Vector3(0, 1, 0)

  constructor(t: Tracker, atlas: ImpostorAtlas, max: number) {
    const geo = t.track(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0))
    const mat = t.track(new THREE.MeshBasicMaterial({ map: atlas.texture, alphaTest: 0.5, color: IMPOSTOR.tint }))
    const size = { value: atlas.size }, views = { value: atlas.views }, time = this.time
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { bfSize: size, bfViews: views, bfTime: time })
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec2 bfSize;\nuniform float bfViews;\nuniform float bfTime;')
        .replace('#include <project_vertex>', `
          vec3 bfC = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 bfF = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz;
          vec3 bfT = cameraPosition - bfC; bfT.y = 0.0; bfT = normalize(bfT);
          bfF.y = 0.0; bfF = normalize(bfF);
          vec3 bfR = vec3(bfT.z, 0.0, -bfT.x);
          float bfPhase = fract(sin(dot(bfC.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
          float bfBob = abs(sin(bfTime * ${(IMPOSTOR.stepRate * Math.PI).toFixed(4)} + bfPhase)) * ${IMPOSTOR.bob.toFixed(4)};
          vec3 bfW = bfC + bfR * position.x * bfSize.x + vec3(0.0, position.y * bfSize.y + bfBob, 0.0);
          float bfA = atan(bfF.x * bfT.z - bfF.z * bfT.x, dot(bfF, bfT));
          float bfK = mod(floor(bfA / 6.2831853 * bfViews + 0.5) + bfViews, bfViews);
          #ifdef USE_MAP
            vMapUv = vec2((bfK + uv.x) / bfViews, uv.y);
          #endif
          vec4 mvPosition = viewMatrix * vec4(bfW, 1.0);
          gl_Position = projectionMatrix * mvPosition;`)
    }
    mat.customProgramCacheKey = () => 'bf-impostor'
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.mesh.count = 0
    this.mesh.frustumCulled = false // instances spread over the fields; one cheap draw
    this.mesh.castShadow = false
    this.mesh.userData.noAo = true
    this.mesh.name = 'impostor-crowd'
  }

  set(i: number, x: number, y: number, z: number, heading: number): void {
    this.q.setFromAxisAngle(this.up, heading)
    this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(1, 1, 1))
    this.mesh.setMatrixAt(i, this.m)
    this.mesh.instanceMatrix.needsUpdate = true
  }

  update(dt: number): void { this.time.value += dt }
}
