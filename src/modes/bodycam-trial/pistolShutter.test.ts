import assert from 'node:assert/strict'
import * as THREE from 'three'
import { registerBodycamModule } from './modules/postfx.ts'
import { VIEWMODEL_ROOT } from './modules/singlePistol.ts'

// The optional pass can retire while the same gun continues to draw.
for (const reducedMotion of [false, true]) {
  const camera = new THREE.PerspectiveCamera(), rig = new THREE.Group()
  rig.name = VIEWMODEL_ROOT
  const steel = new THREE.MeshStandardMaterial(), sight = new THREE.MeshBasicMaterial()
  const flash = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending })
  const wall = new THREE.MeshStandardMaterial()
  const box = new THREE.BoxGeometry()
  rig.add(new THREE.Mesh(box, [steel, sight]), new THREE.Mesh(box, steel), new THREE.Mesh(box, flash))
  camera.add(rig, new THREE.Mesh(box, wall))
  registerBodycamModule({
    camera, reducedMotion, scene: new THREE.Scene(), settings: { quality: 'auto' },
    renderer: { extensions: { has: () => false } } as unknown as THREE.WebGLRenderer,
    register(hooks) {
      hooks.onInit()
      for (const m of [steel, sight]) {
        assert.equal(m.blending, reducedMotion ? THREE.NormalBlending : THREE.NoBlending)
        assert.equal(m.opacity, reducedMotion ? 1 : 0)
        assert.ok(!m.transparent && m.depthWrite)
      }
      assert.equal(flash.blending, THREE.AdditiveBlending)
      assert.equal(flash.opacity, 1)
      assert.equal(wall.opacity, 1)
      hooks.dispose()
      for (const m of [steel, sight]) {
        assert.equal(m.blending, THREE.NormalBlending)
        assert.equal(m.opacity, 1)
      }
    },
  })
}
