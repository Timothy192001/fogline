import * as THREE from 'three'
import { meterBeam } from '../asylumMaterials.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { CURTAIN, Drape, curtainCloth, drapeIndex, drapeUv, railSheet, type Walker } from '../wardCurtain.ts'

/** Thin cotton: a light behind it comes through softer and warmer. Direct light
 * arrives here already shadowed, so a body in the way still shows. */
function translucent(source: string) {
  const lit = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );'
  return source.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment
    .replace(lit, /* glsl */ `
      vec3 through = saturate(-dot(geometryNormal, directLight.direction)) * directLight.color;
      reflectedLight.directDiffuse += (irradiance + through * vec3(0.62, 0.47, 0.3)) * BRDF_Lambert(material.diffuseColor);
    `))
}

function hang(iron: THREE.Material, anisotropy: number) {
  const drape = new Drape()
  const map = new THREE.DataTexture(curtainCloth(), 128, 256)
  map.colorSpace = THREE.SRGBColorSpace
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = anisotropy
  map.needsUpdate = true
  const material = new THREE.MeshStandardMaterial({
    name: 'Ward curtain', map, alphaTest: 0.5, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide, roughness: 0.96,
  })
  material.onBeforeCompile = shader => { shader.fragmentShader = translucent(meterBeam(shader.fragmentShader)) }
  material.customProgramCacheKey = () => 'bodycam-ward-curtain'

  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(drape.now, 3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  geometry.setAttribute('uv', new THREE.BufferAttribute(drapeUv(), 2))
  geometry.setIndex(drapeIndex())
  geometry.computeVertexNormals()
  // However far it billows, it stays inside this.
  geometry.boundingSphere = new THREE.Sphere(
    new THREE.Vector3((CURTAIN.from + CURTAIN.to) / 2, CURTAIN.rail / 2, CURTAIN.z), 2.2)
  const cloth = new THREE.Mesh(geometry, material)
  cloth.name = 'Ward curtain'
  cloth.castShadow = cloth.receiveShadow = true

  const sheet = railSheet()
  const bar = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
    bar.setAttribute(name, new THREE.Float32BufferAttribute(sheet[name], size))
  }
  bar.setIndex(sheet.index)
  const rail = new THREE.Mesh(bar, iron)
  rail.name = 'Ward curtain rail'
  rail.castShadow = rail.receiveShadow = true
  for (const mesh of [cloth, rail]) {
    mesh.userData.bodycamNoCollide = true // the HUD's sight line looks past it
    mesh.raycast = () => {} // and bullets go on to the wall behind
  }
  return {
    drape, cloth, rail,
    update() {
      position.needsUpdate = true
      geometry.computeVertexNormals()
    },
    dispose() {
      for (const mesh of [cloth, rail]) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
      }
      material.dispose() // the iron belongs to the asylum
      map.dispose()
    },
  }
}

export function registerBodycamModule({ scene, camera, renderer, reducedMotion, register }: BodycamAPI): void {
  let curtain: ReturnType<typeof hang> | undefined
  const from = new THREE.Vector3(), way = new THREE.Vector3()
  const bodies: Walker[] = []

  register({
    order: 20, // after the zombies and the partner have taken this frame's step
    onUpdate(dt, state: BodycamState) {
      if (!curtain) {
        const hall = scene.children.find(o => o.name === 'Asylum corridor')
        const iron = hall?.children.find(o => o.name === 'Asylum iron') as THREE.Mesh | undefined
        if (!hall || !iron) return
        curtain = hang(iron.material as THREE.Material, Math.min(4, renderer.capabilities.getMaxAnisotropy()))
        hall.add(curtain.cloth, curtain.rail)
      }
      bodies.length = 0
      if (!state.player.down) bodies.push(state.player.position)
      for (const { root, alive } of state.zombies) if (alive) bodies.push(root.position)
      const partner = scene.children.find(o => o.name === 'Flashlight partner')
      if (partner) bodies.push(partner.position)
      curtain.drape.advance(dt, bodies, reducedMotion ? 0 : undefined)
      curtain.update()
    },
    onShot() {
      if (!curtain || reducedMotion) return
      camera.updateWorldMatrix(true, false)
      curtain.drape.shot(camera.getWorldPosition(from).toArray(), camera.getWorldDirection(way).toArray())
    },
    dispose() {
      curtain?.dispose()
      curtain = undefined
    },
  })
}
