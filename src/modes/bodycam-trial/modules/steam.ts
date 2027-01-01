import * as THREE from 'three'
import { decayNoise, generator } from '../asylum.ts'
import { STEAM, Steam, glowAt, puffOpacity, puffRadius, type Glow, type Mover } from '../steam.ts'
import type { BodycamAPI } from '../registry.ts'

/** Most puffs there can be at once, with room to spare. */
const LIMIT = Math.ceil(STEAM.rate * STEAM.life * 1.25)
/** Share of the light reaching a puff that it sends back to the lens. */
const ALBEDO = 0.085

const vertexShader = /* glsl */ `
  attribute vec4 puff; // centre and radius
  attribute vec2 look; // opacity and seed
  attribute vec3 glow;
  uniform mat4 lightMatrix;
  varying vec4 lightCoord;
  varying vec2 disc, patch_;
  varying vec3 light;
  varying float opacity;
  void main() {
    disc = position.xy * 2.0;
    vec4 eye = viewMatrix * vec4(puff.xyz, 1.0);
    eye.xy += disc * puff.w;
    gl_Position = projectionMatrix * eye;
    // Light the sheet where it really is, so the beam's edge cuts across it.
    lightCoord = lightMatrix * vec4(puff.xyz + (disc.x * vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x)
      + disc.y * vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y)) * puff.w, 1.0);
    float turn = 6.2832 * look.y, c = cos(turn), s = sin(turn);
    patch_ = mat2(c, s, -s, c) * disc * (0.1 + 0.3 * puff.w) + vec2(look.y * 7.31, look.y * 3.77);
    light = glow;
    // Never a flat sheet across the glass when somebody walks through it.
    opacity = look.x * smoothstep(0.25, 1.1, -eye.z);
  }
`

const fragmentShader = /* glsl */ `
  #include <packing>
  uniform sampler2D noise, depthMap, pattern;
  uniform bool shadowed;
  uniform vec3 beam;
  uniform vec3 throwOf; // range, decay, and how far inside the edge it is full
  varying vec4 lightCoord;
  varying vec2 disc, patch_;
  varying vec3 light;
  varying float opacity;
  void main() {
    float r2 = dot(disc, disc);
    if (r2 >= 1.0) discard;
    float cloud = 0.62 * texture2D(noise, patch_).r + 0.38 * texture2D(noise, patch_ * 2.7).g;
    // The rim frays first, so no puff ends in a circle.
    float body = (1.0 - r2) * (1.0 - r2);
    float alpha = opacity * body * smoothstep(0.34 + 0.2 * r2, 0.8, cloud + 0.12 * body);

    vec3 lit = light;
    if (lightCoord.w > 0.1) {
      vec3 p = lightCoord.xyz / lightCoord.w;
      float off = length(p.xy * 2.0 - 1.0);
      float seen = 1.0 - smoothstep(throwOf.z, 1.0, off);
      if (seen > 0.0 && shadowed) seen *= step(p.z, unpackRGBAToDepth(texture2D(depthMap, p.xy)));
      if (seen > 0.0) {
        float d = lightCoord.w, far = d / throwOf.x;
        far = clamp(1.0 - far * far * far * far, 0.0, 1.0);
        vec3 level = beam * texture2D(pattern, p.xy).rgb * (seen * far * far * pow(d, -throwOf.y));
        // Metered like the walls (meterBeam in asylumMaterials.ts).
        float peak = max(level.r, max(level.g, level.b)), knee = 3.0 + 0.7 * d * d;
        float excess = max(peak - knee, 0.0);
        lit += level * (knee + 3.0 * excess / (3.0 + excess)) / max(knee, peak);
      }
    }
    // Premultiplied: unlit steam still hides what is behind it.
    gl_FragColor = vec4(lit * ${ALBEDO}, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha);
  }
`

const at = new THREE.Vector3(), to = new THREE.Vector3()

function readGlow(light: THREE.Light, out: Glow): boolean {
  const point = light as THREE.PointLight, spot = light as THREE.SpotLight
  if (!(point.isPointLight || spot.isSpotLight) || light.intensity <= 0) return false
  light.getWorldPosition(at)
  const { color, intensity } = light
  Object.assign(out, {
    x: at.x, y: at.y, z: at.z, r: color.r * intensity, g: color.g * intensity, b: color.b * intensity,
    range: point.distance, decay: point.decay, cone: undefined,
  })
  if (spot.isSpotLight) {
    spot.target.getWorldPosition(to).sub(at).normalize()
    out.cone = { x: to.x, y: to.y, z: to.z, outer: Math.cos(spot.angle), inner: Math.cos(spot.angle * (1 - spot.penumbra)) }
  }
  return true
}

function makeCloud() {
  const side = 128
  const noise = new THREE.DataTexture(decayNoise(side), side, side)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.magFilter = THREE.LinearFilter
  noise.minFilter = THREE.LinearMipmapLinearFilter
  noise.generateMipmaps = true
  noise.needsUpdate = true

  const geometry = new THREE.InstancedBufferGeometry()
  const quad = new THREE.PlaneGeometry()
  geometry.index = quad.index
  geometry.setAttribute('position', quad.attributes.position)
  const attribute = (name: string, size: number) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(LIMIT * size), size)
    a.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute(name, a)
    return a
  }
  const puff = attribute('puff', 4), look = attribute('look', 2), glow = attribute('glow', 3)
  geometry.instanceCount = 0

  const uniforms = {
    noise: { value: noise as THREE.Texture }, depthMap: { value: null as THREE.Texture | null },
    pattern: { value: null as THREE.Texture | null }, shadowed: { value: false },
    lightMatrix: { value: new THREE.Matrix4() }, beam: { value: new THREE.Vector3() }, throwOf: { value: new THREE.Vector3(1, 1, 0) },
  }
  const material = new THREE.ShaderMaterial({
    name: 'Steam', uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Steam'
  mesh.frustumCulled = false // the puffs are placed in the shader
  mesh.raycast = () => {}
  mesh.userData.bodycamNoCollide = true // sight lines and bullets look past it
  return {
    mesh, uniforms, puff, look, glow,
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      quad.dispose()
      material.dispose()
      noise.dispose()
    },
  }
}

/** A joint in the pipe under the ceiling blows off steam every so often. It
 * only shows where a light finds it, and bodies drag it along as they pass. */
export function registerBodycamModule(api: BodycamAPI): void {
  const { scene, state, settings } = api
  const steam = new Steam(generator(0x57ea), settings.quality === 'low' ? 0.5 : 1)
  const cloud = makeCloud()
  const { mesh, uniforms, puff, look, glow } = cloud
  const last = new Map<THREE.Object3D | 'wearer', { x: number; z: number }>()
  const glows: Glow[] = []
  const sum: [number, number, number] = [0, 0, 0]
  let chest: THREE.SpotLight | undefined

  // The chest lamp is lit per pixel with its shadows. Read it as late as
  // possible: the map is allocated and redrawn within this same frame.
  mesh.onBeforeRender = renderer => {
    const lamp = chest
    const map = lamp?.castShadow && renderer.shadowMap.enabled ? lamp.shadow.map : null
    uniforms.shadowed.value = !!map
    uniforms.depthMap.value = map?.texture ?? null
    uniforms.pattern.value = lamp?.map ?? null
    if (!lamp?.map || !lamp.visible) uniforms.beam.value.setScalar(0)
    else uniforms.beam.value.set(lamp.color.r, lamp.color.g, lamp.color.b).multiplyScalar(lamp.intensity)
    if (!lamp) return
    uniforms.lightMatrix.value.copy(lamp.shadow.matrix)
    uniforms.throwOf.value.set(lamp.distance, lamp.decay, Math.tan(lamp.angle * (1 - lamp.penumbra)) / Math.tan(lamp.angle))
  }

  function movers(dt: number): Mover[] {
    const found: Mover[] = []
    const add = (key: THREE.Object3D | 'wearer', { x, z }: THREE.Vector3) => {
      const was = last.get(key)
      last.set(key, { x, z })
      if (!was) return
      const vx = (x - was.x) / dt, vz = (z - was.z) / dt
      // Anything faster was put somewhere else, not walked there.
      if (Math.hypot(vx, vz) < 8) found.push({ x, z, vx, vz })
    }
    add('wearer', state.player.position)
    for (const { root, alive } of state.zombies) {
      if (alive) add(root, root.position)
      else last.delete(root)
    }
    const partner = scene.getObjectByName('Flashlight partner')
    if (partner) add(partner, partner.position)
    return found
  }

  api.register({
    order: 50, // everybody has moved
    onInit() { scene.add(mesh) },
    onUpdate(dt) {
      // The pipe belongs to the finished building, not to the blockout.
      if (dt <= 0 || !scene.children.some(o => o.visible && o.name === 'Asylum corridor')) return
      if (steam.update(dt, movers(dt))) window.dispatchEvent(new CustomEvent('bodycam:steam'))
    },
    onBeforeRender() {
      chest = undefined
      let lamps = 0
      for (const light of state.lights) {
        if (light.name === 'Body flashlight') chest = light as THREE.SpotLight
        else if (light.visible && readGlow(light, glows[lamps] ??= {} as Glow)) lamps++
      }
      const count = Math.min(steam.puffs.length, LIMIT)
      for (let i = 0; i < count; i++) {
        const p = steam.puffs[i]
        puff.setXYZW(i, p.x, p.y, p.z, puffRadius(p))
        look.setXY(i, puffOpacity(p), p.seed)
        sum.fill(0)
        for (let j = 0; j < lamps; j++) glowAt(sum, p.x, p.y, p.z, glows[j])
        glow.setXYZ(i, ...sum)
      }
      mesh.geometry.instanceCount = count
      puff.needsUpdate = look.needsUpdate = glow.needsUpdate = true
    },
    dispose() {
      cloud.dispose()
      last.clear()
    },
  })
}
