import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { DecorateContext } from '../registry.ts'
import type { Role } from '../profiles.ts'

type Geometry = T.BufferGeometry
type Surface = Role | T.MeshStandardMaterial
type Pair = [number, number]

// All part dimensions in millimetres, with +Z towards the shooter.
export function block(x: number, y: number, z: number, w: number, h: number, d: number, edge = 0) {
  const g = edge ? new RoundedBoxGeometry(w, h, d, 1, edge) : new T.BoxGeometry(w, h, d)
  return g.translate(x, y, z)
}

export function turn(x: number, y: number, profile: Pair[], sides = 16) {
  return new T.LatheGeometry(profile.map(([r, z]) => new T.Vector2(r, z)), sides)
    .rotateX(Math.PI / 2).translate(x, y, 0)
}

export function pin(x: number, y: number, z: number, r: number, length: number, alongX = false) {
  const g = new T.CylinderGeometry(r, r, length, 12)
  if (alongX) g.rotateZ(Math.PI / 2)
  else g.rotateX(Math.PI / 2)
  return g.translate(x, y, z)
}

// A forged side profile, with eased edges on both cheeks.
export function plate(thickness: number, outline: Pair[], bevel = 0.6) {
  const shape = new T.Shape(outline.map(([z, y]) => new T.Vector2(-z, y)))
  const depth = thickness - bevel * 2
  return new T.ExtrudeGeometry(shape, {
    depth, bevelSegments: 1, bevelThickness: bevel, bevelSize: bevel,
  }).translate(0, 0, -depth / 2).rotateY(Math.PI / 2)
}

export function rod(r: number, ...points: Pair[]) {
  const curve = new T.CatmullRomCurve3(points.map(([z, y]) => new T.Vector3(0, y, z)))
  return new T.TubeGeometry(curve, points.length * 3, r, 6)
}

// One batch per finish per rigid part. These groups are the only transforms
// owned by this module. In particular handle.children[1] remains the hand IK target.
class Part extends T.Group {
  private batches = new Map<Surface, Geometry[]>()
  sync?: () => void

  put(surface: Surface, ...shapes: Geometry[]) {
    const batch = this.batches.get(surface) ?? []
    batch.push(...shapes)
    this.batches.set(surface, batch)
  }

  screw(x: number, y: number, z: number, radius = 3) {
    this.put('worn', pin(x, y, z, radius, 1.4, true))
    this.put('dark', block(0, 0, 0, 0.35, 0.8, radius * 1.6).rotateX(z * 0.13)
      .translate(x + Math.sign(x) * 0.72, y, z))
  }

  build(ctx: DecorateContext, upgraded: boolean) {
    for (const [key, shapes] of this.batches) {
      const material = typeof key === 'string' ? ctx.material(key) : key
      if (!material) throw new Error('Missing gun finish ' + key)
      const g = mergeGeometries(shapes.map(s => s.index ? s.toNonIndexed() : s))
      const mesh = new T.Mesh(g, material)
      mesh.frustumCulled = false
      this.add(mesh)
      // The Bench may have been applied before the first draw of this gun.
      if (upgraded) {
        mesh.userData.plain = material
        mesh.material = material.clone()
        mesh.material.color.multiplyScalar(0.42)
        mesh.material.emissive.setHex(0x0a1c1e)
      }
    }
    this.batches.clear()
  }

  override updateMatrixWorld(force?: boolean) {
    if (this.parent?.visible) this.sync?.()
    super.updateMatrixWorld(force)
  }
}

export function workshop(ctx: DecorateContext, design: (kit: {
  part: (parent: T.Object3D, name: string) => Part
  own: (mat: T.MeshStandardMaterial) => T.MeshStandardMaterial
}) => void) {
  const { root, parts } = ctx
  const rifle = ctx.id === 'rifle'
  // Only replace the original skin, before the mod, hand and flash attachments.
  const end = rifle ? root.children.indexOf(parts.clip) + 2 : root.children.indexOf(parts.shells)
  const original = root.children.slice(0, end).filter(o => o instanceof T.Mesh)
  if (original.length !== (rifle ? 6 : 3)) return
  for (const node of rifle ? [parts.bolt, parts.handle, parts.clip] : [parts.top, parts.cyl, parts.hammer]) {
    original.push(...node.children.filter(o => o instanceof T.Mesh))
  }
  const old = original.map(o => o.visible)
  const upgraded = !!original[0].userData.plain
  const mounts = new Map<Part, T.Object3D>()
  const materials: T.MeshStandardMaterial[] = []
  const dispose = () => {
    original.forEach((o, i) => { o.visible = old[i] })
    for (const p of mounts.keys()) {
      p.removeFromParent()
      for (const child of p.children) if (child instanceof T.Mesh) {
        child.geometry.dispose()
        if (child.userData.plain) child.material.dispose()
      }
    }
    for (const m of materials) m.dispose()
  }
  try {
    design({
      part(parent, name) {
        const p = new Part()
        p.name = name
        p.scale.setScalar(0.001)
        mounts.set(p, parent)
        return p
      },
      own(m) { materials.push(m); return m },
    })
    for (const p of mounts.keys()) p.build(ctx, upgraded)
    for (const mesh of original) mesh.visible = false
    for (const [p, parent] of mounts) parent.add(p)
    return dispose
  } catch (e) {
    dispose()
    throw e
  }
}
