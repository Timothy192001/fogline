import * as THREE from 'three'
import {
  contactFor, contactShade, sewingColour, sewingHead, sewingNormal, sewingVertexBody, sewingVertexHead,
} from '../gloveSewing.ts'
import { GRIP } from '../weaponAnim.ts'
import { VIEWMODEL_GRIP, VIEWMODEL_ROOT } from './singlePistol.ts'

// The trench game wears the same gloves, dyed. Dress this trial's own copy of
// the materials instead of the shared ones.
interface GloveHost {
  camera: THREE.PerspectiveCamera
  register(hooks: { order: number; onInit(): void; onBeforeRender(): void; dispose(): void }): void
}

function after(source: string, chunk: string, code: string) {
  if (!source.includes(chunk)) throw new Error(`The glove shader has no ${chunk}`)
  return source.replace(chunk, `${chunk}\n${code}`)
}
function before(source: string, chunk: string, code: string) {
  if (!source.includes(chunk)) throw new Error(`The glove shader has no ${chunk}`)
  return source.replace(chunk, `${code}\n${chunk}`)
}

export function registerBodycamModule(api: GloveHost): void {
  const { camera } = api
  const gunFromView = { value: new THREE.Matrix4() }
  const undo: (() => void)[] = []
  let gun: THREE.Object3D | undefined

  function dress(material: THREE.Material, sewn: boolean) {
    const compile = material.onBeforeCompile, key = material.customProgramCacheKey
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer)
      shader.uniforms.gunFromView = gunFromView
      let { vertexShader: v, fragmentShader: f } = shader
      f = after(f, '#include <common>', contactFor(GRIP.angle))
      f = after(f, '#include <aomap_fragment>', contactShade)
      if (sewn) {
        v = after(v, '#include <common>', sewingVertexHead)
        v = after(v, '#include <begin_vertex>', sewingVertexBody)
        f = after(f, '#include <common>', sewingHead)
        // The cloth's own colour and slope follow the chunks before these.
        f = before(f, '#include <color_fragment>', sewingColour)
        f = before(f, '#include <clearcoat_normal_fragment_begin>', sewingNormal)
      }
      shader.vertexShader = v
      shader.fragmentShader = f
    }
    material.customProgramCacheKey = () => `${key.call(material)}|${sewn ? 'sewn' : 'held'}`
    material.needsUpdate = true
    undo.push(() => {
      material.onBeforeCompile = compile
      material.customProgramCacheKey = key
      material.needsUpdate = true
    })
  }

  api.register({
    order: 32, // the viewmodel is built at 30, before anything is drawn
    onInit() {
      const rig = camera.children.find(o => o.name === VIEWMODEL_ROOT)
      const grip = rig?.getObjectByName(VIEWMODEL_GRIP)
      gun = grip?.getObjectByName('Pistol')
      if (!rig || !grip || !gun) return
      const cloth = new Map<THREE.Material, boolean>()
      const collect = (root?: THREE.Object3D) => root?.traverse(o => {
        const { material, geometry } = o as THREE.Mesh
        if (!(material instanceof THREE.MeshStandardMaterial)) return
        // Only the knitted parts carry fingers.
        const uv = geometry.getAttribute('uv')
        let sewn = false
        for (let i = 0; uv && i < uv.count && !sewn; i++) sewn = uv.getY(i) > 500
        cloth.set(material, cloth.get(material) || sewn)
      })
      collect(grip.getObjectByName('Left glove'))
      collect(grip.getObjectByName('Right glove'))
      for (const o of rig.children) if (o.name === 'sleeve') collect(o)
      for (const [material, sewn] of cloth) dress(material, sewn)
    },
    onBeforeRender() {
      if (!gun) return
      // Both hang off the camera, so its own motion cancels out.
      gun.updateWorldMatrix(true, false)
      gunFromView.value.copy(gun.matrixWorld).invert().multiply(camera.matrixWorld)
    },
    dispose() {
      gun = undefined
      for (const restore of undo.splice(0)) restore()
    },
  })
}
