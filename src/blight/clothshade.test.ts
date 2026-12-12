// Step 48: cloth shading (node --experimental-strip-types)
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CLOTH, clothOf, clothTier, sheenOf, weaveSets, clothMaterial, applyCloth } from './clothshade.ts'
import { FABRIC_NAMES } from './fabric.ts'

// wool has more and broader sheen than linen: they must look different under the same light
const wool = sheenOf('wool_broadcloth'), linen = sheenOf('linen_undyed')
assert.ok(wool.sheen > linen.sheen * 2, 'wool sheen well above linen')
assert.ok(wool.rough > linen.rough, 'wool sheen broader')
for (const n of FABRIC_NAMES) { const s = sheenOf(n); assert.ok(s.sheen >= 0 && s.sheen <= 1 && s.rough > 0 && s.rough <= 1, n) }
// who wears what
assert.equal(clothOf('watch_spear_1'), 'wool_broadcloth')
assert.equal(clothOf('survivor_farmer'), 'linen_undyed')
assert.equal(clothOf('dead_bloater'), 'wool_felted')
assert.equal(clothOf('anything'), 'linen_undyed')
assert.deepEqual(weaveSets(['watch_spear_1', 'watch_archer_1', 'survivor_farmer']).sort(), ['fab_linen', 'fab_wool'])
// tiers: Low keeps the forge's plain material
assert.equal(clothTier('low'), false)
assert.equal(clothTier('medium'), true)
assert.equal(CLOTH.weave.low, 0)
assert.ok(CLOTH.weave.medium > 0 && CLOTH.weave.medium <= CLOTH.weave.ultra)
assert.ok(CLOTH.fadeNear < CLOTH.fadeFar)

// the material swap: shared per source, keeps the name (grime / hair find mh_outfit by name) and maps
const src = new THREE.MeshStandardMaterial({ name: 'mh_outfit', roughness: 0.8 })
src.map = new THREE.Texture()
const a = clothMaterial(src, 'wool_broadcloth', 'high', null)
assert.ok(a.isMeshPhysicalMaterial)
assert.equal(a.name, 'mh_outfit')
assert.equal(a.map, src.map)
assert.equal(a.roughness, 0.8)
assert.ok(a.sheen > 0)
assert.equal(clothMaterial(src, 'wool_broadcloth', 'high', null), a, 'copies share one material')

const bones = [new THREE.Bone()]
const geo = new THREE.BoxGeometry(0.4, 1.7, 0.3)
const mesh = new THREE.SkinnedMesh(geo, src)
mesh.add(bones[0]); mesh.bind(new THREE.Skeleton(bones))
const skin = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ name: 'mh_skin' }))
const root = new THREE.Group(); root.add(mesh, skin)
assert.equal(applyCloth(root, 'survivor_farmer', 'low'), 0, 'low untouched')
assert.equal(applyCloth(root, 'survivor_farmer', 'medium'), 1)
assert.ok((mesh.material as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial)
assert.equal((skin.material as THREE.Material).name, 'mh_skin')
assert.ok(!(skin.material as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial, 'skin left alone')
assert.equal(applyCloth(root, 'survivor_farmer', 'medium'), 0, 'safe to call again')
console.log('cloth shading tests passed')
