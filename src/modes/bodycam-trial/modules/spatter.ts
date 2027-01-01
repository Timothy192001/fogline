import * as THREE from 'three'
import { generator, type Vec } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { SHAPES, bleed, goreAmount, makeRing, makeSoup, mould, spatterBudget, stainSheet, type Landing, type Soup } from '../spatter.ts'
import { firstHit, type Capsule } from '../zombieBrain.ts'
import { BODY } from './zombies.ts'

/** Each stain searches the whole set for the triangles under it. */
const PER_FRAME = 3

const v = new THREE.Vector3(), w = new THREE.Vector3(), axis = new THREE.Vector3()

/** The hall as loose triangles, or nothing until it has loaded. */
function readHall(root: THREE.Object3D): Soup {
  const parts: THREE.BufferGeometry[] = []
  root.updateWorldMatrix(true, true)
  root.traverse(o => {
    const mesh = o as THREE.Mesh
    // The shell and its joinery. Not the lampshades, which are lit from inside.
    if (mesh.isMesh && mesh.receiveShadow) parts.push(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld))
  })
  const corners = new Float32Array(parts.reduce((sum, g) => sum + (g.index?.count ?? g.attributes.position.count) * 3, 0))
  let k = 0
  for (const { index, attributes: { position } } of parts) {
    for (let i = 0; i < (index?.count ?? position.count); i++, k += 3) {
      v.fromBufferAttribute(position, index ? index.getX(i) : i).toArray(corners, k)
    }
  }
  parts.forEach(g => g.dispose())
  return makeSoup(corners)
}

function build(quality: string) {
  const { vertices, sheet: side } = spatterBudget(quality)
  const sheet = stainSheet(side, generator(6143))
  const texture = new THREE.DataTexture(sheet.pixels, sheet.width, sheet.height)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = quality === 'low' ? 1 : 4 // floors are seen at a slant
  texture.needsUpdate = true

  const geometry = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['born', 1]] as const) {
    geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(vertices * size), size).setUsage(THREE.DynamicDrawUsage))
  }
  // In the scene from the start, so no shot waits for a shader.
  geometry.setDrawRange(0, 0)
  const now = { value: 0 }
  const material = new THREE.MeshStandardMaterial({
    map: texture, normalMap: texture, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  })
  material.customProgramCacheKey = () => 'bodycam-spatter'
  material.onBeforeCompile = shader => {
    shader.uniforms.now = now
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float born;\nuniform float now;\nvarying float vAge;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvAge = now - born;')
    // Lit like the wall behind it. Thick blood is nearly black and thin blood
    // is red. It shines while it is wet, and browns and dulls as it dries.
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <common>', '#include <common>\nvarying float vAge;')
      .replace('#include <map_fragment>', /* glsl */ `
        vec4 stain = texture2D(map, vMapUv);
        float crept = 1.0 - exp(-vAge / 3.2);
        float dry = smoothstep(12.0, 75.0, vAge);
        float reached = 1.0 - smoothstep(crept, crept + 0.02, stain.b);
        diffuseColor.rgb = mix(vec3(0.092, 0.0055, 0.004), vec3(0.021, 0.0012, 0.001), smoothstep(0.12, 0.8, stain.a));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.95, 0.9), dry);
        diffuseColor.a = smoothstep(0.03, 0.4, stain.a) * 0.96 * reached;
      `)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.16, 0.62, dry);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        vec2 lean = stain.rg * 2.0 - 1.0;
        normal = normalize(tbn * vec3(lean, sqrt(max(0.05, 1.0 - dot(lean, lean)))));
      `)
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Blood spatter'
  mesh.receiveShadow = true
  mesh.frustumCulled = false // it is scattered down the hall
  mesh.userData.bodycamNoCollide = true // sight lines and bullets look past it
  return { mesh, geometry, material, texture, now, ring: makeRing(vertices) }
}

export function registerBodycamModule({ scene, camera, settings, state, register }: BodycamAPI): void {
  const random = generator(3307)
  const { share } = spatterBudget(settings.quality)
  const skeletons = new WeakMap<THREE.Object3D, Map<string, THREE.Object3D>>()
  let kit: ReturnType<typeof build> | undefined
  let hall: THREE.Object3D | undefined, soup: Soup | undefined
  let falling: (Landing & { due: number })[] = []

  function capsules({ root }: BodycamState['zombies'][number]): Capsule[] {
    let bones = skeletons.get(root)
    if (!bones) {
      const found = bones = new Map<string, THREE.Object3D>()
      root.traverse(o => { if ((o as THREE.Bone).isBone) found.set(o.name, o) })
      skeletons.set(root, bones)
    }
    root.updateWorldMatrix(true, true)
    return BODY.flatMap(([from, to, radius, part]) => {
      const a = bones.get(from), b = bones.get(to)
      if (!a || !b) return []
      a.getWorldPosition(v)
      b.getWorldPosition(w)
      if (part === 'head') w.addScaledVector(axis.subVectors(w, v).normalize(), 0.09)
      return [{ a: v.toArray(), b: w.toArray(), radius, part }]
    })
  }

  function land(landing: Landing) {
    const { geometry, now, ring } = kit!
    const { position, normal, uv } = mould(landing, soup!)
    const count = position.length / 3, slot = ring(count)
    if (!slot) return
    const { position: p, normal: n, uv: t, born } = geometry.attributes as Record<string, THREE.BufferAttribute>
    for (const old of slot.evicted) {
      p.array.fill(0, old.start * 3, (old.start + old.count) * 3)
      p.addUpdateRange(old.start * 3, old.count * 3)
    }
    const column = SHAPES.indexOf(landing.shape)
    for (let i = 0; i < uv.length; i += 2) uv[i] = (uv[i] + column) / SHAPES.length
    p.array.set(position, slot.start * 3)
    n.array.set(normal, slot.start * 3)
    t.array.set(uv, slot.start * 2)
    born.array.fill(now.value, slot.start, slot.start + count)
    for (const attribute of [p, n, t, born]) {
      attribute.addUpdateRange(slot.start * attribute.itemSize, count * attribute.itemSize)
      attribute.needsUpdate = true
    }
    geometry.setDrawRange(0, Math.max(geometry.drawRange.count, slot.start + count))
  }

  register({
    order: 5, // before the zombies answer the shot, while this one's target still stands
    onInit() {
      kit = build(settings.quality)
      scene.add(kit.mesh)
    },
    onShot() {
      const gore = goreAmount(settings.gore)
      if (!soup || !gore) return
      camera.updateWorldMatrix(true, false)
      const from = camera.getWorldPosition(v).toArray() as unknown as Vec
      const way = camera.getWorldDirection(v).toArray() as unknown as Vec
      let best: ReturnType<typeof firstHit> = null, alive = true
      for (const zombie of state.zombies) {
        const hit = zombie.root.visible ? firstHit(from, way, capsules(zombie)) : null
        if (!hit || (best && hit.distance >= best.distance)) continue
        best = hit
        alive = zombie.alive
      }
      if (!best) return
      const { part, distance } = best, through = distance + (part === 'limb' ? 0.12 : 0.28)
      const exit = from.map((k, i) => k + way[i] * through) as [number, number, number]
      // A body on the tiles is thinner than the round's way through it.
      const floor = state.player.position.y
      exit[1] = Math.max(exit[1], floor + 0.03)
      // Nothing is pumping in the dead.
      for (const landing of bleed(exit, way, part, random, share, floor, alive ? gore : 0.55 * gore)) {
        falling.push({ ...landing, due: state.time + landing.delay })
      }
    },
    onUpdate() {
      if (!kit) return
      kit.now.value = state.time
      if (!hall || hall.parent !== scene) {
        // Marks belong to the set they were made on, and go when it does.
        if (hall) kit.geometry.setDrawRange(0, 0)
        hall = scene.getObjectByName('Asylum corridor')
        soup = hall && readHall(hall)
      }
      if (!falling.length || !soup) return
      // A few a frame at most. The rest are only a frame or two behind.
      falling.sort((a, b) => a.due - b.due)
      for (let i = 0; i < PER_FRAME && falling[0]?.due <= state.time; i++) land(falling.shift()!)
    },
    dispose() {
      falling = []
      hall = soup = undefined
      if (!kit) return
      kit.mesh.removeFromParent()
      kit.geometry.dispose()
      kit.material.dispose()
      kit.texture.dispose()
      kit = undefined
    },
  })
}
