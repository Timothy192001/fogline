import * as THREE from 'three'
import { meterBeam } from '../asylumMaterials.ts'
import { STRANDS, Sleeve, Strand, WIRING, boxSheet, type Walker } from '../ceilingWiring.ts'
import type { BodycamAPI } from '../registry.ts'

/** The wearer's strands keep clear of the lens, hooks and all. */
const WEARER = { radius: 0.36, tall: 1.9 }, OTHERS = { radius: 0.23, tall: 1.74 }

function hang(iron: THREE.Material) {
  const strands = STRANDS.map((layout, i) => new Strand(layout, i))
  const sleeves = strands.map((strand, i) => new Sleeve(strand, 71 + 13 * i))
  const count = sleeves.reduce((sum, s) => sum + s.vertices, 0)
  const position = new THREE.BufferAttribute(new Float32Array(3 * count), 3).setUsage(THREE.DynamicDrawUsage)
  const normal = new THREE.BufferAttribute(new Float32Array(3 * count), 3).setUsage(THREE.DynamicDrawUsage)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', position)
  geometry.setAttribute('normal', normal)
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(sleeves.flatMap(s => s.colors), 3))
  const index: number[] = []
  let first = 0
  for (const sleeve of sleeves) {
    index.push(...sleeve.index(first))
    first += sleeve.vertices
  }
  geometry.setIndex(index)
  // However far they swing, they stay inside this.
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.6, 3, -2.95), 2.6)
  const material = new THREE.MeshStandardMaterial({ name: 'Ceiling wiring', vertexColors: true, roughness: 0.58 })
  material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
  material.customProgramCacheKey = () => 'bodycam-ceiling-wiring'
  const wires = new THREE.Mesh(geometry, material)
  wires.name = 'Ceiling wiring'

  const sheet = boxSheet(), fixed = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
    fixed.setAttribute(name, new THREE.Float32BufferAttribute(sheet[name], size))
  }
  fixed.setIndex(sheet.index)
  const box = new THREE.Mesh(fixed, iron)
  box.name = 'Ceiling wiring box'
  for (const mesh of [wires, box]) {
    mesh.castShadow = mesh.receiveShadow = true
    mesh.userData.bodycamNoCollide = true // the HUD's sight line looks past it
  }

  function update() {
    let at = 0
    for (const sleeve of sleeves) {
      sleeve.write(position.array as Float32Array, normal.array as Float32Array, at)
      at += sleeve.vertices
    }
    position.needsUpdate = normal.needsUpdate = true
  }
  update()
  return {
    strands, wires, box, update,
    dispose() {
      for (const mesh of [wires, box]) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
      }
      material.dispose() // the iron belongs to the asylum
    },
  }
}

export function registerBodycamModule({ scene, camera, reducedMotion, register }: BodycamAPI): void {
  let wiring: ReturnType<typeof hang> | undefined
  let partner: THREE.Object3D | undefined
  const from = new THREE.Vector3(), way = new THREE.Vector3()
  const walkers: Walker[] = []

  register({
    order: 20, // after the zombies and the partner have taken this frame's step
    onUpdate(dt, { player, zombies }) {
      if (!wiring) {
        const hall = scene.children.find(o => o.name === 'Asylum corridor')
        const iron = hall?.children.find(o => o.name === 'Asylum iron') as THREE.Mesh | undefined
        if (!hall || !iron) return
        wiring = hang(iron.material as THREE.Material)
        hall.add(wiring.wires, wiring.box)
      }
      const stand = ({ x, z }: THREE.Vector3, body: typeof OTHERS) => walkers.push({ x, z, ...body })
      walkers.length = 0
      if (!player.down) stand(player.position, WEARER)
      for (const { root, alive } of zombies) if (alive) stand(root.position, OTHERS)
      if (partner?.parent !== scene) partner = scene.children.find(o => o.name === 'Flashlight partner')
      if (partner) stand(partner.position, OTHERS)
      for (const strand of wiring.strands) strand.advance(dt, walkers, reducedMotion ? 0 : WIRING.draught)
      wiring.update()
    },
    onShot() {
      if (!wiring || reducedMotion) return
      camera.updateWorldMatrix(true, false)
      const eye = camera.getWorldPosition(from).toArray(), aim = camera.getWorldDirection(way).toArray()
      for (const strand of wiring.strands) strand.shot(eye, aim)
    },
    dispose() {
      wiring?.dispose()
      wiring = partner = undefined
    },
  })
}
