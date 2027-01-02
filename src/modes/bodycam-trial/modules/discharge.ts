import * as THREE from 'three'
import { decayNoise } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import {
  BRASS, SMOKE, advanceCase, advancePuff, blast, chance, eject, puffLook, receiveDischarge, wisp,
  type Aim, type Case, type Puff, type ShotSource, type Vec,
} from '../discharge.ts'

// Structural subset of the trial registry, so this file builds without it.
interface DischargeState {
  player: { position: THREE.Vector3; velocity: THREE.Vector3 }
}

interface DischargeHost {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  settings: { quality: string }
  state: DischargeState
  register(hooks: {
    order: number
    onInit(): void
    onShot(): void
    onUpdate(dt: number, state: DischargeState): void
    dispose(): void
  }): void
}

/** The hands are drawn at a third of their size, a third of the way out, to
 * keep clear of walls. Metres from the lens per unit of that model. */
const TRUE_SCALE = 0.001 / 0.00034
/** On the pistol's slide, in its own millimetres. */
const PORT = [15, 28, -52] as const, MUZZLE = [0, 19, -166] as const
/** Where those are, in metres from the lens, if there is no pistol to ask. */
const HELD = { port: [0.1, -0.15, -0.42], muzzle: [0.085, -0.155, -0.53] } as const

function makeBrass(count: number) {
  const { radius: r, length } = BRASS
  // Rim, extractor groove, wall and an open mouth.
  const profile = [[0, 0], [r, 0], [r, 0.0013], [r * 0.82, 0.0016], [r * 0.82, 0.0024], [r, 0.0032], [r * 0.95, length],
    [r * 0.82, length], [r * 0.78, length * 0.4], [0, length * 0.4]]
  const geometry = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y - length / 2)), 10)
  geometry.rotateX(Math.PI / 2) // long axis along +Z
  // Nothing here to reflect, so more metal would be black off the highlight.
  const material = new THREE.MeshStandardMaterial({ color: 0xd09a48, metalness: 0.25, roughness: 0.32, emissive: 0xb0742e, emissiveIntensity: 0 })
  material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
  material.customProgramCacheKey = () => 'bodycam-brass'
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  mesh.name = 'Spent cases'
  mesh.receiveShadow = true
  return { mesh, material }
}

function makeSmoke(count: number) {
  const side = 128
  const noise = new THREE.DataTexture(decayNoise(side), side, side)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.magFilter = noise.minFilter = THREE.LinearFilter
  noise.needsUpdate = true

  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  const ball = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4) // centre, radius
  const look = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3) // opacity, seed, age
  ball.setUsage(THREE.DynamicDrawUsage)
  look.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('ball', ball)
  geometry.setAttribute('look', look)

  const uniforms = {
    noise: { value: noise },
    lamp: { value: 0 }, // 1 with a shadow map to read
    lampAt: { value: new THREE.Vector3() },
    lampColor: { value: new THREE.Color() },
    lampMatrix: { value: new THREE.Matrix4() },
    lampDepth: { value: null as THREE.Texture | null },
    flashAt: { value: new THREE.Vector3() },
    flashColor: { value: new THREE.Color() },
  }
  const material = new THREE.ShaderMaterial({
    name: 'Gun smoke', uniforms, transparent: true, depthWrite: false,
    // Smoke both glows in a light and hides what is behind it.
    blending: THREE.CustomBlending, premultipliedAlpha: true,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      attribute vec4 ball;
      attribute vec3 look;
      uniform mat4 lampMatrix;
      varying vec3 world;
      varying vec4 lampCoord;
      varying vec2 disc;
      varying vec3 vLook;
      void main() {
        disc = position.xy;
        vec4 eye = viewMatrix * vec4(ball.xyz, 1.0);
        // Thin out against the lens instead of being cut by the near plane.
        vLook = vec3(look.x * smoothstep(0.1, 0.45, -eye.z), look.yz);
        eye.xy += disc * ball.w;
        world = (vec4(eye.xyz - viewMatrix[3].xyz, 0.0) * viewMatrix).xyz;
        lampCoord = lampMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * eye;
        if (look.x <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      #include <packing>
      uniform sampler2D noise, lampDepth;
      uniform float lamp;
      uniform vec3 lampAt, lampColor, flashAt, flashColor;
      varying vec3 world;
      varying vec4 lampCoord;
      varying vec2 disc;
      varying vec3 vLook;
      void main() {
        float r = length(disc);
        if (r >= 1.0) discard;
        // Curl the edges: one read bends the next, more as the puff ages.
        vec2 p = disc * 0.26 + vec2(vLook.y, vLook.y * 7.3);
        vec2 bend = texture2D(noise, p * 0.7 + vLook.z * 0.03).rg - 0.5;
        p += bend * (0.12 + 0.12 * vLook.z);
        float curl = 0.68 * texture2D(noise, p).b + 0.32 * texture2D(noise, p * 2.7 + 0.4).r;
        float body = 1.0 - smoothstep(0.1, 1.0, r + 0.5 * (0.5 - curl));
        float amount = vLook.x * body * smoothstep(0.3, 0.85, curl + 0.3 * (1.0 - r));

        vec3 light = vec3(0.004);
        if (lamp > 0.0 && lampCoord.w > 0.0) {
          vec3 q = lampCoord.xyz / lampCoord.w;
          float cone = 1.0 - smoothstep(0.1, 1.0, length(q.xy * 2.0 - 1.0));
          if (cone > 0.0) {
            float lit = step(q.z, unpackRGBAToDepth(texture2D(lampDepth, q.xy)));
            // Held to what the exposure can take right in front of the lamp.
            light += lampColor * cone * lit / (0.55 + distance(world, lampAt));
          }
        }
        vec3 toFlash = flashAt - world;
        light += flashColor / (0.12 + dot(toFlash, toFlash));
        gl_FragColor = vec4(light * amount, amount * 0.7);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Gun smoke'
  mesh.frustumCulled = false // the vertices are placed by the shader
  mesh.renderOrder = 2 // over the flashlight's haze
  return { mesh, ball, look, uniforms, noise }
}

function createDischarge({ scene, camera, settings, state }: DischargeHost) {
  const low = settings.quality === 'low'
  const { mesh: brass, material: metal } = makeBrass(low ? 16 : 40), smoke = makeSmoke(low ? 28 : 64)
  const cases: Case[] = [], puffs: Puff[] = []
  const random = chance(0x9a11)
  const slot = new THREE.Object3D()
  slot.scale.setScalar(0)
  slot.updateMatrix()
  for (let i = 0; i < brass.count; i++) brass.setMatrixAt(i, slot.matrix)
  slot.scale.setScalar(1)
  slot.rotation.order = 'YXZ'
  // Always drawn, if only as nothing, so the first shot does not stop to compile.
  brass.frustumCulled = false
  scene.add(brass, smoke.mesh)

  let next = 0, fired = false, heat = 0, wait = 0
  let source: ShotSource | undefined
  const release = receiveDischarge(camera, gun => { source = gun; fired = true })
  const v = new THREE.Vector3()
  const right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3()
  const lampTint = new THREE.Color(0.8, 0.9, 1)

  /** A point on the pistol, where the lens sees it but at its true distance. */
  function onPistol(slide: THREE.Object3D | undefined, part: readonly [number, number, number],
    held: readonly [number, number, number]): Vec {
    if (slide) camera.worldToLocal(slide.localToWorld(v.set(...part))).multiplyScalar(TRUE_SCALE)
    else v.set(...held)
    return camera.localToWorld(v).toArray()
  }

  function add(puff: Puff) {
    if (puffs.length >= smoke.ball.count) puffs.shift()
    puffs.push(puff)
  }

  function emit(dt: number) {
    if (!fired && heat <= 0) return
    // The viewmodel already uses metres. Only the smaller fallback pistol
    // needs the lens-distance correction in onPistol.
    const slide = source ? undefined : camera.getObjectByName('Pistol slide')
    const muzzle = source ? source.root.localToWorld(v.copy(source.muzzle)).toArray() : onPistol(slide, MUZZLE, HELD.muzzle)
    if (fired) {
      fired = false
      heat = SMOKE.wisp
      wait = 0.12
      const basis = source?.root ?? camera
      basis.matrixWorld.extractBasis(right, up, back)
      const aim: Aim = { right: right.toArray(), up: up.toArray(), forward: back.negate().toArray() }
      const port = source ? source.root.localToWorld(v.copy(source.port)).toArray() : onPistol(slide, PORT, HELD.port)
      blast(muzzle, port, aim, random).forEach(add)
      cases[next] = eject(port, aim, state.player.velocity, random)
      next = (next + 1) % brass.count
    }
    heat = Math.max(0, heat - dt)
    if (!heat) source = undefined
    for (wait -= dt; wait <= 0; wait += SMOKE.wispEvery) if (heat > 0) add(wisp(muzzle, heat / SMOKE.wisp, random))
  }

  function drawBrass(dt: number) {
    let moved = false
    cases.forEach((c, i) => {
      if (c.resting) return
      advanceCase(c, state.player.position.y, dt)
      slot.position.set(...c.at)
      slot.rotation.set(c.tilt, c.heading, 0)
      slot.updateMatrix()
      brass.setMatrixAt(i, slot.matrix)
      moved = true
    })
    if (moved) brass.instanceMatrix.needsUpdate = true
  }

  function drawSmoke(dt: number) {
    const before = puffs.length
    for (let i = puffs.length - 1; i >= 0; i--) if (!advancePuff(puffs[i], dt)) puffs.splice(i, 1)
    if (!before) return
    puffs.forEach((p, i) => {
      const { radius, opacity } = puffLook(p)
      smoke.ball.setXYZW(i, ...p.at, radius)
      smoke.look.setXYZ(i, opacity, p.seed, p.age)
    })
    for (let i = puffs.length; i < before; i++) smoke.look.setX(i, 0)
    smoke.ball.needsUpdate = smoke.look.needsUpdate = true
  }

  // The flash also comes back off the walls, onto the side turned from it.
  brass.onBeforeRender = () => {
    const flash = scene.getObjectByName('Muzzle flash') as THREE.PointLight | undefined
    metal.emissiveIntensity = (flash?.intensity ?? 0) / 420
  }

  // Read the lights as they are drawn, after the lighting module has set them.
  smoke.mesh.onBeforeRender = () => {
    const u = smoke.uniforms
    const beam = scene.getObjectByName('Body flashlight') as THREE.SpotLight | undefined
    const flash = scene.getObjectByName('Muzzle flash') as THREE.PointLight | undefined
    const depth = beam?.shadow.map?.texture ?? null
    u.lamp.value = beam && depth ? 1 : 0
    if (beam && depth) {
      u.lampDepth.value = depth
      u.lampAt.value.copy(beam.position)
      u.lampMatrix.value.copy(beam.shadow.matrix)
      u.lampColor.value.copy(lampTint).multiplyScalar(beam.intensity / 260)
    }
    u.flashColor.value.setScalar(0)
    if (flash) {
      u.flashAt.value.copy(flash.position)
      u.flashColor.value.copy(flash.color).multiplyScalar(flash.intensity / 1500)
    }
  }

  return {
    fire() { fired = true; source = undefined },
    update(dt: number) {
      emit(dt)
      drawBrass(dt)
      drawSmoke(dt)
    },
    dispose() {
      release()
      scene.remove(brass, smoke.mesh)
      brass.dispose()
      brass.geometry.dispose()
      metal.dispose()
      smoke.mesh.geometry.dispose()
      smoke.mesh.material.dispose()
      smoke.noise.dispose()
    },
  }
}

export function registerBodycamModule(api: DischargeHost): void {
  let rig: ReturnType<typeof createDischarge> | undefined
  api.register({
    order: 31, // both pistols have posed, and the viewmodel has offered its ports
    onInit() { rig = createDischarge(api) },
    onShot() { rig?.fire() },
    onUpdate(dt) { rig?.update(dt) },
    dispose() {
      rig?.dispose()
      rig = undefined
    },
  })
}
