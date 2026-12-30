import * as THREE from 'three'
import { FINISHES, LAMP_NEAR, pistolFragment } from '../../pistolSurface.ts'
import type { Incident } from './incident.ts'
import { finishFor } from './response.ts'

// View-space approximation of a wide pool of light with a much narrower
// core. The reflection vector moves across the pool as the wrist turns.
// Use the final perturbed normal, so the existing machining, wear and
// fabric normals break up the response without sampling another texture.
const environment = /* glsl */ `
  uniform vec3 gunCool, gunWarm, gunAxis, gunLamp;
  uniform float gunPulse, gunMotion;

  vec3 gunReturn(vec3 N, vec3 V, vec3 base, float rough, float sheen, float pulse) {
    float rim = 1.0 - clamp(dot(N, V), 0.0, 1.0);
    vec3 R = reflect(-V, N);
    float wrap = max(0.0, 0.52 + 0.37 * dot(N, gunAxis) + 0.32 * N.y);
    float side = max(0.0, 0.56 + 0.44 * dot(N, gunLamp));
    vec3 pool = gunCool * (0.18 + 1.35 * wrap * wrap) + gunWarm * side * 1.8;
    // Bevels turn quickly across a pixel. Keep the flat of dark steel
    // quiet and put the narrow highlight on that change in normal.
    float metal = smoothstep(0.08, 0.21, sheen);
    float wear = smoothstep(0.035, 0.38, length(fwidth(N)));
    vec3 result = base * pool * (1.0 - 0.46 * metal);
    float polished = (1.0 - rough) * sheen;
    float edge = rim * rim;
    vec3 offset = R - gunAxis;
    float width = 0.08 + 0.28 * rough;
    float line = (offset.y - 0.29) / width;
    float streak = exp2(-line * line - 3.4 * offset.x * offset.x) * max(0.0, -R.z);
    float bulb = max(0.0, dot(R, gunLamp));
    bulb *= bulb;
    bulb *= bulb;
    vec3 glint = gunCool * streak + gunWarm * bulb * bulb;
    result += polished * (0.065 * pool + glint * (0.09 + edge * 0.36) * gunMotion);
    result += metal * wear * (0.04 * pool + 0.18 * glint * gunMotion);
    // Use the host's existing shot envelope. A grazing reflection stays
    // visible along the slide even when the broad white fill is reduced.
    // The viewmodel clock can advance past its pulse on a slow frame.
    // The hallway pins its peak to the first draw. Fill only the deficit.
    vec3 hot = vec3(1.0, 0.46, 0.14) * gunMotion;
    result += hot * max(0.0, gunPulse - 2.0 * pulse) * base * (0.35 + 2.2 * wrap);
    result += hot * max(pulse, gunPulse) * edge *
      (base * 1.5 + polished * 0.6) * max(0.0, -R.z);
    return result;
  }
`

const lights = '#include <lights_fragment_begin>'
const ao = '#include <aomap_fragment>'
const opaque = '#include <opaque_fragment>'

function standardShader(fragment: string) {
  const vm = fragment.includes('uniform float vmGlow, vmCap;')
  if (vm) {
    // vmFill already contains VIEWMODEL.flashFill. Retain a floor in
    // shadow, and let the existing muzzle point carry the punch of a shot.
    fragment = fragment
      .replaceAll('* vmFill *', '* (vmFill * (0.13 + 0.28 * min(vmGlow, 1.0) * gunMotion)) *')
      .replace('smoothstep(0.45, 0.9, length(lightPos))', 'smoothstep(0.72, 0.95, length(lightPos))')
      .replace('0.9 * vmGlow', '0.42 * gunMotion * vmGlow')
  } else {
    // Unmodified standard materials also need protection from the chest
    // and muzzle lights at centimetre distances. Leave room lighting intact.
    fragment = fragment.replace(lights, THREE.ShaderChunk.lights_fragment_begin
      .replace('getPointLightInfo( pointLight, geometryPosition, directLight );',
        '$& directLight.color *= smoothstep(0.72, 0.95, length(pointLight.position));')
      .replace('getSpotLightInfo( spotLight, geometryPosition, directLight );',
        '$& directLight.color *= smoothstep(0.72, 0.95, length(spotLight.position));'))
      .replace(opaque, `
        float gunTop = 0.32 + 0.4 * gunMotion * gunPulse;
        outgoingLight = gunTop * (1.0 - exp(-outgoingLight / gunTop));
        ${opaque}`)
  }
  // A single draw can contain polymer, oxide and worn steel. Use the
  // shader's final metalness (including vertex or map overrides) so the
  // narrow streak follows the steel even on an otherwise matte material.
  return environment + 'uniform float gunSheen;\n' + fragment.replace(ao, `
    float surfaceSheen = mix(gunSheen, ${FINISHES.steel.sheen}, smoothstep(0.15, 0.5, metalnessFactor));
    reflectedLight.indirectDiffuse += gunReturn(normal, normalize(vViewPosition),
      diffuseColor.rgb, material.roughness, surfaceSheen, ${vm ? 'min(vmGlow / 9.0, 1.0)' : '0.0'});
    ${ao}`)
}

function fallbackShader(fragment: string) {
  // The fallback packs all the finishes into a single draw material.
  // Its own per-fragment wear, point lamps and pulse remain authoritative.
  return environment + fragment
    .replace('const vec3 cool =', 'const vec3 cool = 0.18 *')
    .replace(`smoothstep(${LAMP_NEAR.map(x => x.toFixed(4)).join(', ')}, d)`,
      'smoothstep(0.72, 0.95, length(pointLights[i].position))')
    .replace('gl_FragColor = vec4(c, 1.0);', `
      c += gunReturn(N, V, base, rough, sheen, pulse);
      float top = 0.32 + 0.4 * gunMotion * pulse;
      gl_FragColor = vec4(top * (1.0 - exp(-c / top)), 1.0);`)
}

function cloneSurface(source: THREE.Material, incident: Incident) {
  const fallback = source instanceof THREE.ShaderMaterial && source.fragmentShader === pistolFragment
  if (!fallback && !(source instanceof THREE.MeshStandardMaterial)) return source

  const key = source.customProgramCacheKey()
  const copy = source.clone()
  if (source instanceof THREE.MeshStandardMaterial && copy instanceof THREE.MeshStandardMaterial) {
    copy.defines = { ...source.defines } // Three resets custom defines on copy (sleeve grain).
  }
  let sheen = 0
  if (fallback && copy instanceof THREE.ShaderMaterial) {
    // Keep pulse and muzzle live without touching the original uniform table.
    copy.uniforms.pulse = source.uniforms.pulse
    copy.uniforms.muzzle = source.uniforms.muzzle
  } else if (copy instanceof THREE.MeshStandardMaterial) {
    // Three's default program key is the source of onBeforeCompile. Only
    // the kit's explicit keys are useful as fallback material names.
    const label = copy.name || (key.startsWith('bodycam-viewmodel-v2-') ? key : '')
    const finish = finishFor(label, copy.metalness, copy.roughness)
    sheen = FINISHES[finish].sheen
  }
  copy.customProgramCacheKey = () => key + '-gun-return-v1'
  copy.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile.call(copy, shader, renderer)
    Object.assign(shader.uniforms, incident)
    if (!fallback) shader.uniforms.gunSheen = { value: sheen }
    shader.fragmentShader = fallback ? fallbackShader(shader.fragmentShader) : standardShader(shader.fragmentShader)
  }
  return copy
}

/** Swap only for the draw. Owners see their own materials during updates,
 * including magazine exchanges and changes of weapon. Cache by source so
 * all the parts sharing a finish still share a single material. */
export function createSurfaces(incident: Incident, low: boolean) {
  type Slot = THREE.Material | THREE.Material[]
  const copies = new Map<THREE.Material, THREE.Material>()
  const arrays = new WeakMap<THREE.Material[], THREE.Material[]>()
  const slots: { mesh?: THREE.Mesh, source?: Slot, copy?: Slot }[] = []
  let used = 0

  function release({ target }: { target: THREE.Material }) {
    target.removeEventListener('dispose', release)
    const copy = copies.get(target)
    copies.delete(target)
    if (copy !== target) copy?.dispose()
  }

  function surface(source: THREE.Material) {
    if (!source.visible) return source
    // The kit's muzzle star, halo and flames use additive planes. Their
    // faces need no depth sorting. Keep the host's live texture and fade.
    const flash = source.transparent && low && source instanceof THREE.MeshBasicMaterial &&
      !source.depthWrite && source.side === THREE.DoubleSide && source.blending === THREE.AdditiveBlending &&
      !source.forceSinglePass && source.map !== null && source.onBeforeCompile === THREE.Material.prototype.onBeforeCompile
    if (source.transparent && !flash) return source
    let copy = copies.get(source)
    if (!copy) {
      copy = flash ? source.clone() : cloneSurface(source, incident)
      copies.set(source, copy)
      source.addEventListener('dispose', release)
    }
    if (flash && copy instanceof THREE.MeshBasicMaterial) {
      copy.forceSinglePass = true
      copy.map = source.map
      copy.opacity = source.opacity
      copy.color.copy(source.color)
    }
    return copy
  }

  function visit(node: THREE.Object3D) {
    if (!(node instanceof THREE.Mesh)) return
    const source = node.material
    let copy: Slot
    if (Array.isArray(source)) {
      copy = arrays.get(source) ?? []
      if (!arrays.has(source)) arrays.set(source, copy)
      copy.length = source.length
      for (let i = 0; i < source.length; i++) copy[i] = surface(source[i])
    } else copy = surface(source)
    if (copy === source) return
    const slot = slots[used++] ??= {}
    slot.mesh = node
    slot.source = source
    slot.copy = copy
    node.material = copy
  }

  function restore() {
    while (used) {
      const slot = slots[--used]
      if (slot.mesh && slot.mesh.material === slot.copy && slot.source) slot.mesh.material = slot.source
      slot.mesh = slot.source = slot.copy = undefined
    }
  }

  return {
    apply(root: THREE.Object3D) { root.traverseVisible(visit) },
    restore,
    dispose() {
      restore()
      for (const target of copies.keys()) release({ target })
      slots.length = 0
    },
  }
}
