// Short-lived puffs in the world: gun smoke, dirt kicked up by bullets, splinters, blood mist.
// One instanced mesh draws them all (one draw call); a fixed pool is reused, so nothing is
// created while playing.
import * as THREE from 'three'
import { softTexture } from './atmosphere.ts'

interface P {
  alive: boolean
  pos: THREE.Vector3
  vel: THREE.Vector3
  age: number
  life: number
  s0: number
  s1: number
  a0: number
  drag: number
  grav: number
  spin: number
  col: THREE.Color
}

export interface PuffOpts {
  count?: number
  speed?: number
  /** Spread of the launch directions around `dir` (0 = straight, 1 = all round). */
  spread?: number
  size?: [number, number]
  life?: number
  alpha?: number
  color?: number
  drag?: number
  grav?: number
}

export class Puffs {
  readonly mesh: THREE.InstancedMesh
  private pool: P[] = []
  private next = 0
  private colAttr: THREE.InstancedBufferAttribute
  private m4 = new THREE.Matrix4()
  private v = new THREE.Vector3()

  constructor(scene: THREE.Scene, size = 220) {
    const g = new THREE.PlaneGeometry(1, 1)
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      // lit by the scene's own lights (Sound chat): the moon and sky, and every point light (muzzle flashes,
      // fires, lanterns, the flare), worked out once per puff in the vertex shader, so smoke glows orange
      // beside a fire, flashes with the shot, and stays a dark drift in the dark
      lights: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), map: { value: softTexture(31) }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 } },
      vertexShader: /* glsl */ `
        #include <common>
        #include <lights_pars_begin>
        attribute vec4 aCol; // rgb + alpha
        attribute float aSpin;
        varying vec2 vUv;
        varying vec4 vCol;
        varying float vDist;
        void main() {
          vec3 c = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float s = length(instanceMatrix[0].xyz);
          vec4 mv = modelViewMatrix * vec4(c, 1.0);
          // A tight, directional jet becomes a round eddy as drag takes over.
          // Use view-space transverse speed so a jet aimed at the camera
          // foreshortens correctly. The original puff still needs one sample.
          vec2 wind = (mat3(modelViewMatrix) * instanceMatrix[1].xyz).xy;
          float speed = length(wind);
          float age = instanceMatrix[2].x;
          float jet = smoothstep(.32, 2.6, speed) * (1. - smoothstep(.06, .38, age));
          float angle = aSpin + age * (aSpin-3.14) * .38;
          vec2 axis = vec2(cos(angle),sin(angle));
          vec2 along = wind / max(.001, speed);
          // Keep the nearer of the two equivalent streak orientations.
          if (dot(axis,along) < 0.) along = -along;
          axis = normalize(mix(axis, along, jet));
          vec2 p = position.xy * vec2(s + jet * min(.17, speed*.064), s*(1.-.55*jet));
          mv.xy += axis*p.x + vec2(-axis.y,axis.x)*p.y;
          vDist = -mv.z;
          // light falling on the puff: ambient and sky all round, the moon (half) and point lights (less: puffs
          // sit right by the flash that lights them), all through the Lambert 1/pi like the lit surfaces
          vec3 L = ambientLightColor;
          #if NUM_HEMI_LIGHTS > 0
            for (int i = 0; i < NUM_HEMI_LIGHTS; i++) L += (hemisphereLights[i].skyColor + hemisphereLights[i].groundColor) * 0.5;
          #endif
          #if NUM_DIR_LIGHTS > 0
            for (int i = 0; i < NUM_DIR_LIGHTS; i++) L += directionalLights[i].color * 0.5;
          #endif
          #if NUM_POINT_LIGHTS > 0
            for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
              float d = max(1.2, length(pointLights[i].position - mv.xyz)); // a puff is a volume, not a point by the bulb
              L += pointLights[i].color * getDistanceAttenuation(d, pointLights[i].distance, pointLights[i].decay) * 0.3;
            }
          #endif
          vec3 lit = aCol.rgb * L * RECIPROCAL_PI;
          // fade when very close to the camera so smoke doesn't fill the screen
          vCol = vec4(lit, aCol.a * (1. + .35*jet) * smoothstep(0.15, 0.9, vDist));
          vUv = uv;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        uniform vec3 fogColor;
        uniform float fogDensity;
        varying vec2 vUv;
        varying vec4 vCol;
        varying float vDist;
        void main() {
          float a = texture2D(map, vUv).a * vCol.a * 2.2;
          if (a < 0.004) discard;
          float f = 1.0 - exp(-fogDensity * fogDensity * vDist * vDist);
          gl_FragColor = vec4(mix(vCol.rgb, fogColor, f), min(a, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    this.mesh = new THREE.InstancedMesh(g, mat, size)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    this.colAttr = new THREE.InstancedBufferAttribute(new Float32Array(size * 4), 4)
    this.colAttr.setUsage(THREE.DynamicDrawUsage)
    this.mesh.geometry.setAttribute('aCol', this.colAttr)
    const spin = new THREE.InstancedBufferAttribute(new Float32Array(size).map(() => Math.random() * 6.28), 1)
    this.mesh.geometry.setAttribute('aSpin', spin)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    for (let i = 0; i < size; i++) {
      this.pool.push({ alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), age: 0, life: 1, s0: 0, s1: 0, a0: 0, drag: 0, grav: 0, spin: 0, col: new THREE.Color() })
      this.mesh.setMatrixAt(i, this.m4.makeScale(0, 0, 0))
    }
    this.mesh.count = size
    scene.add(this.mesh)
  }

  /** Spawn a burst at `at`, thrown along `dir`. */
  burst(at: THREE.Vector3, dir: THREE.Vector3, o: PuffOpts = {}): void {
    const n = o.count ?? 4
    for (let k = 0; k < n; k++) {
      const p = this.pool[this.next]
      this.next = (this.next + 1) % this.pool.length
      p.alive = true
      p.pos.copy(at)
      const sp = o.spread ?? 0.5
      this.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2 * sp)
      p.vel.copy(dir).add(this.v).normalize().multiplyScalar((o.speed ?? 1) * (0.5 + Math.random() * 0.7))
      p.age = 0
      p.life = (o.life ?? 1.5) * (0.7 + Math.random() * 0.6)
      const [s0, s1] = o.size ?? [0.2, 1]
      p.s0 = s0 * (0.8 + Math.random() * 0.4)
      p.s1 = s1 * (0.8 + Math.random() * 0.4)
      p.a0 = (o.alpha ?? 0.5) * (0.7 + Math.random() * 0.3)
      p.drag = o.drag ?? 2
      p.grav = o.grav ?? 0.3
      p.col.setHex(o.color ?? 0x8a8a84).multiplyScalar(0.85 + Math.random() * 0.3)
    }
  }

  update(dt: number, fog: THREE.FogExp2 | null): void {
    const mat = this.mesh.material as THREE.ShaderMaterial
    if (fog) { mat.uniforms.fogColor.value.copy(fog.color); mat.uniforms.fogDensity.value = fog.density }
    const c = this.colAttr
    let top = 0
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i]
      if (!p.alive) continue
      p.age += dt
      if (p.age >= p.life) {
        p.alive = false
        this.mesh.setMatrixAt(i, this.m4.makeScale(0, 0, 0))
        c.setW(i, 0)
        continue
      }
      p.vel.multiplyScalar(Math.exp(-p.drag * dt))
      p.vel.y += p.grav * dt
      p.pos.addScaledVector(p.vel, dt)
      const u = p.age / p.life
      const s = p.s0 + (p.s1 - p.s0) * (1 - (1 - u) * (1 - u))
      // Pack velocity and elapsed seconds into the billboard's unused axes.
      this.m4.makeScale(s, s, s).setPosition(p.pos)
      const m = this.m4.elements
      m[4] = p.vel.x; m[5] = p.vel.y; m[6] = p.vel.z; m[8] = p.age
      this.mesh.setMatrixAt(i, this.m4)
      // Fast impacts must register on the frame of contact; drifting smoke
      // still builds gradually and stays translucent over the sights.
      const attack = p.grav < 0 ? 1 : Math.min(1, p.age * 12)
      c.setXYZW(i, p.col.r, p.col.g, p.col.b, p.a0 * (1 - u) * attack)
      top = i + 1
    }
    // only draw up to the last live puff (idle ones cost nothing; none at all when the air is clear)
    this.mesh.count = top
    this.mesh.visible = top > 0
    this.mesh.instanceMatrix.needsUpdate = true
    c.needsUpdate = true
  }
}
