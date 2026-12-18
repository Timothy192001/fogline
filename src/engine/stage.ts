// Renderer, sky dome, lights and fog: everything needed to draw a lit, fogged world.
// The renderer settings (ACES tone mapping, sRGB output, soft shadows, a pixel-ratio cap for phones)
// and the sky colours (sky.ts) come from Elemental Bastions; the dome shader is new and simpler.
import * as THREE from 'three'
import { SKIES, sunDirection, type SkyLook, type TimeOfDay } from './sky.ts'
import { brightnessGain, onSettings, settings } from './settings.ts'

export interface Stage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  sun: THREE.DirectionalLight
  hemi: THREE.HemisphereLight
  sky: THREE.Mesh
  look: SkyLook
  /** Keep the sun's shadow box centred on this point (call each frame with the player's position). */
  follow(p: THREE.Vector3, key?: THREE.Vector3): void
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
  // a released build doesn't read back every shader's compile log: that read stops the frame till the shader's
  // built, where the browser would otherwise build it alongside (a hitch on a phone each time something new shows)
  renderer.debug.checkShaderErrors = !import.meta.env.PROD
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  // Settings > Daylight: the trench night becomes an overcast day (Holdfast's clock and Blighthold's moon take it from here)
  const day = settings.daylight && (time === 'fogline' || time === 'blight')
  const look = SKIES[day && time === 'fogline' ? 'trenchDay' : time]
  renderer.toneMappingExposure = look.exposure * brightnessGain()
  onSettings(() => { renderer.toneMappingExposure = look.exposure * brightnessGain() }) // Realism Stage 1: Settings > Brightness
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
  if (day) (sky.material as THREE.ShaderMaterial).uniforms.uStars.value = 0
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

  const follow = (p: THREE.Vector3, key = dir) => {
    // snap to a 1 m grid so the shadow edges don't crawl as you walk
    const x = Math.round(p.x), z = Math.round(p.z)
    sun.target.position.set(x, 0, z)
    sun.position.set(x + key.x * 80, key.y * 80, z + key.z * 80)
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
      uFlash: { value: new THREE.Vector4(0, 0, -1, 0) },
      uBurn: { value: new THREE.Vector3(0.3, 0, -1) },
      uStars: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // always at the far plane
      }`,
    // Graphics pass (Dec 11): a real night sky. Two drifting cloud layers lit silver by the moon at their thin edges,
    // the moon and its halo, stars in the gaps, a warm glow low on the far horizon (the burning line) and artillery
    // flashes that light the cloud base from below (uFlash, driven by game/look.ts). Same uniforms as before, so the
    // Last Stand night (game.ts nightLight) still recolours it.
    fragmentShader: /* glsl */ `
      uniform vec3 uHorizon, uMid, uZenith, uGlow, uCloudLit, uCloudShade, uFog, uSun;
      uniform float uCover, uHaze, uTime;
      uniform vec4 uFlash; // xyz: direction of the flash on the horizon, w: brightness
      uniform vec3 uBurn; // warm glow low on the horizon toward no-man's-land
      uniform float uStars;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
      float fbm3(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v * 1.14; }
      void main() {
        vec3 d = normalize(vDir);
        if (d.y < -0.03) { gl_FragColor = vec4(uFog, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return; }
        float h = max(d.y, 0.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.25, h));
        col = mix(col, uZenith, smoothstep(0.25, 0.9, h));
        // stars (only where the cloud is thin, see below)
        vec2 sg2 = d.xz / (d.y + 0.35) * 260.0;
        float st = hash(floor(sg2));
        float star = step(0.993, st) * (1.0 - smoothstep(0.0, 0.22, length(fract(sg2) - 0.5))) * (0.55 + 0.45 * sin(uTime * (1.0 + st * 3.0) + st * 40.0)) * 0.45;
        // the moon: a small disc with a soft halo and a wide glow
        float m = max(dot(d, uSun), 0.0);
        float disc = smoothstep(0.99955, 0.9997, m);
        float halo = pow(m, 220.0) * 0.9 + pow(m, 24.0) * 0.35 + pow(m, 5.0) * 0.12;
        // clouds: a domain-warped deck plus a faster, lower broken layer
        vec2 uv = d.xz / (d.y + 0.1) * 1.2;
        vec2 w = vec2(noise(uv * 0.7 + uTime * 0.006), noise(uv * 0.7 + 4.3 - uTime * 0.004));
        float c1 = fbm(uv + w * 1.4 + vec2(uTime * 0.008, uTime * 0.003));
        float c2 = fbm3(uv * 2.2 + w * 0.6 + vec2(uTime * 0.02, -uTime * 0.006));
        float dens = smoothstep(1.0 - uCover, 1.05, c1 * 0.75 + c2 * 0.45);
        float thin = 1.0 - smoothstep(0.15, 0.75, dens); // thin cloud: the moon shines through the edges
        vec3 cloud = mix(uCloudShade, uCloudLit, clamp(0.25 + c2 * 0.6, 0.0, 1.0));
        cloud += uGlow * (pow(m, 6.0) * 1.6 + pow(m, 2.0) * 0.3) * (0.35 + thin * 1.4); // silver lining near the moon
        float horizonFade = smoothstep(-0.02, 0.1, d.y);
        float cov = dens * horizonFade;
        col += vec3(0.75, 0.8, 0.9) * star * uStars * (1.0 - smoothstep(0.05, 0.4, dens)) * smoothstep(0.08, 0.3, d.y);
        col += uGlow * halo * (1.0 - cov * 0.55);
        col = mix(col, cloud, cov);
        #ifdef SWARM_STORM
          float veil = smoothstep(.24,.89,dens);
          col *= .66 + .42 * c2;
          col += vec3(.77,.9,1.) * (disc * mix(3.1,.64,veil) + pow(m,560.)*.34*(1.-.8*veil));
          float embers = max(0.,dot(d,vec3(.45,.085,-.889)));
          col += vec3(.88,.22,.044) * pow(embers,48.) * (.13+.46*c2) * (.65+cov);
        #else
          col += vec3(1.0, 0.96, 0.86) * disc * (1.0 - smoothstep(0.35, 0.9, dens)) * 3.0;
        #endif
        // the burning line far off: warm light low on the horizon and on the underside of the clouds above it
        float burnDir = pow(max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), normalize(vec3(uBurn.x, 0.0, uBurn.z))), 0.0), 3.0);
        float low = 1.0 - smoothstep(0.0, 0.18, d.y);
        col += vec3(0.55, 0.22, 0.07) * uBurn.y * burnDir * (low * 0.6 + cov * 0.35 * (1.0 - smoothstep(0.1, 0.45, d.y)));
        // artillery: a flash on the horizon lights the cloud base above it
        float fl = pow(max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), normalize(vec3(uFlash.x, 0.0, uFlash.z))), 0.0), 18.0);
        col += vec3(1.0, 0.72, 0.42) * uFlash.w * fl * (low * 1.2 + cov * 0.8 * (1.0 - smoothstep(0.05, 0.5, d.y)));
        // haze/fog toward the horizon and below it
        col = mix(col, uFog, uHaze * (1.0 - smoothstep(0.0, 0.16, d.y)) * 0.85);
        if (d.y < 0.0) col = uFog;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), mat)
  mesh.frustumCulled = false
  // graphics pass: drawn after the solid world (it sits on the far plane and passes the depth test only where
  // nothing else was drawn), so the sky shader runs only on the visible sky, not under every wall and sandbag
  mesh.renderOrder = 1000
  mesh.name = 'sky'
  return mesh
}
