// Local reflection probes (Step 20): cube maps baked once, at load, at a few places (the square, later the smithy
// and the Old Keep). Inside a probe's radius it becomes the scene's environment, so steel and wet stone reflect the
// fires and walls around them instead of the open sky. Outside every probe, the stage's sky environment returns.
import * as THREE from 'three'

export const REFLECT = {
  /** Cube size per face (pixels) for the bake. */
  size: 128,
  /** Environment strength inside a probe (the bake holds real radiance, so near 1) and the blend distance (m). */
  intensity: 0.8,
  fade: 6,
  /** Where probes sit: centre (m) and radius of their area. Phase E adds the smithy and the Old Keep. */
  places: [
    { name: 'square', at: [0, 1.6, 0] as [number, number, number], radius: 22 },
  ],
}

export interface ReflectionProbe { name: string; at: THREE.Vector3; radius: number; env: THREE.Texture }

/** Which probe covers `p` (the nearest whose area holds it), or null. */
export function probeFor<T extends { at: THREE.Vector3; radius: number }>(probes: T[], p: THREE.Vector3): T | null {
  let best: T | null = null, bd = Infinity
  for (const q of probes) {
    const d = Math.hypot(p.x - q.at.x, p.z - q.at.z)
    if (d <= q.radius && d < bd) { best = q; bd = d }
  }
  return best
}

export class ReflectionProbes {
  readonly probes: ReflectionProbe[] = []
  private readonly targets: THREE.WebGLRenderTarget[] = []
  private skyEnv: THREE.Texture | null
  private skyIntensity: number
  private current: ReflectionProbe | null = null
  private scene: THREE.Scene

  constructor(scene: THREE.Scene) {
    this.scene = scene
    this.skyEnv = scene.environment
    this.skyIntensity = scene.environmentIntensity
  }

  /** Bake every probe in REFLECT.places (call while only static things are in the scene). */
  bake(r: THREE.WebGLRenderer): void {
    const rt = new THREE.WebGLCubeRenderTarget(REFLECT.size, { type: THREE.HalfFloatType, generateMipmaps: false })
    const cam = new THREE.CubeCamera(0.1, 400, rt)
    this.scene.add(cam)
    const pm = new THREE.PMREMGenerator(r)
    const env = this.scene.environment
    this.scene.environment = null // no reflections of reflections
    for (const p of REFLECT.places) {
      cam.position.set(...p.at)
      cam.update(r, this.scene)
      const target = pm.fromCubemap(rt.texture)
      this.targets.push(target) // dispose the render target, not just its texture, or its GPU texture stays
      const tex = target.texture
      this.probes.push({ name: p.name, at: new THREE.Vector3(...p.at), radius: p.radius, env: tex })
    }
    this.scene.environment = env
    pm.dispose()
    this.scene.remove(cam)
    rt.dispose()
  }

  /** Use the probe around `p` (the player); back to the sky outside. */
  update(p: THREE.Vector3): ReflectionProbe | null {
    const q = probeFor(this.probes, p)
    if (q) {
      const d = Math.hypot(p.x - q.at.x, p.z - q.at.z)
      this.scene.environment = q.env
      this.scene.environmentIntensity = REFLECT.intensity * Math.min(1, (q.radius - d) / REFLECT.fade + 0.25)
    } else if (this.current) {
      this.scene.environment = this.skyEnv
      this.scene.environmentIntensity = this.skyIntensity
    }
    this.current = q
    return q
  }

  dispose(): void {
    this.scene.environment = this.skyEnv
    this.scene.environmentIntensity = this.skyIntensity
    for (const t of this.targets) t.dispose()
    this.targets.length = 0
    this.probes.length = 0
  }
}
