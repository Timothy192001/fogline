import * as THREE from 'three'

export interface ReflectionOptions {
  camera: THREE.Camera
  /** Can come from a different scene when the gun has a dedicated camera. */
  lights: readonly THREE.Light[]
  reducedMotion?: boolean
  strength?: number
}

// A broad reflected patch on the gun, in view space. Use the scene's existing
// lights (including the reflected torch patch) without a cube capture or any
// additional lights. Keep the host material, maps, wear and highlight rolloff.
export function createReflections(options: ReflectionOptions) {
  const direction = { value: new THREE.Vector3(0, 1, 0) }
  const color = { value: new THREE.Color(0) }
  const sum = new THREE.Vector3(), toLight = new THREE.Vector3(), target = new THREE.Vector3()
  const tint = new THREE.Color()
  const bound = new Map<THREE.MeshStandardMaterial, () => void>()
  let initialized = false

  function bind(material: THREE.MeshStandardMaterial) {
    if (bound.has(material)) return
    const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey
    const cacheKey = previousKey.call(material) + '-arsenal-reflection-v1'
    const key = () => cacheKey
    const compile: typeof previous = function (shader, renderer) {
      previous.call(material, shader, renderer)
      shader.uniforms.arsenalTint = color
      shader.uniforms.arsenalLight = direction
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 arsenalTint, arsenalLight;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          {
            vec3 ray = reflect(-normalize(vViewPosition), normal);
            float alignLight = max(0.0, dot(ray, arsenalLight));
            float spec = pow(alignLight, mix(38.0, 3.0, material.roughness));
            reflectedLight.indirectSpecular += arsenalTint * material.specularColor
              * (0.08 + spec) * (1.0 - material.roughness);
          }`)
    }
    material.onBeforeCompile = compile
    material.customProgramCacheKey = key
    material.needsUpdate = true
    bound.set(material, () => {
      if (material.onBeforeCompile === compile) material.onBeforeCompile = previous
      if (material.customProgramCacheKey === key) material.customProgramCacheKey = previousKey
      material.needsUpdate = true
    })
  }

  function attach(root: THREE.Object3D) {
    root.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return
      if (Array.isArray(o.material)) {
        for (const m of o.material) if (m instanceof THREE.MeshStandardMaterial) bind(m)
      } else if (o.material instanceof THREE.MeshStandardMaterial) bind(o.material)
    })
  }

  function update(dt: number) {
    options.camera.updateWorldMatrix(true, false)
    const view = options.camera.matrixWorldInverse
    sum.setScalar(0)
    tint.setRGB(0, 0, 0)
    let weight = 0
    lights: for (const light of options.lights) {
      if (!light.parent || light.intensity <= 0) continue
      for (let p: THREE.Object3D | null = light; p; p = p.parent) if (!p.visible) continue lights
      light.getWorldPosition(toLight)
      let w = light.intensity
      if (light instanceof THREE.DirectionalLight) {
        toLight.sub(light.target.getWorldPosition(target)).transformDirection(view)
      } else if (light instanceof THREE.PointLight || light instanceof THREE.SpotLight) {
        toLight.applyMatrix4(view)
        const d = toLight.length()
        if (light.distance && d >= light.distance) continue
        if (light instanceof THREE.SpotLight) {
          light.target.getWorldPosition(target).applyMatrix4(view).sub(toLight).normalize()
          if (d < 0.45) {
            // The visible reflection of a carried lamp is ahead of its lens.
            toLight.copy(target)
            w *= 0.003
          } else {
            const cosine = -toLight.dot(target) / d
            w *= THREE.MathUtils.smoothstep(cosine, Math.cos(light.angle), 1)
          }
        }
        w /= 1 + d * d
        if (light.distance) w *= 1 - (d / light.distance) ** 2
      } else continue
      w = Math.min(2, w)
      sum.addScaledVector(toLight.normalize(), w)
      weight += w
      tint.r += w * light.color.r
      tint.g += w * light.color.g
      tint.b += w * light.color.b
    }
    const k = initialized ? 1 - Math.exp(-Math.max(0, dt) * (options.reducedMotion ? 5 : 14)) : 1
    if (sum.lengthSq() > 1e-8) direction.value.lerp(sum.normalize(), k).normalize()
    color.value.lerp(tint.multiplyScalar((options.strength ?? 1) / (1 + weight)), k)
    initialized = true
  }
  return {
    attach, bind, update,
    dispose() {
      for (const restore of bound.values()) restore()
      bound.clear()
    },
  }
}
