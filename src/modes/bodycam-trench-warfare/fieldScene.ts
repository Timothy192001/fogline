// No man's land along the rest of the line: the shell holes beside the bays
// the assault does not cross, the water lying in them, the sod they threw up
// and the smoke still rising from a few. Each field strip of the repeating
// front (field.ts) dresses itself with its own set; the relief itself is
// plain numbers in line.ts.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Quads, flameTexture, smokeTexture } from '../../game/fires.ts'
import { random, type Hole } from './line.ts'
import type { TrenchMaterials } from './trenchMaterials.ts'

/** Pools, sod and smoke for one strip. `height` is the strip's own ground. */
export function dressField(root: THREE.Group, holes: readonly Hole[], height: (x: number, z: number) => number,
  M: TrenchMaterials, lite: boolean, seed: number) {
  const rand = random(seed)
  const resources: THREE.BufferGeometry[] = []
  const pools = holes.filter(h => h.depth > 0.6).map(h => new THREE.PlaneGeometry(h.r * 1.5, h.r * h.stretch * 1.5)
    .rotateX(-Math.PI / 2).translate(h.x, height(h.x, h.z) + 0.27 * h.depth, h.z))
  if (pools.length) {
    const g = mergeGeometries(pools)!
    for (const p of pools) p.dispose()
    resources.push(g)
    const water = new THREE.Mesh(g, M.puddle)
    water.name = 'Flooded shell holes'
    water.renderOrder = 1
    root.add(water)
  }

  // Wet sod and clods round each rim.
  const o = new THREE.Object3D()
  const clods: THREE.Matrix4[] = []
  for (const h of holes) {
    for (let i = 0; i < (lite ? 10 : 30); i++) {
      const a = rand() * 6.28, r = h.r * (0.83 + rand() * 0.55)
      const x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r * h.stretch
      const size = 0.055 + rand() ** 2 * 0.23
      o.position.set(x, height(x, z) - 0.033, z)
      o.scale.set(size, size * 0.73, size * 1.4)
      o.rotation.set(rand(), a, rand())
      o.updateMatrix()
      clods.push(o.matrix.clone())
    }
  }
  const lump = new THREE.IcosahedronGeometry()
  resources.push(lump)
  const sod = new THREE.InstancedMesh(lump, M.bank, clods.length)
  clods.forEach((m, i) => sod.setMatrixAt(i, m))
  sod.name = 'Thrown sod'
  sod.receiveShadow = true
  root.add(sod)

  // A few holes still burn. The smoke shears downwind as it rises and
  // catches the glow of the guns; under the overcast it reads as grey wool.
  const fires = holes.filter((_, i) => i % 6 === 2)
  const count = lite ? 6 : 12
  const smokeMap = smokeTexture(), fireMap = flameTexture()
  const smoke = new Quads(Math.max(1, fires.length * count), smokeMap, false)
  const flames = new Quads(Math.max(1, fires.length * 5), fireMap, true)
  flames.mat.uniforms.uTime = { value: 0 }
  for (const q of [smoke, flames]) {
    q.mesh.raycast = () => {}
    q.mesh.count = 0
    resources.push(q.mesh.geometry)
    root.add(q.mesh)
  }
  const matrix = new THREE.Matrix4()
  const local = new THREE.Vector3()
  return {
    update(time: number, flash: number, eye: THREE.Vector3, fog: THREE.FogExp2 | null) {
      if (fog) {
        for (const q of [smoke, flames]) {
          q.mat.uniforms.fogColor.value.copy(fog.color)
          q.mat.uniforms.fogDensity.value = fog.density
        }
      }
      flames.mat.uniforms.uTime.value = time
      local.copy(eye).sub(root.position)
      let s = 0, f = 0
      for (const h of fires) {
        const x = h.x + h.r * 0.4, z = h.z, y = height(x, z)
        if ((x - local.x) ** 2 + (z - local.z) ** 2 > 70 ** 2) continue
        for (let i = 0; i < count; i++) {
          const t = (time / 10 + i / count) % 1
          const size = 1.4 + t * 6
          const heat = 0.14 * (1 - t) ** 8
          const light = 0.3 + 0.17 * t + flash * 0.2
          matrix.makeScale(size, size, 1).setPosition(x + Math.sin(i + time) * t, y + t * 6, z - 6 * t * t)
          smoke.mesh.setMatrixAt(s, matrix)
          smoke.spin.setX(s, i * 4.3 - 0.25 * time)
          smoke.col.setXYZW(s++, light + heat, light + heat * 0.45, light + heat * 0.15, 0.62 * (1 - t))
        }
        for (let i = 0; i < 5; i++) {
          const k = 0.75 + 0.24 * Math.sin(9 * time + z + i * 4) + 0.17 * Math.sin(i + time * 17)
          matrix.makeScale(0.44 * k, k * 1.32, 1).setPosition(x + 0.09 * Math.sin(i * 4), y + 0.3 * k, z + i * 0.14)
          flames.mesh.setMatrixAt(f, matrix)
          flames.spin.setX(f, 0.24 * Math.sin(i + time * 5))
          flames.col.setXYZW(f++, k, 0.32, 0.061, 0.74)
        }
      }
      smoke.mesh.count = s
      flames.mesh.count = f
      for (const q of [smoke, flames]) q.mesh.instanceMatrix.needsUpdate = q.col.needsUpdate = q.spin.needsUpdate = true
    },
    dispose() {
      sod.dispose()
      for (const g of resources) g.dispose()
      smoke.mat.dispose()
      flames.mat.dispose()
      smokeMap.dispose()
      fireMap.dispose()
    },
  }
}
