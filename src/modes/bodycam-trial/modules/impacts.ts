import * as THREE from 'three'
import { decayNoise, generator } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import {
  DAMAGE, KINDS, driftPuff, dropChip, impactBudget, kindOf, plough, puffLook, scarSheet, throwChip, throwPuff, throwSpark, writeSpark,
  type Chip, type Puff, type Vec,
} from '../impacts.ts'
import type { BodycamAPI, BodycamState } from '../registry.ts'
import { rayCapsule } from '../zombieBrain.ts'

/** A head or trunk stops the round. It goes on through an arm or a leg. */
const TRUNK = [['neck_01', 'Head', 0.13], ['pelvis', 'spine_03', 0.165]] as const
const RANGE = 30

const v = new THREE.Vector3(), w = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3()
const turn = new THREE.Quaternion(), roll = new THREE.Quaternion(), scale = new THREE.Vector3(), matrix = new THREE.Matrix4()
const NOTHING = new THREE.Matrix4().makeScale(0, 0, 0)

function texture(data: Uint8Array<ArrayBuffer>, width: number, height: number, srgb: boolean) {
  const t = new THREE.DataTexture(data, width, height)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

/** Lumpy, soft-edged and white. The light gives it its colour. */
function dustTexture(side = 64) {
  const pixels = decayNoise(side)
  for (let i = 0; i < side * side; i++) {
    const r = Math.hypot(2 * (i % side + 0.5) / side - 1, 2 * (Math.floor(i / side) + 0.5) / side - 1)
    const lumps = 0.35 + 0.65 * pixels[i * 4] / 255
    pixels.fill(255, i * 4, i * 4 + 3)
    pixels[i * 4 + 3] = 255 * lumps * Math.max(0, 1 - r) ** 1.3
  }
  return texture(pixels, side, side, false)
}

function makeSparks(count: number) {
  // Two overlapping bursts at the pistol's 150 ms cadence. Keep their
  // randomness separate so an iron hit never changes the next scar.
  const random = generator(715)
  const sparks: ReturnType<typeof throwSpark>[] = []
  const points = new Float32Array(count * 2 * 6), colors = new Float32Array(points.length)
  const position = new THREE.BufferAttribute(points, 3).setUsage(THREE.DynamicDrawUsage)
  const color = new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage)
  const geometry = new THREE.BufferGeometry().setAttribute('position', position).setAttribute('color', color)
  const material = new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  })
  const lines = new THREE.LineSegments(geometry, material)
  lines.name = 'Iron sparks'
  lines.frustumCulled = false
  geometry.setDrawRange(0, 0)
  // Warm the shader with the other impact pools, then skip idle draws.
  lines.onAfterRender = () => { if (!geometry.drawRange.count) lines.visible = false }

  return {
    lines,
    burst(at: Vec, normal: Vec, way: Vec, floor: number) {
      const amount = Math.ceil(count * (0.6 + 0.4 * random()))
      for (let i = 0; i < amount && sparks.length < 2 * count; i++) sparks.push(throwSpark(at, normal, way, floor, random))
    },
    update(dt: number) {
      if (!sparks.length) return
      let live = 0
      for (const s of sparks) {
        if (writeSpark(s, dt, points, colors, live * 6)) sparks[live++] = s
      }
      sparks.length = live
      geometry.setDrawRange(0, live * 2)
      lines.visible = live > 0
      position.needsUpdate = color.needsUpdate = true
    },
    clear() {
      sparks.length = 0
      geometry.setDrawRange(0, 0)
      lines.visible = false
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}

function build(quality: string, reducedMotion: boolean) {
  const budget = impactBudget(quality)
  const sheet = scarSheet(quality === 'low' ? 64 : 128)
  const maps = [texture(sheet.color, sheet.width, sheet.height, true), texture(sheet.normal, sheet.width, sheet.height, false), dustTexture()]

  // Everything here is lit by the scene, so a hole is as dark as the wall
  // around it and dust only shows where a beam or the muzzle finds it.
  const scarMaterial = new THREE.MeshStandardMaterial({
    map: maps[0], normalMap: maps[1], roughness: 0.93, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  scarMaterial.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float column;')
      .replace('#include <uv_vertex>', /* glsl */ `
        #include <uv_vertex>
        vMapUv.x = vNormalMapUv.x = (uv.x + column) / ${KINDS.length}.0;
      `)
    shader.fragmentShader = meterBeam(shader.fragmentShader)
  }
  const puffMaterial = new THREE.MeshLambertMaterial({ map: maps[2], transparent: true, depthWrite: false })
  puffMaterial.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float fade;\nvarying float vFade;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFade = fade;')
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vFade;')
  }
  const chipMaterial = new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true })
  chipMaterial.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }

  const group = new THREE.Group()
  group.name = 'Bullet impacts'
  group.userData.bodycamNoCollide = true // the HUD's sight line looks past them
  const sparks = reducedMotion ? undefined : makeSparks(12 * budget.share)
  if (sparks) group.add(sparks.lines)
  function pool(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, count: number, extra?: string) {
    const mesh = new THREE.InstancedMesh(geometry, material, count)
    mesh.name = name
    mesh.receiveShadow = true
    mesh.frustumCulled = false // the pieces are scattered down the hall
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, NOTHING)
      mesh.setColorAt(i, new THREE.Color(1, 1, 1))
    }
    if (extra) geometry.setAttribute(extra, new THREE.InstancedBufferAttribute(new Float32Array(count), 1))
    // Drawn empty from the first frame, so no shot waits for a shader.
    mesh.count = 0
    group.add(mesh)
    return mesh
  }
  const scars = pool('Bullet scars', new THREE.PlaneGeometry(), scarMaterial, budget.scars, 'column')
  const puffs = pool('Impact dust', new THREE.PlaneGeometry(), puffMaterial, budget.puffs, 'fade')
  const chips = pool('Impact debris', new THREE.TetrahedronGeometry(0.6), chipMaterial, budget.chips)
  return {
    budget, group, scars, puffs, chips, sparks,
    dispose() {
      group.removeFromParent()
      sparks?.dispose()
      for (const mesh of [scars, puffs, chips]) {
        mesh.geometry.dispose()
        ;(mesh.material as THREE.Material).dispose()
        mesh.dispose()
      }
      maps.forEach(map => map.dispose())
    },
  }
}

export function registerBodycamModule({ scene, camera, settings, state, register, reducedMotion }: BodycamAPI): void {
  const random = generator(9019)
  const ray = new THREE.Raycaster()
  const color = new THREE.Color()
  const puffs: (Puff | undefined)[] = [], chips: { chip: Chip; floor: number }[] = []
  let kit: ReturnType<typeof build> | undefined
  let nextScar = 0, nextPuff = 0, nextChip = 0
  let moving = false
  /** The set the marks were made on. They go when it does. */
  let marked: THREE.Object3D | undefined

  function solids() {
    const found: THREE.Mesh[] = []
    const people = new Set(state.zombies.map(z => z.root))
    const collect = (node: THREE.Object3D) => {
      if (!node.visible || node === camera || node.userData.bodycamNoCollide || people.has(node)) return
      const mesh = node as THREE.Mesh
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return
      if (mesh.isMesh) {
        const { transparent, depthWrite } = [mesh.material].flat()[0]
        if (!transparent && depthWrite) found.push(mesh)
      }
      node.children.forEach(collect)
    }
    collect(scene)
    return found
  }

  /** Distance to the nearest living trunk in the way. */
  function flesh(from: THREE.Vector3, way: THREE.Vector3, { zombies }: BodycamState) {
    let nearest = Infinity
    for (const { root, alive } of zombies) {
      if (!alive || !root.visible) continue
      root.updateWorldMatrix(true, true)
      for (const [a, b, radius] of TRUNK) {
        const start = root.getObjectByName(a), end = root.getObjectByName(b)
        if (!start || !end) continue
        start.getWorldPosition(v)
        end.getWorldPosition(w)
        if (b === 'Head') w.addScaledVector(x.subVectors(w, v).normalize(), 0.09)
        const at = rayCapsule(from.toArray(), way.toArray(), { a: v.toArray(), b: w.toArray(), radius, part: 'torso' })
        if (at !== null) nearest = Math.min(nearest, at)
      }
    }
    return nearest
  }

  /** Largest size whose corners all lie on the face that was hit, so a scar
   * never hangs over the edge of a door frame. Zero on a rail or a pipe. */
  function fit(mesh: THREE.Object3D, at: THREE.Vector3, wide: number, high: number) {
    ray.near = 0
    ray.far = 0.06
    v.copy(z).negate()
    for (const k of [1, 0.6, 0.33]) {
      const flush = [-1, 1].every(i => [-1, 1].every(j => {
        w.copy(at).addScaledVector(z, 0.03).addScaledVector(x, i * k * wide * 0.4).addScaledVector(y, j * k * high * 0.4)
        ray.set(w, v)
        const hit = ray.intersectObject(mesh, false)[0]
        return hit && Math.abs(hit.distance - 0.03) < 0.006
      }))
      if (flush) return k
    }
    return 0
  }

  function strike(hit: THREE.Intersection, way: THREE.Vector3, floor: number) {
    const { budget, scars, puffs: dust, chips: debris, sparks } = kit!
    const kind = kindOf(hit.object.name), damage = DAMAGE[kind]
    z.copy(hit.face!.normal).transformDirection(hit.object.matrixWorld)
    if (z.dot(way) > 0) z.negate()
    const at = hit.point, facing = z.dot(way)

    // The long axis follows the shot, or a splintered plank's grain.
    x.copy(way).addScaledVector(z, -facing)
    if (kind === 'wood') x.set(0, Math.abs(z.y) > 0.7 ? 0 : 1, Math.abs(z.y) > 0.7 ? 1 : 0).addScaledVector(z, -x.dot(z))
    else if (x.length() < 0.35) x.set(random() - 0.5, random() - 0.5, random() - 0.5).addScaledVector(z, -x.dot(z))
    if (x.lengthSq() < 1e-6) x.set(z.y, z.z, z.x).cross(z)
    x.normalize()
    y.crossVectors(z, x)
    const size = damage.scar * (0.8 + 0.4 * random()), long = kind === 'wood' ? 1 : plough(facing)
    const k = fit(hit.object, at, size * long, size)
    if (k) {
      matrix.makeBasis(x, y, z).scale(scale.set(size * long * k, size * k, 1)).setPosition(v.copy(at).addScaledVector(z, 0.0015))
      const i = nextScar++ % budget.scars
      scars.setMatrixAt(i, matrix)
      scars.setColorAt(i, color.setScalar(0.8 + 0.2 * random()))
      scars.geometry.attributes.column.setX(i, KINDS.indexOf(kind))
      scars.count = Math.min(nextScar, budget.scars)
      scars.instanceMatrix.needsUpdate = scars.instanceColor!.needsUpdate = true
      scars.geometry.attributes.column.needsUpdate = true
    }

    const from = at.toArray() as Vec, out = z.toArray() as Vec, going = way.toArray() as Vec
    if (kind === 'iron') sparks?.burst(from, out, going, floor)
    for (let n = Math.ceil(damage.puffs * budget.share); n > 0; n--) {
      const i = nextPuff++ % budget.puffs
      puffs[i] = throwPuff(from, out, going, kind, random)
      dust.setColorAt(i, color.setRGB(...damage.dust))
    }
    for (let n = Math.ceil(damage.chips * budget.share); n > 0; n--) {
      const i = nextChip++ % budget.chips
      chips[i] = { chip: throwChip(from, out, going, kind, random), floor }
      debris.setColorAt(i, color.setRGB(...damage.chip).multiplyScalar(0.6 + 0.6 * random()))
    }
    dust.count = Math.min(nextPuff, budget.puffs)
    debris.count = Math.min(nextChip, budget.chips)
    dust.instanceColor!.needsUpdate = debris.instanceColor!.needsUpdate = true
    moving = true
  }

  function clear() {
    if (!kit) return
    kit.scars.count = kit.puffs.count = kit.chips.count = 0
    kit.sparks?.clear()
    nextScar = nextPuff = nextChip = 0
    puffs.length = chips.length = 0
    marked = undefined
    moving = false
  }

  register({
    order: 5, // before the zombies react, while one this shot kills still stands in its way
    onInit() {
      kit = build(settings.quality, reducedMotion)
      scene.add(kit.group)
    },
    onShot(now) {
      camera.updateWorldMatrix(true, false)
      const from = camera.getWorldPosition(new THREE.Vector3()), way = camera.getWorldDirection(new THREE.Vector3())
      ray.set(from, way)
      ray.near = 0
      ray.far = Math.min(RANGE, flesh(from, way, now))
      const hit = ray.intersectObjects(solids(), false).find(h => h.face)
      if (!hit) return
      let set = hit.object
      while (set.parent && set.parent !== scene) set = set.parent
      marked = set
      strike(hit, way, now.player.position.y)
    },
    onUpdate(dt) {
      if (!kit) return
      if (marked && (!marked.visible || marked.parent !== scene)) clear()
      kit.sparks?.update(dt)
      if (!moving) return
      moving = false
      const { puffs: dust, chips: debris } = kit
      const fade = dust.geometry.attributes.fade
      camera.getWorldQuaternion(turn)
      camera.getWorldPosition(w)
      puffs.forEach((p, i) => {
        if (!p) return
        if (!driftPuff(p, dt)) {
          puffs[i] = undefined
          dust.setMatrixAt(i, NOTHING)
          return
        }
        moving = true
        const { size, alpha } = puffLook(p)
        v.set(p.x, p.y, p.z)
        // Thin it out against the lens instead of filling the frame.
        fade.setX(i, alpha * THREE.MathUtils.smoothstep(v.distanceTo(w), 0.25, 0.9))
        roll.setFromAxisAngle(z.set(0, 0, 1), p.spin).premultiply(turn)
        dust.setMatrixAt(i, matrix.compose(v, roll, scale.setScalar(size)))
      })
      chips.forEach(({ chip, floor }, i) => {
        if (chip.resting) return
        dropChip(chip, dt, floor)
        moving = true
        roll.setFromAxisAngle(z.set(Math.sin(i), Math.cos(i), 0.5).normalize(), chip.angle)
        debris.setMatrixAt(i, matrix.compose(v.set(chip.x, chip.y, chip.z), roll, scale.set(chip.size, chip.size * 0.45, chip.size * 0.8)))
      })
      dust.instanceMatrix.needsUpdate = debris.instanceMatrix.needsUpdate = fade.needsUpdate = true
    },
    dispose() {
      clear()
      kit?.dispose()
      kit = undefined
    },
  })
}
