import * as THREE from 'three'
import { LIMB_SMEAR, limbPixels, motionFragment, motionVertex } from './limbSmear.ts'
import { shutterScale } from './postfx.ts'

interface Part {
  mesh: THREE.SkinnedMesh
  /** The same shape, drawn with the motion shader. */
  copy: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  was: THREE.DataTexture
}
interface Mover { parts: Part[]; bones: THREE.Bone[]; now: Float32Array; was: Float32Array; seen: boolean }

/** Where every body moved during the exposure, for the shutter pass to read. */
export class LimbSmear {
  private readonly target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
  })
  private readonly blank = new THREE.DataTexture(new Uint8Array(4), 1, 1)
  private readonly movers = new Map<THREE.Object3D, Mover>()
  private readonly scene = new THREE.Scene()
  private readonly eye = new THREE.Vector3()
  private readonly shared = {
    exposed: { value: 0 }, clip: { value: new THREE.Vector2() }, texel: { value: new THREE.Vector2() },
    tDepth: { value: null as THREE.Texture | null },
  }
  /** Black where nothing moved. */
  readonly motion: { value: THREE.Texture }

  constructor(depth: THREE.Texture) {
    this.shared.tDepth.value = depth
    this.scene.background = new THREE.Color(0)
    this.scene.matrixWorldAutoUpdate = false
    this.blank.needsUpdate = true
    this.motion = { value: this.blank }
  }

  private meet(root: THREE.Object3D): Mover | null {
    const parts: Part[] = []
    root.traverse(o => {
      const mesh = o as THREE.SkinnedMesh
      if (!mesh.isSkinnedMesh) return
      if (!mesh.skeleton.boneTexture) mesh.skeleton.computeBoneTexture() // not drawn yet
      const { boneTexture, boneMatrices } = mesh.skeleton
      if (!boneTexture) return
      const { width, height } = boneTexture.image
      const was = new THREE.DataTexture(boneMatrices.slice(), width, height, THREE.RGBAFormat, THREE.FloatType)
      const copy = new THREE.Mesh(mesh.geometry, new THREE.ShaderMaterial({
        vertexShader: motionVertex, fragmentShader: motionFragment, side: THREE.DoubleSide,
        blending: THREE.NoBlending, toneMapped: false,
        uniforms: {
          ...this.shared, bonesNow: { value: boneTexture }, bonesWas: { value: was }, bind: { value: mesh.bindMatrix },
        },
      }))
      copy.frustumCulled = copy.matrixAutoUpdate = false
      this.scene.add(copy)
      parts.push({ mesh, copy, was })
    })
    if (!parts.length) return null
    const { bones } = parts[0].mesh.skeleton
    const mover = { parts, bones, now: new Float32Array(bones.length * 3), was: new Float32Array(bones.length * 3), seen: false }
    this.movers.set(root, mover)
    return mover
  }

  /** Call once for each picture, after the scene is drawn. Returns whether any
   * body moved enough to show. Leaves its own render target bound if so. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, roots: Iterable<THREE.Object3D>,
    dt: number, width: number, height: number): boolean {
    const { movers, shared, eye, target } = this
    eye.setFromMatrixPosition(camera.matrixWorld)
    let moving = false
    for (const mover of movers.values()) for (const { copy } of mover.parts) copy.visible = false
    for (const root of roots) {
      let mover = movers.get(root)
      if (!root.visible) {
        if (mover) mover.seen = false
        continue
      }
      // Draw a new one straight away, so its first step does not wait for a shader.
      if (!mover) moving = (mover = this.meet(root) ?? undefined) !== undefined || moving
      if (!mover) continue
      mover.bones.forEach(({ matrixWorld: { elements } }, i) => mover.now.set([elements[12], elements[13], elements[14]], i * 3))
      const path = mover.seen ? limbPixels(mover.now, mover.was, eye.toArray(), dt, height, camera.fov) : 0
      for (const { mesh, copy, was } of mover.parts) {
        copy.visible = mesh.visible
        copy.geometry = mesh.geometry
        // Without a path it still hides what is behind it.
        if (!path) (was.image.data as unknown as Float32Array).set(mesh.skeleton.boneMatrices)
        was.needsUpdate = true
      }
      if (path) moving = true
    }
    if (moving) {
      shared.exposed.value = shutterScale(dt)
      shared.clip.value.set(camera.near, camera.far)
      const w = Math.max(1, Math.round(width * LIMB_SMEAR.scale)), h = Math.max(1, Math.round(height * LIMB_SMEAR.scale))
      shared.texel.value.set(1 / w, 1 / h)
      target.setSize(w, h)
      renderer.setRenderTarget(target)
      renderer.render(this.scene, camera)
    }
    for (const mover of movers.values()) {
      for (const { mesh, was } of mover.parts) (was.image.data as unknown as Float32Array).set(mesh.skeleton.boneMatrices)
      mover.was.set(mover.now)
    }
    for (const root of roots) if (root.visible && movers.has(root)) movers.get(root)!.seen = true
    this.motion.value = moving ? target.texture : this.blank
    return moving
  }

  dispose(): void {
    for (const { parts } of this.movers.values()) {
      for (const { copy, was } of parts) {
        copy.material.dispose()
        was.dispose()
      }
    }
    this.movers.clear()
    this.scene.clear()
    this.target.dispose()
    this.blank.dispose()
  }
}
