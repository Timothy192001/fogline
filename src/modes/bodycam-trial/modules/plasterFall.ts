import * as THREE from 'three'
import { decayNoise } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import { dropPlaster, type Powder } from '../plasterFall.ts'
import type { BodycamAPI } from '../registry.ts'
import { wardAttachment } from '../wardGenerator.ts'

/** Chalky and dead matt, with damp grime in patches larger than one piece. */
function chalk(grit: THREE.Texture) {
  const material = new THREE.MeshStandardMaterial({
    name: 'Fallen plaster', vertexColors: true, roughness: 0.96, bumpMap: grit, bumpScale: 0.9,
  })
  material.customProgramCacheKey = () => 'bodycam-fallen-plaster'
  material.onBeforeCompile = shader => {
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        vec3 soil = texture2D(bumpMap, vBumpMapUv * 0.31).rgb;
        diffuseColor.rgb *= 0.55 + 0.55 * soil.g + 0.25 * texture2D(bumpMap, vBumpMapUv).b;
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.55, 0.46, 0.36), smoothstep(0.5, 0.85, soil.r));
      `)
  }
  return material
}

/** Pale dust over the tiles, thin and broken by the same noise. Drawn before
 * the other floor marks, so blood lands on top of it. */
function dusting(patches: readonly Powder[], grit: THREE.Texture) {
  const position: number[] = [], local: number[] = [], index: number[] = []
  for (const { x, z, radius, turn } of patches) {
    const first = position.length / 3, c = radius * Math.cos(turn), s = radius * Math.sin(turn)
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      position.push(x + u * c - v * s, 0.0025, z + u * s + v * c)
      local.push(u, v)
    }
    index.push(first, first + 2, first + 1, first, first + 3, first + 2)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => i % 3 === 1 ? 1 : 0), 3))
  geometry.setAttribute('local', new THREE.Float32BufferAttribute(local, 2))
  geometry.setIndex(index)
  const material = new THREE.MeshStandardMaterial({
    name: 'Plaster dust', color: new THREE.Color().setRGB(0.2, 0.182, 0.148), roughness: 1,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  })
  material.customProgramCacheKey = () => 'bodycam-plaster-dust'
  material.onBeforeCompile = shader => {
    shader.uniforms.grit = { value: grit }
    shader.vertexShader = 'attribute vec2 local; varying vec2 vLocal; varying vec2 vTiles;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = local; vTiles = position.xz;')
    shader.fragmentShader = 'uniform sampler2D grit; varying vec2 vLocal; varying vec2 vTiles;\n' + meterBeam(shader.fragmentShader)
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        float drift = 0.5 * texture2D(grit, vTiles * 0.55).g + 0.3 * texture2D(grit, vTiles * 1.9).r
          + 0.2 * texture2D(grit, vTiles * 6.0).b;
        float settled = 1.0 - smoothstep(0.1, 1.0, length(vLocal));
        diffuseColor.a = 0.75 * settled * smoothstep(0.3, 0.72, drift + 0.25 * settled);
      `)
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Plaster dust'
  mesh.receiveShadow = true
  mesh.renderOrder = -2 // and under the contact shadows
  mesh.userData.bodycamNoCollide = true
  mesh.raycast = () => {}
  return mesh
}

export function registerBodycamModule({ scene, settings, register }: BodycamAPI): void {
  const attach = wardAttachment((hall: THREE.Object3D) => {
    const side = 256, pixels = decayNoise(side)
    const data = dropPlaster(pixels, settings.quality)
    const grit = new THREE.DataTexture(pixels, side, side)
    grit.wrapS = grit.wrapT = THREE.RepeatWrapping
    grit.repeat.setScalar(2.6)
    grit.magFilter = THREE.LinearFilter
    grit.minFilter = THREE.LinearMipmapLinearFilter
    grit.generateMipmaps = grit.needsUpdate = true

    const geometry = new THREE.BufferGeometry()
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]] as const) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(data[name], size))
    }
    geometry.setIndex(data.index)
    const mesh = new THREE.Mesh(geometry, chalk(grit))
    mesh.name = 'Fallen plaster'
    mesh.castShadow = mesh.receiveShadow = true
    // Bullets, sight lines and boots all go by the floor beneath it.
    mesh.userData.bodycamNoCollide = true
    mesh.raycast = () => {}
    const dust = dusting(data.powder, grit)
    hall.add(mesh, dust)
    return () => {
      for (const part of [mesh, dust]) {
        part.removeFromParent()
        part.geometry.dispose()
        part.material.dispose()
      }
      grit.dispose()
    }
  })
  const sync = () => attach(scene.children)
  register({
    onInit() {
      scene.addEventListener('childadded', sync)
      scene.addEventListener('childremoved', sync)
      sync()
    },
    dispose() {
      scene.removeEventListener('childadded', sync)
      scene.removeEventListener('childremoved', sync)
      attach([])
    },
  })
}
