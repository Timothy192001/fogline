import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { fitFov } from '../../../engine/orient.ts'
import { makeHarness } from '../harness.ts'
import {
  CHEST_CAMERA, advanceCamera, cameraPose, fireCamera, startCamera, strikeCamera, type CameraInput,
} from '../cameraMotion.ts'

// Structural subset of BodycamAPI. No runtime dependency on the registry or
// on a particular world renderer. The host supplies the chest height in metres.
interface CameraState {
  player: CameraInput & { position: THREE.Vector3; velocity: THREE.Vector3; height: number }
  weapon: { shots: number }
}

interface CameraHost {
  field?: import('../daybreak.ts').Daybreak
  renderer: THREE.WebGLRenderer
  camera: THREE.PerspectiveCamera
  state: CameraState
  reducedMotion: boolean
  register(hooks: {
    order: number
    onInit(): void
    onResize(): void
    onUpdate(dt: number, state: CameraState): void
    onShot(state: CameraState): void
    onAfterRender(): void
    dispose(): void
  }): void
}

// Run after either the host's direct draw or the postfx module's final
// composite. Copy on the GPU and sample display values verbatim, without
// reapplying exposure, tone mapping or the sRGB transfer function.
class ChestLens {
  readonly barrel = { value: 0 }
  private readonly size = new THREE.Vector2()
  private readonly source = { value: null as THREE.FramebufferTexture | null }
  private readonly material = new THREE.ShaderMaterial({
    name: 'ChestLens',
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    uniforms: {
      frame: this.source, size: { value: this.size }, barrel: this.barrel,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D frame;
      uniform vec2 size;
      uniform float barrel;
      void main() {
        vec2 p = 2.0 * vUv - 1.0;
        // Measure radius in pixels. Normalising by the half-diagonal
        // pins the corners and keeps every sample inside the source.
        vec2 ray = p * size;
        float r2 = dot(ray, ray) / dot(size, size);
        float scale = (1.0 - barrel) / (1.0 - barrel * r2);
        #ifdef FILTER_FISHEYE
          vec2 uv = 0.5 + 0.5 * p * scale;
          // Differentiate r * scale. Only the radial axis can cover more
          // than one source pixel. Keep the magnified centre single-tap.
          float span = scale * (1.0 + barrel * r2) / (1.0 - barrel * r2);
          if (span > 1.0) {
            // Place two one-pixel samples at the ends of the footprint.
            // p / length(ray) is a radial pixel in UVs, even in portrait.
            vec2 delta = 0.5 * (span - 1.0) * p / length(ray);
            gl_FragColor = 0.5 * (textureLod(frame, uv - delta, 0.0) + textureLod(frame, uv + delta, 0.0));
          } else {
            gl_FragColor = textureLod(frame, uv, 0.0);
          }
        #else
          gl_FragColor = texture2D(frame, 0.5 + 0.5 * p * scale);
        #endif
      }
    `,
  })
  private readonly quad = new FullScreenQuad(this.material)

  constructor(filterFisheye: boolean) {
    if (filterFisheye) this.material.defines.FILTER_FISHEYE = 1
  }

  draw(renderer: THREE.WebGLRenderer): void {
    const { x: w, y: h } = renderer.getDrawingBufferSize(this.size)
    if (w < 1 || h < 1) return
    let texture = this.source.value
    if (!texture || texture.image.width !== w || texture.image.height !== h) {
      texture?.dispose()
      texture = new THREE.FramebufferTexture(w, h)
      texture.minFilter = texture.magFilter = THREE.LinearFilter
      this.source.value = texture
    }
    const target = renderer.getRenderTarget()
    const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel()
    const autoClear = renderer.autoClear
    try {
      if (target) renderer.setRenderTarget(null)
      renderer.copyFramebufferToTexture(texture)
      renderer.autoClear = false
      this.quad.render(renderer)
    } finally {
      renderer.autoClear = autoClear
      if (target) renderer.setRenderTarget(target, face, mip)
    }
  }

  dispose(): void {
    this.source.value?.dispose()
    this.source.value = null
    this.material.dispose()
    this.quad.dispose()
  }
}

export function registerBodycamModule(api: CameraHost): void {
  const { camera } = api
  const originalFov = camera.fov
  const harness = makeHarness(api.state.player.velocity)
  const lens = new ChestLens(!api.field)
  let motion = startCamera(api.state.player)

  // Sent by whatever lands a blow on the wearer. (x, z) is where it stands,
  // `across` the way its hand travels: 1 to its own left, -1 to its right.
  function struck(event: Event) {
    const { x, z, across } = (event as CustomEvent<{ x: number; z: number; across: number }>).detail
    const { position } = api.state.player
    const dx = position.x - x, dz = position.z - z, away = Math.hypot(dx, dz) || 1
    motion = strikeCamera(motion, dx / away, dz / away, across)
  }

  let baseFov: number = CHEST_CAMERA.fov
  let shakeClock = 0
  function setFov() {
    baseFov = fitFov(CHEST_CAMERA.fov, camera.aspect)
    camera.fov = baseFov
    lens.barrel.value = CHEST_CAMERA.barrel(camera.aspect)
    camera.updateProjectionMatrix()
  }

  api.register({
    order: -100, // followers (light, weapon and tracking) see the final pose
    onInit() {
      motion = startCamera(api.state.player)
      window.addEventListener('bodycam:struck', struck)
      setFov()
    },
    onResize: setFov,
    onShot({ weapon }) {
      motion = fireCamera(motion, weapon.shots)
    },
    onUpdate(dt, { player }) {
      motion = advanceCamera(motion, player, dt)
      const pose = cameraPose(motion, player.stride, api.reducedMotion)
      const lag = harness(player.velocity, dt, pose.yaw, api.reducedMotion)
      const actions = api.field?.actions
      if (actions) {
        shakeClock += dt
        const bobScale = (actions.airborne ? 0.12 : 0.42) * (1 - 0.55 * actions.adsBlend)
        const lagScale = 0.45 * (1 - 0.45 * actions.adsBlend)
        const shake = actions.blastShake
        const shakeX = shake > 0 ? Math.sin(shakeClock * 47) * 0.018 * shake : 0
        const shakeY = shake > 0 ? Math.cos(shakeClock * 53) * 0.016 * shake : 0
        const shakePitch = shake > 0 ? Math.sin(shakeClock * 41) * 0.028 * shake : 0
        const px = pose.x * bobScale + lag.x * lagScale + shakeX
        const py = pose.y * bobScale + actions.landDip + shakeY
        const pz = pose.z * bobScale + lag.z * lagScale
        camera.position.set(player.position.x + px, player.position.y + player.height + py, player.position.z + pz)
        const landPitch = actions.landDip * 0.35
        const dyaw = (pose.yaw - player.yaw) * bobScale
        const dpitch = (pose.pitch - player.pitch) * bobScale
        const pitch = THREE.MathUtils.clamp(player.pitch + dpitch + lag.pitch * lagScale + landPitch + shakePitch, -1.54, 1.54)
        camera.rotation.set(pitch, player.yaw + dyaw, pose.roll * bobScale + lag.roll * lagScale, 'YXZ')
        const targetFov = baseFov - 13 * actions.adsBlend
        if (Math.abs(camera.fov - targetFov) > 0.01) {
          camera.fov = targetFov
          camera.updateProjectionMatrix()
        }
      } else {
        camera.position.set(player.position.x + pose.x + lag.x, player.position.y + player.height + pose.y,
          player.position.z + pose.z + lag.z)
        const pitch = THREE.MathUtils.clamp(pose.pitch + lag.pitch, -1.54, 1.54)
        camera.rotation.set(pitch, pose.yaw, pose.roll + lag.roll, 'YXZ')
      }
      camera.updateMatrixWorld()
    },
    onAfterRender: () => lens.draw(api.renderer),
    dispose() {
      window.removeEventListener('bodycam:struck', struck)
      lens.dispose()
      const { player } = api.state
      camera.position.copy(player.position)
      camera.position.y += player.height
      camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ')
      camera.updateMatrixWorld()
      camera.fov = originalFov
      camera.updateProjectionMatrix()
    },
  })
}
