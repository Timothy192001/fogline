import * as THREE from 'three'
import { decayNoise } from '../asylum.ts'
import type { Gasp } from '../breath.ts'
import { blow, breathPuff, exhale, fogBudget, type Exhale } from '../breathFog.ts'
import { advancePuff, chance, puffLook, type Aim, type Puff } from '../discharge.ts'
import type { BodycamAPI } from '../registry.ts'

/** Lit only by the chest beam, with the hall's shadows in it, and the muzzle
 * flash. In the dark there is nothing to see. */
function makeFog(count: number) {
  const side = 64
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
  geometry.instanceCount = 0

  const uniforms = {
    noise: { value: noise },
    lampAt: { value: new THREE.Vector3() },
    lampColor: { value: new THREE.Color() },
    lampMatrix: { value: new THREE.Matrix4() },
    lampDepth: { value: null as THREE.Texture | null },
    flashAt: { value: new THREE.Vector3() },
    flashColor: { value: new THREE.Color() },
  }
  const material = new THREE.ShaderMaterial({
    name: 'Breath in the cold', uniforms, transparent: true, depthWrite: false,
    // Glows in a light and veils what is behind it.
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
        // The wearer walks into their own breath. Thin it out at the glass.
        vLook = vec3(look.x * smoothstep(0.1, 0.34, -eye.z), look.yz);
        eye.xy += disc * ball.w;
        world = (vec4(eye.xyz - viewMatrix[3].xyz, 0.0) * viewMatrix).xyz;
        lampCoord = lampMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * eye;
        if (vLook.x <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      #include <packing>
      uniform sampler2D noise, lampDepth;
      uniform vec3 lampAt, lampColor, flashAt, flashColor;
      varying vec3 world;
      varying vec4 lampCoord;
      varying vec2 disc;
      varying vec3 vLook;
      void main() {
        float r2 = dot(disc, disc);
        if (r2 >= 1.0) discard;
        // Finer and softer than gun smoke: threads in a haze with no edge.
        vec2 p = disc * 0.34 + vec2(vLook.y, vLook.y * 5.1) + vLook.z * vec2(0.03, -0.07);
        float thread = texture2D(noise, p + 0.2 * texture2D(noise, p * 0.6).rg).b;
        float amount = vLook.x * (1.0 - r2) * (1.0 - r2) * (0.12 + 1.5 * smoothstep(0.36, 0.74, thread));

        vec3 light = vec3(0.0);
        if (lampCoord.w > 0.0) {
          vec3 q = lampCoord.xyz / lampCoord.w;
          float off = length(q.xy * 2.0 - 1.0);
          float cone = 1.0 - smoothstep(0.1, 1.0, off);
          if (cone > 0.0) cone *= step(q.z, unpackRGBAToDepth(texture2D(lampDepth, q.xy)));
          // A little stray light off the lamp's rim, so a breath fades into the
          // beam. Held to what the exposure can take right in front of it.
          cone = 0.5 * cone + 0.2 * (1.0 - smoothstep(0.3, 2.8, off));
          light += lampColor * cone / (0.55 + distance(world, lampAt));
        }
        vec3 toFlash = flashAt - world;
        light += flashColor / (0.2 + dot(toFlash, toFlash));
        gl_FragColor = vec4(light * amount, amount * 0.5);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Breath in the cold'
  mesh.frustumCulled = false // the vertices are placed by the shader
  mesh.renderOrder = 2 // over the flashlight's haze
  mesh.userData.bodycamNoCollide = true // sight lines and bullets look past it
  return { mesh, geometry, ball, look, uniforms }
}

export function registerBodycamModule({ scene, camera, settings, register }: BodycamAPI): void {
  const budget = fogBudget(settings.quality)
  const random = chance(0xc01d)
  const lampTint = new THREE.Color(0.86, 0.94, 1)
  const right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3(), lens = new THREE.Vector3()
  const puffs: Puff[] = []
  let fog: ReturnType<typeof makeFog> | undefined
  let breath: Exhale | null = null

  // Sent by the breathing module at the start of each half-breath.
  const heard = (event: Event) => { breath = exhale((event as CustomEvent<Gasp>).detail) ?? breath }

  // Read the lights as they are drawn, after the lighting module has set them.
  function light() {
    const u = fog!.uniforms
    const beam = scene.getObjectByName('Body flashlight') as THREE.SpotLight | undefined
    const flash = scene.getObjectByName('Muzzle flash') as THREE.PointLight | undefined
    const depth = beam?.shadow.map?.texture
    u.lampColor.value.setScalar(0)
    if (beam && depth) {
      u.lampDepth.value = depth
      u.lampAt.value.copy(beam.position)
      u.lampMatrix.value.copy(beam.shadow.matrix)
      u.lampColor.value.copy(lampTint).multiplyScalar(beam.intensity / 62)
    }
    u.flashColor.value.setScalar(0)
    if (flash) {
      u.flashAt.value.copy(flash.position)
      u.flashColor.value.copy(flash.color).multiplyScalar(flash.intensity / 700)
    }
  }

  register({
    order: 26, // after the camera has settled
    onInit() {
      fog = makeFog(budget.pool)
      fog.mesh.onBeforeRender = light
      scene.add(fog.mesh)
      window.addEventListener('bodycam:breath', heard)
    },
    onUpdate(dt, { player }) {
      if (!fog || dt <= 0) return
      for (let i = puffs.length - 1; i >= 0; i--) if (!advancePuff(puffs[i], dt)) puffs.splice(i, 1)
      if (breath) {
        const strengths = blow(breath, dt, budget.breath)
        if (strengths.length) {
          camera.updateMatrixWorld()
          camera.matrixWorld.extractBasis(right, up, back)
          const aim: Aim = { right: right.toArray(), up: up.toArray(), forward: back.negate().toArray() }
          const from = camera.getWorldPosition(lens).toArray()
          for (const strength of strengths) {
            if (puffs.length >= budget.pool) puffs.shift()
            puffs.push(breathPuff(from, aim, player.velocity, breath.effort, strength, random))
          }
        }
        if (breath.sent >= budget.breath) breath = null
      }
      puffs.forEach((p, i) => {
        const { radius, opacity } = puffLook(p)
        fog!.ball.setXYZW(i, ...p.at, radius)
        fog!.look.setXYZ(i, opacity, p.seed, p.age)
      })
      fog.geometry.instanceCount = puffs.length
      fog.ball.needsUpdate = fog.look.needsUpdate = true
    },
    dispose() {
      window.removeEventListener('bodycam:breath', heard)
      puffs.length = 0
      breath = null
      if (!fog) return
      fog.mesh.removeFromParent()
      fog.geometry.dispose()
      fog.mesh.material.dispose()
      fog.uniforms.noise.value.dispose()
      fog = undefined
    },
  })
}
