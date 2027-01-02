import * as T from 'three'
import { oiledWalnut } from '../../../shared/arsenal/materials.ts'
import { gunMats } from '../../guns.ts'
import type { DecorateContext } from '../registry.ts'
import { detail } from './motion.ts'
import { shotgun } from './shotgun.ts'
import { machineGun } from './machineGun.ts'

// Run the linkage before Three propagates these parts' transforms. The
// original groups still own the pose, visibility, attachments and scaling.
class Assembly extends T.Group {
  pose = () => {}
  override updateMatrixWorld(force?: boolean) {
    this.pose()
    super.updateMatrixWorld(force)
  }
}

export interface Workshop {
  body: Assembly
  replace(anchor: T.Object3D): T.Group
  m: Pick<ReturnType<typeof gunMats>, 'wood' | 'steel' | 'dark' | 'worn' | 'brass' | 'bore' | 'hull' | 'grip'>
  lod: ReturnType<typeof detail>
}

export function fit(ctx: DecorateContext) {
  const { root, parts, material, quality } = ctx
  const isPump = ctx.id === 'shotgun'
  const first = isPump ? parts.pump : parts.pan
  // The original fixed meshes precede the first moving part. Everything
  // after it (including the sling, mods, hands and flash) stays in place.
  const fixed = root.children.slice(0, root.children.indexOf(first))
  if (!first || fixed.length !== (isPump ? 5 : 4) || !fixed.every(o => o instanceof T.Mesh)) return
  const hidden = new Map<T.Object3D, boolean>()
  const remember = (o: T.Object3D) => hidden.set(o, o.visible)
  fixed.forEach(remember)
  if (!isPump) remember(parts.carry)
  const body = new Assembly()
  body.name = isPump ? 'Trench shotgun' : 'Pan-fed light machine gun'
  const mounts = new Map<T.Object3D, T.Group>([[root, body]])
  const original = gunMats()
  const lod = detail(quality, matchMedia('(pointer: coarse)').matches)
  const wood = oiledWalnut(lod.light ? 'low' : quality)
  const walnut = wood.color.clone()
  const tint = material('wood') ?? original.wood
  const shop: Workshop = {
    body, lod,
    replace(anchor) {
      anchor.children.forEach(remember)
      const group = new T.Group()
      mounts.set(anchor, group)
      return group
    },
    m: {
      wood, bore: original.bore, hull: original.hull,
      steel: material('steel') ?? original.steel,
      worn: material('worn') ?? original.worn,
      dark: material('dark') ?? original.dark,
      brass: material('brass') ?? original.brass,
      grip: material('grip') ?? original.grip,
    },
  }

  function dispose() {
    for (const [object, visible] of hidden) object.visible = visible
    for (const group of mounts.values()) {
      group.removeFromParent()
      group.traverse(o => {
        if (!(o instanceof T.Mesh)) return
        o.geometry.dispose()
        if (o.userData.plain && o.material !== o.userData.plain) o.material.dispose()
      })
    }
    wood.dispose()
  }

  try {
    if (isPump) shotgun(shop, parts)
    else machineGun(shop, parts)
    const animate = body.pose
    body.pose = () => {
      wood.color.copy(walnut).multiply(tint.color)
      animate()
    }
    // An upgrade can precede first equip. Give new parts the same reversible
    // finish that the Bench applies on a later upgrade.
    if (fixed[0].userData.plain) {
      for (const group of mounts.values()) group.traverse(o => {
        if (!(o instanceof T.Mesh) || !(o.material instanceof T.MeshStandardMaterial)) return
        o.userData.plain = o.material
        o.material = o.material.clone()
        o.material.color.multiplyScalar(0.42)
        o.material.emissive.setHex(0x0a1c1e)
      })
    }
    for (const o of hidden.keys()) o.visible = false
    for (const [anchor, group] of mounts) anchor.add(group)
    // Pose the linkage before updating its siblings (pan, shell and pump)
    // even if Three traverses the whole rig only once this frame.
    root.children.splice(root.children.indexOf(body), 1)
    root.children.splice(fixed.length, 0, body)
    return dispose
  } catch (error) {
    dispose()
    throw error
  }
}
