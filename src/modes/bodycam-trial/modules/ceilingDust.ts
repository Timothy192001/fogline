import * as THREE from 'three'
import { HALL, decayNoise, generator } from '../asylum.ts'
import { Ceiling, DUST, dustBudget, release, terminal } from '../ceilingDust.ts'
import type { BodycamAPI } from '../registry.ts'

/** Shared by the grains and the veils: which crack, how long ago, how far. */
const falling = (slots: number) => /* glsl */ `
  uniform vec4 crack[${slots}]; // x, z, half length along x and z
  uniform vec2 shed[${slots}];  // age, strength
  uniform mat4 lampMatrix;
  varying vec3 world;
  varying vec4 lampCoord;
  float fallen(float t, float speed) {
    float lag = speed / ${DUST.gravity.toFixed(2)};
    return speed * (t - lag * (1.0 - exp(-t / lag)));
  }
`

/** The flashlight with its shadows, the muzzle flash, and nothing else. */
const lighting = /* glsl */ `
  #include <packing>
  uniform sampler2D lampDepth;
  uniform float lamp;
  uniform vec3 lampAt, lampColor, flashAt, flashColor;
  varying vec3 world;
  varying vec4 lampCoord;
  vec3 lit() {
    vec3 light = vec3(0.0);
    if (lamp > 0.0 && lampCoord.w > 0.0) {
      vec3 q = lampCoord.xyz / lampCoord.w;
      float cone = 1.0 - smoothstep(0.1, 1.0, length(q.xy * 2.0 - 1.0));
      if (cone > 0.0) light += lampColor * cone * step(q.z, unpackRGBAToDepth(texture2D(lampDepth, q.xy)))
        / (0.6 + distance(world, lampAt));
    }
    vec3 away = flashAt - world;
    return light + flashColor / (0.5 + dot(away, away));
  }
`

function makeDust(quality: string) {
  const { slots, grains, veils } = dustBudget(quality)
  const random = generator(0xd057)
  const noise = new THREE.DataTexture(decayNoise(64), 64, 64)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.magFilter = noise.minFilter = THREE.LinearFilter
  noise.needsUpdate = true
  const uniforms = {
    crack: { value: Array.from({ length: slots }, () => new THREE.Vector4()) },
    shed: { value: Array.from({ length: slots }, () => new THREE.Vector2()) },
    noise: { value: noise },
    screenHeight: { value: 540 },
    lamp: { value: 0 }, // 1 with a shadow map to read
    lampAt: { value: new THREE.Vector3() },
    lampColor: { value: new THREE.Color() },
    lampMatrix: { value: new THREE.Matrix4() },
    lampDepth: { value: null as THREE.Texture | null },
    flashAt: { value: new THREE.Vector3() },
    flashColor: { value: new THREE.Color() },
  }
  const additive = { uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }

  // Each grain keeps its own place on the crack, moment to let go and weight.
  const place: number[] = [], nature: number[] = []
  for (let slot = 0; slot < slots; slot++) for (let i = 0; i < grains; i++) {
    place.push(2 * random() - 1, 0.05 * (random() - 0.5), slot)
    nature.push(release(random()), terminal(random()), random())
  }
  const points = new THREE.BufferGeometry()
  points.setAttribute('position', new THREE.Float32BufferAttribute(place, 3))
  points.setAttribute('nature', new THREE.Float32BufferAttribute(nature, 3))
  const grit = new THREE.Points(points, new THREE.ShaderMaterial({
    ...additive, name: 'Ceiling grit',
    vertexShader: /* glsl */ `
      ${falling(slots)}
      attribute vec3 nature; // release, terminal speed, chance
      uniform float screenHeight;
      varying float bright;
      void main() {
        int slot = int(position.z + 0.5);
        vec4 line = crack[slot];
        float age = shed[slot].x, t = age - nature.x;
        float drop = t > 0.0 ? fallen(t, nature.y) : 0.0;
        // Powder wanders off on the draught. Grit comes straight down.
        float loose = drop * 0.16 / nature.y;
        float turn = nature.z * 40.0 + age * (0.6 + nature.z);
        world = vec3(line.x, ${HALL.height.toFixed(2)} - drop, line.y)
          + vec3(line.z, 0.0, line.w) * position.x + position.y
          + loose * vec3(cos(turn), 0.0, sin(turn * 0.8));
        lampCoord = lampMatrix * vec4(world, 1.0);
        vec4 eye = viewMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * eye;
        float d = length(eye.xyz);
        bright = shed[slot].y * (0.4 + 0.6 * nature.z)
          * smoothstep(0.25, 0.8, d) * (1.0 - smoothstep(${(DUST.life - 1.6).toFixed(1)}, ${(DUST.life - 0.1).toFixed(1)}, age));
        // Below a pixel or two a grain dims instead of shrinking out of sight.
        float size = screenHeight * (0.0032 + 0.0034 * nature.z) / max(d, 0.4);
        gl_PointSize = clamp(size, 1.5, 6.0);
        bright *= min(1.0, size / 1.5);
        if (t <= 0.0 || world.y < 0.0 || bright <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${lighting}
      varying float bright;
      void main() {
        vec2 p = 2.0 * gl_PointCoord - 1.0;
        float b = max(0.0, 1.0 - dot(p, p));
        gl_FragColor = vec4(lit() * bright * b * 4.2, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }))
  grit.name = 'Ceiling grit'

  const veil = new THREE.InstancedBufferGeometry()
  veil.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  veil.setIndex([0, 1, 2, 0, 2, 3])
  const cloud: number[] = []
  for (let slot = 0; slot < slots; slot++) for (let i = 0; i < veils; i++) {
    cloud.push(slot, 2 * (i + random()) / veils - 1, 0.7 * release(random()), random())
  }
  veil.setAttribute('cloud', new THREE.InstancedBufferAttribute(new Float32Array(cloud), 4))
  const powder = new THREE.Mesh(veil, new THREE.ShaderMaterial({
    ...additive, name: 'Ceiling powder',
    vertexShader: /* glsl */ `
      ${falling(slots)}
      attribute vec4 cloud; // slot, place on the crack, release, chance
      varying vec2 disc;
      varying vec3 look; // density, seed, age
      void main() {
        int slot = int(cloud.x + 0.5);
        vec4 line = crack[slot];
        float t = shed[slot].x - cloud.z;
        float span = ${DUST.life.toFixed(1)} - ${(0.7 * DUST.trickle).toFixed(2)};
        float drop = t > 0.0 ? fallen(t, 0.55 + 0.45 * cloud.w) : 0.0;
        float open = 1.0 - exp(-0.9 * max(t, 0.0));
        // Drawn out into a curtain as it comes down.
        vec2 size = vec2(0.09 + 0.3 * open, 0.12 + 0.55 * open);
        vec3 middle = vec3(line.x, ${HALL.height.toFixed(2)} - 0.85 * drop - 0.5 * size.y, line.y)
          + vec3(line.z, 0.0, line.w) * cloud.y;
        vec4 eye = viewMatrix * vec4(middle, 1.0);
        disc = position.xy;
        // Stand it up in the world, whichever way the camera rolls.
        vec3 tall = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
        vec3 wide = normalize(cross(eye.xyz, tall) + vec3(1e-4, 0.0, 0.0));
        eye.xyz += wide * disc.x * size.x + tall * disc.y * size.y;
        world = (vec4(eye.xyz - viewMatrix[3].xyz, 0.0) * viewMatrix).xyz;
        lampCoord = lampMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * eye;
        // The same powder, spread thinner.
        float density = shed[slot].y * smoothstep(0.0, 0.18, t) * (1.0 - smoothstep(0.45 * span, span, t)) * (1.0 - 0.6 * open);
        look = vec3(density * smoothstep(0.4, 1.3, -eye.z), cloud.w, t);
        if (look.x <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${lighting}
      uniform sampler2D noise;
      varying vec2 disc;
      varying vec3 look;
      void main() {
        float r = length(disc);
        if (r >= 1.0) discard;
        // Streaks along the fall, sinking a little faster than the curtain.
        vec2 p = vec2(disc.x * 0.42, disc.y * 0.13 + look.z * 0.035) + look.y * vec2(3.1, 7.7);
        float streak = texture2D(noise, p).r * 0.65 + texture2D(noise, p * 2.3 + 0.37).g * 0.35;
        float soft = (1.0 - r * r) * (1.0 - r * r);
        gl_FragColor = vec4(lit() * look.x * soft * smoothstep(0.25, 0.8, streak) * 1.5, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }))
  powder.name = 'Ceiling powder'
  for (const o of [grit, powder]) {
    o.frustumCulled = false // the vertices are placed by the shader
    o.renderOrder = 2 // over the flashlight's haze
    o.userData.bodycamNoCollide = true
  }
  return { grit, powder, uniforms, ceiling: new Ceiling(slots) }
}

export function registerBodycamModule({ scene, camera, settings, state, register }: BodycamAPI): void {
  let dust: ReturnType<typeof makeDust> | undefined
  const random = generator(0x511f7)
  const way = new THREE.Vector3(), tint = new THREE.Color(1, 0.96, 0.88)

  function light() {
    const u = dust!.uniforms
    const beam = scene.getObjectByName('Body flashlight') as THREE.SpotLight | undefined
    const flash = scene.getObjectByName('Muzzle flash') as THREE.PointLight | undefined
    const depth = beam?.shadow.map?.texture ?? null
    u.lamp.value = beam && depth ? 1 : 0
    if (beam && depth) {
      u.lampDepth.value = depth
      u.lampAt.value.copy(beam.position)
      u.lampMatrix.value.copy(beam.shadow.matrix)
      u.lampColor.value.copy(beam.color).multiply(tint).multiplyScalar(beam.intensity / 150)
    }
    u.flashColor.value.setScalar(0)
    if (flash) {
      u.flashAt.value.copy(flash.position)
      u.flashColor.value.copy(flash.color).multiply(tint).multiplyScalar(flash.intensity / 60)
    }
  }

  function sync() {
    const { ceiling: { slots }, uniforms: { crack, shed } } = dust!
    slots.forEach((s, i) => {
      if (s) crack.value[i].set(s.x, s.z, s.dx, s.dz)
      shed.value[i].set(s?.age ?? 0, s?.strength ?? 0)
    })
  }

  register({
    order: 45, // after the lights
    onInit() {
      dust = makeDust(settings.quality)
      // Drawn from the start, if only as nothing, so the first shot does not
      // stop to compile.
      scene.add(dust.grit, dust.powder)
      dust.grit.onBeforeRender = dust.powder.onBeforeRender = light
    },
    onShot() {
      camera.getWorldDirection(way)
      const flat = Math.hypot(way.x, way.z) || 1
      const { x, z } = state.player.position
      dust?.ceiling.shake({ x, z, fx: way.x / flat, fz: way.z / flat }, random)
    },
    onUpdate(dt) {
      if (!dust) return
      dust.ceiling.advance(dt)
      sync()
    },
    onResize(_width, height, ratio) {
      if (dust) dust.uniforms.screenHeight.value = height * ratio
    },
    dispose() {
      if (!dust) return
      scene.remove(dust.grit, dust.powder)
      for (const { geometry, material } of [dust.grit, dust.powder]) {
        geometry.dispose()
        material.dispose()
      }
      dust.uniforms.noise.value.dispose()
      dust = undefined
    },
  })
}
