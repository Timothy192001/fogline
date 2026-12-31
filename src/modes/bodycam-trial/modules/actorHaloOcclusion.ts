import * as THREE from 'three'
import { BLOCKERS, acrossSight, easeOpen, haloResponse, rigVolumes, shadeOpen, type Vec3, type Volume } from '../actorHaloOcclusion.ts'
import { haloRadius, visibleHall } from '../lampHalos.ts'
import type { BodycamAPI } from '../registry.ts'

const PARTNER = 'Flashlight partner'
const HALO = 'Shade halo'
const BONES = new Set(BLOCKERS.flatMap(([from, to]) => [from, to]))

interface Halo { base: number; open: number; shown: boolean }

/**
 * A figure walking between the camera and a lamp hides its shade. Depth
 * testing already keeps the figure dark where the billboard lies behind it,
 * but the scatter around the shade still floats beside the silhouette. Fade
 * and narrow each lamp halo by how much of the cloth a head or torso covers.
 *
 * Runs after the lamp halos have set this frame's flicker level and room
 * visibility, and multiplies only that. The lights themselves are untouched.
 */
export function registerBodycamModule({ scene, camera, state, register }: BodycamAPI) {
  const halos = new WeakMap<THREE.Sprite, Halo>()
  const touched = new Set<THREE.Sprite>()
  const skeletons = new WeakMap<THREE.Object3D, Map<string, THREE.Object3D>>()
  const point = new THREE.Vector3(), eyeV = new THREE.Vector3(), centreV = new THREE.Vector3()
  const up: Vec3 = [0, 1, 0]
  let last = NaN

  function bonesOf(root: THREE.Object3D) {
    let bones = skeletons.get(root)
    if (!bones) {
      const found = bones = new Map<string, THREE.Object3D>()
      root.traverse(o => { if ((o as THREE.Bone).isBone && BONES.has(o.name)) found.set(o.name, o) })
      skeletons.set(root, found)
    }
    return bones
  }

  function shown(root: THREE.Object3D) {
    for (let o: THREE.Object3D | null = root; o; o = o.parent) {
      if (!o.visible) return false
      if (o === scene) return true
    }
    return false
  }

  function volumes() {
    const roots: THREE.Object3D[] = []
    const partner = scene.getObjectByName(PARTNER)
    if (partner) roots.push(partner)
    for (const { root } of state.zombies) if (root) roots.push(root)
    const out: Volume[] = []
    for (const root of roots) {
      if (!shown(root)) continue
      const bones = bonesOf(root)
      if (!bones.size) continue
      out.push(...rigVolumes(name => {
        const bone = bones.get(name)
        return bone ? bone.getWorldPosition(point).toArray() as Vec3 : undefined
      }))
    }
    return out
  }

  function restore(sprite: THREE.Sprite) {
    const halo = halos.get(sprite)
    if (halo) sprite.scale.setScalar(halo.base)
  }

  register({
    order: 61, // after lamp halos (60) has set this frame's opacity
    onBeforeRender() {
      const dt = Number.isFinite(last) ? Math.min(0.1, Math.max(0, state.time - last)) : 0
      last = state.time
      const hall = visibleHall(scene.children)
      if (!hall) return
      let sprites: THREE.Sprite[] | undefined
      for (const node of hall.children) {
        if (node.name === HALO && node instanceof THREE.Sprite) (sprites ??= []).push(node)
      }
      // Sprites from a previous hall or a disposed halo module.
      for (const sprite of touched) {
        if (sprite.parent !== hall) {
          restore(sprite)
          touched.delete(sprite)
        }
      }
      if (!sprites) return

      let blockers: Volume[] | undefined
      camera.getWorldPosition(eyeV)
      const eye = eyeV.toArray() as Vec3
      for (const sprite of sprites) {
        let halo = halos.get(sprite)
        if (!halo) halos.set(sprite, halo = { base: sprite.scale.x, open: 1, shown: false })
        if (!sprite.visible || !(halo.base > 0)) {
          // Hidden by the room or the frustum. Start fresh when it reappears.
          halo.shown = false
          halo.open = 1
          continue
        }
        blockers ??= volumes()
        const width = halo.base / (2 * haloRadius)
        const centre = sprite.getWorldPosition(centreV).toArray() as Vec3
        const target = shadeOpen(eye, centre, acrossSight(eye, centre), up, width, blockers)
        halo.open = halo.shown ? easeOpen(halo.open, target, dt) : target
        halo.shown = true
        if (halo.open >= 1 && !touched.has(sprite)) continue // nothing in the way
        const { opacity, scale } = haloResponse(halo.open)
        sprite.material.opacity *= opacity
        sprite.scale.setScalar(halo.base * scale)
        if (opacity <= 0) sprite.visible = false
        if (halo.open >= 1) touched.delete(sprite)
        else touched.add(sprite)
      }
    },
    dispose() {
      for (const sprite of touched) restore(sprite)
      touched.clear()
    },
  })
}
