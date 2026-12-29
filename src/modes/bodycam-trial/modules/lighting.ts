import * as THREE from 'three'
import {
  FLASHLIGHT, MuzzlePulse, aimBlend, dustPool, layerDepth, lightingBudget, muzzleReach, partnerDustGain, reflector,
} from '../lighting.ts'

// Structural subset of the trial registry so this module can run in isolation.
interface LightingContext {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  settings: { quality: string }
  reducedMotion: boolean
  state: { lights: THREE.Light[] }
}

interface LightingHooks {
  order: number
  replaces: 'flashlight'
  onInit(ctx: LightingContext): void
  onUpdate(dt: number): void
  onBeforeRender(): void
  onResize(width: number, height: number, pixelRatio: number): void
  onShot(): void
  dispose(): void
}

// Three projects RGB onto surfaces. Pack tileable turbulence into the unused
// alpha channel so the volume gets filtered noise without another texture.
function beamTexture() {
  const side = 128
  const pixels = new Uint8Array(side * side * 4)
  let seed = 7181
  for (let i = 0; i < side * side; i++) {
    const x = ((i % side + 0.5) / side) * 2 - 1
    const y = ((Math.floor(i / side) + 0.5) / side) * 2 - 1
    pixels.fill(Math.round(255 * reflector(x, y)), i * 4, i * 4 + 3)
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    pixels[i * 4 + 3] = seed >>> 24
  }
  const texture = new THREE.DataTexture(pixels, side, side)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

// Use the spotlight's actual projection (including its perspective divide)
// for both scattering and occlusion. The normal depth test separately cuts
// off the volume at walls and keeps it off the hands in front of the lamp.
const scattering = /* glsl */ `
  #include <packing>
  uniform sampler2D depthMap;
  varying vec4 lightCoord;
  float visibility() {
    vec3 p = lightCoord.xyz / lightCoord.w;
    float depth = unpackRGBAToDepth(texture2D(depthMap, p.xy));
    float r = length(p.xy * 2.0 - 1.0);
    return step(p.z, depth) * (1.0 - smoothstep(0.10, 1.0, r));
  }
`

function makeAir(beam: THREE.SpotLight, budget: ReturnType<typeof lightingBudget>, lights: THREE.Light[]) {
  const uniforms = {
    lightMatrix: { value: beam.shadow.matrix },
    depthMap: { value: null as THREE.Texture | null },
    pattern: { value: beam.map },
    time: { value: 0 },
    width: { value: FLASHLIGHT.dustWidth },
    screenHeight: { value: 540 },
    sliceWeight: { value: 1 / budget.layers },
  }
  const additive = {
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }
  const haze = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({
    ...additive,
    vertexShader: /* glsl */ `
      uniform mat4 lightMatrix;
      varying vec4 lightCoord;
      varying vec3 world;
      void main() {
        vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0);
        world = p.xyz;
        lightCoord = lightMatrix * p;
        gl_Position = projectionMatrix * viewMatrix * p;
      }
    `,
    fragmentShader: /* glsl */ `
      ${scattering}
      uniform sampler2D pattern;
      uniform float time, sliceWeight;
      varying vec3 world;
      void main() {
        vec2 flow = world.xy + world.z * vec2(0.61, -0.74) + time * vec2(-0.036, 0.014);
        float cloud = texture2D(pattern, flow * 0.023).a;
        float wisp = texture2D(pattern, flow * 0.067 + time * 0.002).a;
        float amount = visibility() * (0.28 + cloud + 0.44 * wisp);
        gl_FragColor = vec4(vec3(0.83, 0.91, 1.0) * 0.023 * amount, sliceWeight);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }), budget.layers)
  haze.name = 'Flashlight haze'
  const matrix = new THREE.Matrix4()
  for (let i = 0; i < budget.layers; i++) {
    const z = layerDepth(i, budget.layers)
    const diameter = 2 * z * Math.tan(beam.angle)
    haze.setMatrixAt(i, matrix.makeScale(diameter, diameter, 1).setPosition(0, 0, -z))
  }

  const data = new THREE.InterleavedBuffer(dustPool(budget.motes), 4)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(data, 3, 0))
  geometry.setAttribute('phase', new THREE.InterleavedBufferAttribute(data, 1, 3))
  // One shared cloud. Sample the hand torch once per mote, including on
  // phones where only the chest lamp has a shadow map.
  const partner = {
    torchMatrix: { value: new THREE.Matrix4() },
    torchTint: { value: new THREE.Color(0) },
    torchDepth: { value: null as THREE.Texture | null },
    torchShadowed: { value: false },
  }
  const dust = new THREE.Points(geometry, new THREE.ShaderMaterial({
    ...additive,
    uniforms: { ...uniforms, ...partner },
    vertexShader: /* glsl */ `
      #include <packing>
      uniform mat4 torchMatrix;
      uniform vec3 torchTint;
      uniform sampler2D torchDepth;
      uniform bool torchShadowed;
      varying vec3 warm;
      attribute float phase;
      uniform mat4 lightMatrix;
      uniform float time, width, screenHeight;
      varying vec4 lightCoord;
      varying float brightness;
      float handTorch(vec4 world) {
        if (torchTint.r <= 0.0) return 0.0;
        vec4 q = torchMatrix * world;
        if (q.w <= 0.14 || q.z < 0.0 || q.z >= q.w) return 0.0;
        vec3 p = q.xyz / q.w;
        float r = length(p.xy * 2.0 - 1.0);
        if (r >= 1.0) return 0.0;
        if (torchShadowed && p.z > unpackRGBAToDepth(texture2D(torchDepth, p.xy))) return 0.0;
        return smoothstep(0.14, 0.55, q.w) * (1.0 - smoothstep(0.08, 1.0, r))
          / (1.0 + 0.12 * q.w * q.w);
      }
      void main() {
        float t = time * (0.28 + phase * 0.4) + phase * 139.0;
        vec3 drift = vec3(0.036, -0.013 - 0.017 * phase, 0.009) * time
          + 0.08 * vec3(sin(t), cos(t * 0.83), sin(t * 0.72));
        vec3 delta = mod(position + drift - cameraPosition + 0.5 * width, width) - 0.5 * width;
        vec4 world = vec4(cameraPosition + delta, 1.0);
        lightCoord = lightMatrix * world;
        gl_Position = projectionMatrix * viewMatrix * world;
        float d = length(delta);
        // Fade before wrapping on ANY axis, even when panning diagonally.
        float fade = 1.0 - smoothstep(width * 0.36, width * 0.5, d);
        float glint = fade * (0.07 + 0.48 * phase * phase) * (0.76 + 0.24 * sin(t * 3.0));
        brightness = glint * smoothstep(0.22, 0.8, lightCoord.w);
        warm = torchTint * glint * handTorch(world);
        gl_PointSize = clamp(screenHeight * (0.006 + 0.007 * phase) / max(d, 0.5), 1.5, 7.0);
        if (brightness <= 0.0 && warm.r <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${scattering}
      varying vec3 warm;
      varying float brightness;
      void main() {
        vec2 p = 2.0 * gl_PointCoord - 1.0;
        float b = max(0.0, 1.0 - dot(p, p));
        vec3 light = warm;
        if (brightness > 0.0) light += vec3(0.88, 0.94, 1.0) * brightness * visibility();
        gl_FragColor = vec4(light * b * b, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }))
  dust.name = 'Suspended dust'
  dust.frustumCulled = false // The shader wraps positions around the viewer.
  // Shadow targets are allocated during the renderer's first shadow pass.
  dust.onBeforeRender = haze.onBeforeRender = () => {
    uniforms.depthMap.value = beam.shadow.map?.texture ?? null
  }
  dust.material.onBeforeRender = (renderer, scene) => {
    const torch = lights.find((light): light is THREE.SpotLight =>
      light.name === 'Partner flashlight' && light instanceof THREE.SpotLight)
    const gain = torch && partnerDustGain(torch, scene)
    if (!torch || !gain) {
      partner.torchTint.value.setScalar(0)
      partner.torchShadowed.value = false
      partner.torchDepth.value = null
      return
    }
    // Without a shadow pass Three doesn't refresh the projection. Updating
    // just the matrix follows the wrist without allocating a shadow target.
    const shadow = torch.shadow
    const depth = renderer.shadowMap.enabled && torch.castShadow ? shadow.map?.texture : null
    if (!depth) shadow.updateMatrices(torch)
    partner.torchMatrix.value.copy(shadow.matrix)
    partner.torchTint.value.copy(torch.color).multiplyScalar(gain)
    partner.torchDepth.value = depth ?? null
    partner.torchShadowed.value = !!depth
  }
  return { haze, dust, uniforms }
}

function createLighting({ scene, camera, renderer, settings, state, reducedMotion }: LightingContext) {
  const budget = lightingBudget(settings.quality)
  const beam = new THREE.SpotLight(0xe4efff, FLASHLIGHT.intensity, FLASHLIGHT.range, FLASHLIGHT.angle, 0.78, 1.3)
  beam.name = 'Body flashlight'
  beam.map = beamTexture()
  beam.castShadow = true
  beam.shadow.mapSize.setScalar(budget.shadow)
  beam.shadow.camera.near = 0.12
  beam.shadow.bias = -0.00008
  beam.shadow.normalBias = 0.008
  const { haze, dust, uniforms } = makeAir(beam, budget, state.lights)
  // Keep the light count constant. Switching visibility on shots would change
  // every lit material's program, potentially compiling on the first trigger.
  const flash = new THREE.PointLight(0xffbd76, 0, FLASHLIGHT.muzzleRange, FLASHLIGHT.muzzleDecay)
  flash.name = 'Muzzle flash'
  flash.castShadow = budget.flash > 0
  // One exposure per shot. Unlit fragments never read the map in between.
  flash.shadow.autoUpdate = false
  flash.shadow.mapSize.setScalar(budget.flash || 1)
  // Something pressed against the muzzle must not black out the whole hall.
  flash.shadow.camera.near = 0.25
  flash.shadow.bias = -0.0015
  flash.shadow.normalBias = 0.02
  const fill = new THREE.HemisphereLight(0xb4bdc7, 0x705642, 0.075)
  fill.name = 'Dark room bounce'
  const lights = [beam, flash, fill]
  const shadow = renderer.shadowMap
  const previous = { enabled: shadow.enabled, type: shadow.type, autoUpdate: shadow.autoUpdate }
  shadow.enabled = shadow.autoUpdate = true
  shadow.type = THREE.PCFSoftShadowMap
  // The scaffold's single instanced corridor batch only receives by default.
  // Leave the replacement world and actors in charge of their own cast flags.
  const batch = scene.getObjectByName('Trial corridor')?.children.find(o => o instanceof THREE.InstancedMesh)
  const wasCasting = batch?.castShadow
  if (batch) batch.castShadow = true
  scene.add(...lights, beam.target, haze, dust)
  state.lights.push(...lights)

  const pulse = new MuzzlePulse()
  const direction = new THREE.Vector3()
  const desired = new THREE.Vector3()
  const eye = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const forward = new THREE.Vector3(0, 0, -1)
  let dt = 0
  let fired = false
  let casters = 0
  let warm = 0
  return {
    onUpdate(seconds: number) {
      dt = seconds
      uniforms.time.value += seconds
    },
    onBeforeRender() {
      camera.getWorldQuaternion(rotation)
      // Low, off-axis mount reveals long silhouettes behind nearby occluders.
      beam.position.set(0.145, -0.21, -0.24).applyMatrix4(camera.matrixWorld)
      if (fired) {
        // Burnt in where the shot went off, so the shadows stay put on the
        // walls while the recoil throws the camera about.
        fired = false
        flash.position.set(0.085, -0.24, -0.58).applyMatrix4(camera.matrixWorld)
        eye.setFromMatrixPosition(camera.matrixWorld)
        flash.position.lerpVectors(eye, flash.position, muzzleReach(eye, flash.position))
        flash.shadow.needsUpdate = true
      }
      // Draw newcomers while dark, or the first shot would stall compiling
      // their shadow programs. Twice, because Three builds those for the
      // previous frame's light count, and the partner brings a lamp.
      if (casters !== scene.children.length) {
        casters = scene.children.length
        warm = 2
      }
      if (warm > 0) {
        warm--
        flash.shadow.needsUpdate = true
      }
      desired.set(-0.145, 0.09, -5).normalize().applyQuaternion(rotation)
      const blend = reducedMotion ? 1 : aimBlend(dt, direction.dot(desired))
      direction.lerp(desired, blend).normalize()
      beam.target.position.copy(beam.position).add(direction)
      haze.position.copy(beam.position)
      haze.quaternion.setFromUnitVectors(forward, direction)
      flash.intensity = pulse.advance(dt)
    },
    onShot() {
      pulse.fire()
      fired = true
      flash.intensity = FLASHLIGHT.muzzleIntensity
    },
    onResize(_width: number, height: number, pixelRatio: number) {
      uniforms.screenHeight.value = height * pixelRatio
    },
    dispose() {
      scene.remove(...lights, beam.target, haze, dust)
      for (const light of lights) {
        const index = state.lights.indexOf(light)
        if (index >= 0) state.lights.splice(index, 1)
        light.dispose()
      }
      beam.map?.dispose()
      haze.dispose()
      for (const obj of [haze, dust]) {
        obj.geometry.dispose()
        obj.material.dispose()
      }
      if (batch && wasCasting !== undefined) batch.castShadow = wasCasting
      Object.assign(shadow, previous)
    },
  }
}

export function registerBodycamModule(api: { register(hooks: LightingHooks): void }) {
  let rig: ReturnType<typeof createLighting> | undefined
  api.register({
    order: 40,
    replaces: 'flashlight',
    onInit(ctx) { rig = createLighting(ctx) },
    onShot() { rig?.onShot() },
    onUpdate(dt) { rig?.onUpdate(dt) },
    onBeforeRender() { rig?.onBeforeRender() },
    onResize(w, h, ratio) { rig?.onResize(w, h, ratio) },
    dispose() {
      rig?.dispose()
      rig = undefined
    },
  })
}
