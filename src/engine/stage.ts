// Renderer, sky dome, lights and fog: everything needed to draw a lit, fogged world.
// The renderer settings (ACES tone mapping, sRGB output, soft shadows, a pixel-ratio cap for phones)
// and the sky colours (sky.ts) come from Elemental Bastions; the dome shader is new and simpler.
import * as THREE from 'three'
import { SKIES, sunDirection, type SkyLook, type TimeOfDay } from './sky.ts'

export interface Stage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  sun: THREE.DirectionalLight
  hemi: THREE.HemisphereLight
  sky: THREE.Mesh
  look: SkyLook
  /** Keep the sun's shadow box centred on this point (call each frame with the player's position). */
  follow(p: THREE.Vector3): void
  resize(): void
}

export function createStage(canvas: HTMLCanvasElement, time: TimeOfDay = 'fogline'): Stage {
  const coarse = matchMedia('(pointer: coarse)').matches
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !coarse, // phones: high pixel density does the job, MSAA costs too much
    powerPreference: 'high-performance',
    stencil: false,
  })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  const look = SKIES[time]
  renderer.toneMappingExposure = look.exposure
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2))

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(look.fogColor)
  scene.fog = new THREE.FogExp2(look.fogColor, 0.012)

  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 600)
  scene.add(camera)

  const hemi = new THREE.HemisphereLight(look.hemiSky, look.hemiGround, look.hemiIntensity)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(look.sunColor, look.sunIntensity)
  const [sx, sy, sz] = sunDirection(look)
  // overcast: lift the light a little higher than the sun disc so shadows stay short and soft
  const dir = new THREE.Vector3(sx, Math.max(sy, 0.45), sz).normalize()
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  sun.shadow.radius = 4
  const sc = sun.shadow.camera
  sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 160
  sc.updateProjectionMatrix()
  scene.add(sun, sun.target)

  const sky = makeSkyDome(look)
  scene.add(sky)
  // sky-made environment light (reflections on steel and wet mud, soft fill in the shade)
  {
    const envScene = new THREE.Scene()
    const envSky = makeSkyDome(look)
    envScene.add(envSky)
    const pm = new THREE.PMREMGenerator(renderer)
    scene.environment = pm.fromScene(envScene, 0.04).texture
    scene.environmentIntensity = look.envIntensity
    pm.dispose()
  }

  const follow = (p: THREE.Vector3) => {
    // snap to a 1 m grid so the shadow edges don't crawl as you walk
    const x = Math.round(p.x), z = Math.round(p.z)
    sun.target.position.set(x, 0, z)
    sun.position.set(x + dir.x * 80, dir.y * 80, z + dir.z * 80)
    sky.position.set(p.x, 0, p.z)
  }
  follow(new THREE.Vector3())

  const resize = () => {
    const w = canvas.clientWidth || innerWidth
    const h = canvas.clientHeight || innerHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  addEventListener('resize', resize)
  resize()
  return { renderer, scene, camera, sun, hemi, sky, look, follow, resize }
}

/** A big inverted sphere with a gradient sky, a faint sun glow and slow-moving cloud bands. */
function makeSkyDome(look: SkyLook): THREE.Mesh {
  const [sx, sy, sz] = sunDirection(look)
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uHorizon: { value: new THREE.Color().setRGB(...look.horizon, THREE.SRGBColorSpace) },
      uMid: { value: new THREE.Color().setRGB(...look.mid, THREE.SRGBColorSpace) },
      uZenith: { value: new THREE.Color().setRGB(...look.zenith, THREE.SRGBColorSpace) },
      uGlow: { value: new THREE.Color().setRGB(...look.glow, THREE.SRGBColorSpace) },
      uCloudLit: { value: new THREE.Color().setRGB(...look.cloudLit, THREE.SRGBColorSpace) },
      uCloudShade: { value: new THREE.Color().setRGB(...look.cloudShade, THREE.SRGBColorSpace) },
      uFog: { value: new THREE.Color(look.fogColor) },
      uCover: { value: look.cloudCover },
      uHaze: { value: look.haze },
      uSun: { value: new THREE.Vector3(sx, sy, sz).normalize() },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // always at the far plane
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHorizon, uMid, uZenith, uGlow, uCloudLit, uCloudShade, uFog, uSun;
      uniform float uCover, uHaze, uTime;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.25, h));
        col = mix(col, uZenith, smoothstep(0.25, 0.9, h));
        float sunAmt = max(dot(d, uSun), 0.0);
        col += uGlow * pow(sunAmt, 6.0) * 0.35;
        // cloud deck projected on a plane
        vec2 uv = d.xz / (d.y + 0.12) * 1.4 + vec2(uTime * 0.004, uTime * 0.002);
        float c = smoothstep(1.0 - uCover, 1.0, fbm(uv) + 0.25);
        vec3 cloud = mix(uCloudShade, uCloudLit, pow(sunAmt, 3.0) * 0.6 + fbm(uv * 2.0) * 0.4);
        col = mix(col, cloud, c * smoothstep(0.0, 0.08, d.y));
        // haze/fog toward the horizon and below it
        col = mix(col, uFog, uHaze * (1.0 - smoothstep(0.0, 0.22, d.y)));
        if (d.y < 0.0) col = uFog;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), mat)
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  mesh.name = 'sky'
  return mesh
}
