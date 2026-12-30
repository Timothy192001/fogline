import * as THREE from 'three'
import { dazzle, framing, lensDirt, muzzleScatter, settle } from '../glare.ts'

// Structural subset of the trial registry, so this file builds without it.
interface GlareState { lights: THREE.Light[] }

interface GlareHost {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  reducedMotion: boolean
  state: GlareState
  register(hooks: {
    order: number
    onInit(): void
    onUpdate(dt: number): void
    onBeforeRender(state: GlareState): void
    dispose(): void
  }): void
}

/** Asks the GPU whether a light can be seen past the bodies, doors and hands
 * already drawn. The answer comes a frame or two later and never stalls. */
class Sightline {
  seen = false
  readonly probe: THREE.Points
  private query: WebGLQuery | null = null
  private asked = false
  private asking = false
  private readonly gl: WebGL2RenderingContext

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3))
    this.probe = new THREE.Points(geometry, new THREE.ShaderMaterial({
      // Transparent, to be drawn once every solid thing is in the depth buffer.
      transparent: true, depthWrite: false, colorWrite: false,
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = 4.0; }',
      fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
    }))
    this.probe.name = 'Glare sightline'
    this.probe.frustumCulled = false
    this.probe.onBeforeRender = () => {
      if (this.asked) return
      this.query ??= gl.createQuery()
      if (!this.query) return
      gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, this.query)
      this.asking = true
    }
    this.probe.onAfterRender = () => {
      if (!this.asking) return
      gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE)
      this.asking = false
      this.asked = true
    }
  }

  read() {
    const { gl, query } = this
    if (!this.asked || !query || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return
    this.seen = !!gl.getQueryParameter(query, gl.QUERY_RESULT)
    this.asked = false
  }

  /** Drop the answer about a light that is no longer the one in question. */
  forget() {
    this.seen = this.asked = false
    this.gl.deleteQuery(this.query)
    this.query = null
  }

  dispose() {
    this.forget()
    this.probe.removeFromParent()
    this.probe.geometry.dispose()
    ;(this.probe.material as THREE.Material).dispose()
  }
}

/** Light scattered inside the lens. Added to the scene's own linear image, so
 * the sensor's fringing, vignette, grain and barrel all happen to it too. */
function makeVeil() {
  const side = 256
  const dirt = new THREE.DataTexture(lensDirt(side), side, side)
  dirt.wrapS = dirt.wrapT = THREE.RepeatWrapping
  dirt.magFilter = dirt.minFilter = THREE.LinearFilter
  dirt.needsUpdate = true
  const uniforms = {
    dirt: { value: dirt }, at: { value: new THREE.Vector2() }, aspect: { value: 0 },
    level: { value: 0 }, tint: { value: new THREE.Color() },
    flashAt: { value: new THREE.Vector2() }, flashTint: { value: new THREE.Color(0) },
  }
  const material = new THREE.ShaderMaterial({
    name: 'LensGlare', uniforms,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 ndc;
      void main() {
        ndc = position.xy;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 ndc;
      uniform sampler2D dirt;
      uniform vec2 at, flashAt;
      uniform float aspect, level;
      uniform vec3 tint, flashTint;

      // A reflection between two elements: a dim disc, brighter at its rim.
      float ghost(vec2 p, vec2 centre, float size) {
        float r = length(p - centre) / size;
        return (1.0 - smoothstep(0.86, 1.0, r)) * (0.45 + 0.55 * r * r);
      }

      vec3 torch(vec2 p, float marks) {
        vec2 source = at * vec2(aspect, 1.0);
        vec2 d = p - source;
        float r2 = dot(d, d), r = sqrt(r2);

        // The clipped heart of the beam, its halo, and a veil over everything.
        float core = 3.0 * exp(-r / (0.018 + 0.026 * level));
        float halo = 0.014 / (r2 + 0.03);
        float veil = 0.009 / (r + 0.35);

        // Uneven rays from fine scratches. Fixed to the glass, not the light.
        float angle = atan(d.y, d.x);
        float rays = pow(0.5 + 0.5 * sin(angle * 5.0 + 2.6 * sin(angle * 3.0 + 0.7) + 1.1), 9.0)
          + 0.45 * pow(0.5 + 0.5 * sin(angle * 11.0 + 2.2 * sin(angle * 2.0 + 4.0)), 10.0);
        rays *= 0.4 + 0.6 * sin(angle + 0.8) * sin(angle * 2.0 + 2.0);
        rays = max(rays, 0.0) * 0.022 * exp(-r * 4.5) / (r + 0.07);

        // A thumb wiped across the glass smears light at right angles to the wipe.
        vec2 s = mat2(0.921, -0.389, 0.389, 0.921) * d;
        float streak = 0.15 * exp(-abs(s.x) * 2.6) * exp(-s.y * s.y / (0.0007 + 0.004 * abs(s.x)));

        float grime = marks / (r2 * 1.3 + 0.22);
        vec3 c = tint * (core + halo + veil + rays + streak + grime);
        // Coated glass sends green and amber images through the optical centre.
        c += vec3(0.20, 0.46, 0.27) * 0.032 * ghost(p, -0.42 * source, 0.13);
        c += vec3(0.50, 0.33, 0.16) * 0.018 * ghost(p, -0.95 * source, 0.27);
        c += vec3(0.24, 0.34, 0.50) * 0.036 * ghost(p, 0.38 * source, 0.055);
        return c * level;
      }

      void main() {
        // Each light rakes across the same marks, fixed to the glass.
        // Half picture heights keep dust round in portrait and landscape.
        vec2 p = ndc * vec2(aspect, 1.0);
        vec2 g = p * 0.28;
        vec2 wiped = mat2(0.921, -0.389, 0.389, 0.921) * g;
        float smear = smoothstep(0.42, 0.85, texture2D(dirt, wiped * vec2(3.0, 0.5)).r)
          * smoothstep(0.35, 0.75, texture2D(dirt, g * 0.6 + 0.3).g);
        float dust = texture2D(dirt, g + 0.17).a;
        float marks = 0.06 * smear + 0.075 * dust;

        // The pistol already draws the flame. Scatter only on dirty glass.
        vec2 d = p - flashAt * vec2(aspect, 1.0);
        vec3 c = flashTint * (2.0 * marks / (1.0 + 3.0 * dot(d, d)));
        if (level > 0.0) c += torch(p, marks);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  mesh.name = 'Lens glare'
  mesh.frustumCulled = false
  mesh.renderOrder = 1000 // in front of the haze and dust in the air
  return {
    mesh, uniforms,
    dispose() {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      material.dispose()
      dirt.dispose()
    },
  }
}

const at = new THREE.Vector3(), lens = new THREE.Vector3(), axis = new THREE.Vector3(), aim = new THREE.Vector3()

export function registerBodycamModule(api: GlareHost): void {
  const { scene, camera, renderer, reducedMotion } = api
  let veil: ReturnType<typeof makeVeil> | undefined
  let sight: Sightline | undefined
  let source: THREE.SpotLight | undefined
  let level = 0, elapsed = 0

  /** How strongly a torch shines into the lens, ignoring what is in the way. */
  function strength(light: THREE.SpotLight) {
    light.getWorldPosition(at)
    axis.subVectors(light.target.getWorldPosition(aim), at).normalize()
    aim.subVectors(lens, at)
    const distance = aim.length()
    return dazzle(light.intensity, distance, aim.angleTo(axis), light.angle)
  }

  function brightest(lights: readonly THREE.Light[]) {
    let best: THREE.SpotLight | undefined, most = 0.004
    for (const light of lights) {
      if (!(light instanceof THREE.SpotLight) || !light.visible) continue
      const s = strength(light)
      if (s > most) [best, most] = [light, s]
    }
    return { light: best, strength: best ? most : 0 }
  }

  api.register({
    order: 50, // after the partner and the chest light have settled
    onInit() {
      veil = makeVeil()
      sight = new Sightline(renderer.getContext() as WebGL2RenderingContext)
      // Both are drawn, dark, on the first frame. The first torch to swing
      // round must not stop to compile a shader.
      scene.add(sight.probe, veil.mesh)
    },
    onUpdate(dt) { elapsed += dt },
    onBeforeRender({ lights }) {
      if (!veil || !sight) return
      const dt = elapsed, first = veil.uniforms.aspect.value === 0
      elapsed = 0
      sight.read()
      camera.getWorldPosition(lens)
      const { light, strength: s } = brightest(lights)
      if (light && light !== source) {
        source = light
        sight.forget()
      }
      let shown = 0, framed = false
      if (light) {
        light.getWorldPosition(at)
        // Clear of the torch's own glass, on the side that faces the lens.
        sight.probe.position.copy(at).addScaledVector(aim.subVectors(lens, at).normalize(), 0.03)
        const ahead = aim.dot(camera.getWorldDirection(axis)) < 0
        at.project(camera)
        framed = ahead && Math.max(Math.abs(at.x), Math.abs(at.y)) < 1
        if (ahead) {
          veil.uniforms.at.value.set(at.x, at.y)
          veil.uniforms.tint.value.copy(light.color)
          // Past the edge of the frame there is nothing to test against. The
          // last answer stands while the light slides out of reach.
          if (sight.seen) shown = s * framing(at.x, at.y)
        }
      } else sight.seen = false
      level = settle(level, shown, dt, reducedMotion)
      if (level < 0.002) level = 0
      veil.uniforms.level.value = level * (reducedMotion ? 0.5 : 1)
      veil.uniforms.aspect.value = camera.aspect
      // The local flash is over before a GPU visibility query can return.
      // Keep it independent of the partner's sightline and flare history.
      const flash = lights.find(l => l.name === 'Muzzle flash')
      const { flashAt, flashTint } = veil.uniforms
      flashTint.value.setScalar(0)
      let scatter = 0
      if (flash?.visible && flash.intensity > 0) {
        flash.getWorldPosition(at).project(camera)
        scatter = muzzleScatter(flash.intensity, at, reducedMotion)
        if (scatter > 0) {
          flashAt.value.set(at.x, at.y)
          flashTint.value.copy(flash.color).multiplyScalar(scatter)
        }
      }
      veil.mesh.visible = first || level > 0 || scatter > 0
      sight.probe.visible = first || framed
    },
    dispose() {
      veil?.dispose()
      sight?.dispose()
      veil = sight = source = undefined
    },
  })
}
