// Moon shadows (Step 18). High/Ultra: cascaded shadow maps (three's CSM addon, 3-4 cascades), so the near ground
// gets sharp shadows and the far field still has some. Medium: the stage's single shadow map that follows the player.
// Low: no shadow maps; characters get a soft blob under their feet.
// CSM replaces the stage moon with one directional light per cascade, so every lit material in the world must be
// set up (`setup(root)`); the moon's colour and its dimming under cloud are copied to the cascades every frame.
import * as THREE from 'three'
import { CSM } from 'three/examples/jsm/csm/CSM.js'
import type { TierDef } from './tiers.ts'
import type { Tracker } from './memory.ts'

export const SHADOWS = {
  /** How far the cascades reach (m) and how they split (CSM 'practical' mixes even and log splits). */
  far: { high: 90, ultra: 140 } as Record<string, number>,
  /** Depth bias and normal bias for the moon: no acne on walls, no "peter-panning" gap under feet. */
  bias: -0.00025,
  normalBias: 0.035,
  /** Medium single map: the box (m) around the player and its bias. */
  single: { half: 26, bias: -0.0004, normalBias: 0.03 },
  /** Filter: PCF soft on Medium/High; Ultra uses PCF with a wider kernel. */
  ultraRadius: 2.5,
  /** Low tier blob shadow: radius (m) and darkness. */
  blob: { radius: 0.45, opacity: 0.55 },
  /** Realism Stage 1: Medium keeps its moon shadow map and adds a fainter contact disc under the feet, the cheap
   *  stand-in for the ambient occlusion High gets (feet stop floating in torch light, where there is no moon shadow). */
  contact: { radius: 0.36, opacity: 0.32 },
}

export type ShadowMode = 'csm' | 'single' | 'blob'
export function shadowMode(t: TierDef): ShadowMode {
  return t.shadowMap === 0 ? 'blob' : t.cascades > 1 ? 'csm' : 'single'
}

export class Shadows {
  readonly mode: ShadowMode
  csm: CSM | null = null
  private sun: THREE.DirectionalLight
  private blobTex: THREE.Texture | null = null
  private blobGeo: THREE.PlaneGeometry | null = null
  private blobMat: THREE.MeshBasicMaterial | null = null
  private oldBias: [number, number]
  private done = new WeakSet<THREE.Material>()

  constructor(t: Tracker, stage: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; sun: THREE.DirectionalLight }, tier: TierDef, tierName: string) {
    this.mode = shadowMode(tier)
    this.sun = stage.sun
    this.oldBias = [stage.sun.shadow.bias, stage.sun.shadow.normalBias]
    const r = stage.renderer
    r.shadowMap.type = tierName === 'ultra' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap
    r.shadowMap.needsUpdate = true
    if (this.mode === 'csm') {
      const dir = stage.sun.position.clone().sub(stage.sun.target.position).normalize().negate()
      this.csm = new CSM({
        camera: stage.camera, parent: stage.scene, cascades: tier.cascades, maxFar: SHADOWS.far[tierName] ?? 90,
        mode: 'practical', shadowMapSize: tier.shadowMap, lightDirection: dir, lightIntensity: stage.sun.intensity,
        lightNear: 1, lightFar: 400, lightMargin: 60,
      })
      // three r170's CSM chunk calls getPointShadow without the newer shadowIntensity argument: fix the call
      THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
        /pointLightShadow\.shadowMapSize, pointLightShadow\.shadowBias/g, 'pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias')
      for (const l of this.csm.lights) {
        l.shadow.bias = SHADOWS.bias
        l.shadow.normalBias = SHADOWS.normalBias
        l.shadow.radius = SHADOWS.ultraRadius
      }
      // the stage moon stops lighting (its colour and strength are copied to the cascades each frame)
      stage.sun.visible = false
    } else if (this.mode === 'single') {
      stage.sun.shadow.bias = SHADOWS.single.bias
      stage.sun.shadow.normalBias = SHADOWS.single.normalBias
      const c = stage.sun.shadow.camera
      c.left = c.bottom = -SHADOWS.single.half; c.right = c.top = SHADOWS.single.half
      c.updateProjectionMatrix()
    }
    if (this.mode !== 'csm') {
      const c = document.createElement('canvas')
      c.width = c.height = 64
      const g = c.getContext('2d')!
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
      this.blobTex = t.track(new THREE.CanvasTexture(c))
      this.blobGeo = t.track(new THREE.PlaneGeometry(1, 1))
      const op = this.mode === 'blob' ? SHADOWS.blob.opacity : SHADOWS.contact.opacity
      this.blobMat = t.track(new THREE.MeshBasicMaterial({ map: this.blobTex, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
    }
  }

  /** Set up every lit material under `root` for the cascades (no-op without CSM). */
  setup(root: THREE.Object3D): void {
    const csm = this.csm
    if (!csm) return
    root.traverse((o) => {
      const m = (o as THREE.Mesh).material
      if (!m) return
      for (const mat of Array.isArray(m) ? m : [m]) {
        if (!(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial || this.done.has(mat)) continue
        this.done.add(mat)
        // CSM overwrites onBeforeCompile: chain it with whatever was there (the light probe patch)
        const before = mat.onBeforeCompile
        csm.setupMaterial(mat)
        const hook = mat.onBeforeCompile
        mat.onBeforeCompile = (s, r) => { before.call(mat, s, r); hook.call(mat, s, r) }
        const key = mat.customProgramCacheKey.bind(mat)
        mat.customProgramCacheKey = () => key() + '|csm'
        mat.needsUpdate = true
      }
    })
  }

  /** Low (and, fainter, Medium): a soft dark disc under a character (a child of its root, so it follows). */
  blob(root: THREE.Object3D, scale = 1): void {
    if (this.mode === 'csm' || !this.blobGeo || !this.blobMat) return
    const m = new THREE.Mesh(this.blobGeo, this.blobMat)
    m.name = 'blob-shadow'
    m.rotation.x = -Math.PI / 2
    m.position.y = 0.02
    m.scale.setScalar((this.mode === 'blob' ? SHADOWS.blob.radius : SHADOWS.contact.radius) * 2 * scale)
    m.renderOrder = 1
    root.add(m)
  }

  update(): void {
    const csm = this.csm
    if (!csm) return
    for (const l of csm.lights) { l.intensity = this.sun.intensity; l.color.copy(this.sun.color) }
    csm.update()
  }

  dispose(): void {
    if (this.csm) {
      this.csm.remove()
      this.csm.dispose()
      for (const l of this.csm.lights) l.dispose()
      this.csm = null
    }
    this.sun.visible = true
    this.sun.shadow.bias = this.oldBias[0]
    this.sun.shadow.normalBias = this.oldBias[1]
  }
}
