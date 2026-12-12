// The Brute's armour (plan Step 54): a trench helmet, a steel chest plate and two shoulder plates, made in code and
// fixed to the tank's bones (rules: rules/brute.ts). Shot through, a piece comes away and falls to the mud with a
// clang (ArmourFalls animates it, then puts it back on its owner when the zombie is reused).
import * as THREE from 'three'
import type { Character } from '../engine/character.ts'
import { ARMOUR_IDS, type ArmourId } from './rules/brute.ts'

const steel = new THREE.MeshStandardMaterial({ color: 0x5b5f58, roughness: 0.55, metalness: 0.65 })
const helmetSteel = new THREE.MeshStandardMaterial({ color: 0x4b5240, roughness: 0.7, metalness: 0.45 })

/** One piece: its mesh, the bone it rides on, and where on that bone. */
export interface Piece { mesh: THREE.Mesh; bone: THREE.Bone; local: THREE.Matrix4 }

function plateGeo(w: number, h: number, curve: number, thick: number): THREE.BufferGeometry {
  // a curved plate: part of a cylinder's wall, around the body
  const g = new THREE.CylinderGeometry(curve, curve, h, 12, 2, true, -w / curve / 2, w / curve)
  g.translate(0, 0, -curve + thick)
  // rivet bumps are left to the lighting; just round the top edge a touch
  const p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0) p.setZ(i, p.getZ(i) - (y / h) ** 2 * 0.03) }
  g.computeVertexNormals()
  return g
}

function helmetGeo(): THREE.BufferGeometry {
  // a shallow steel bowl with a wide flat brim
  const pts: THREE.Vector2[] = []
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.sin(a) * 0.13, Math.cos(a) * 0.075)) }
  pts.push(new THREE.Vector2(0.14, -0.004), new THREE.Vector2(0.19, -0.012), new THREE.Vector2(0.19, -0.02), new THREE.Vector2(0.13, -0.012))
  return new THREE.LatheGeometry(pts, 16)
}

/** Build the four pieces on a tank's skeleton (in its rest pose, at the origin, facing +z). */
export function buildArmour(c: Character): Record<ArmourId, Piece> | null {
  const b = (n: string) => c.bones.get(n)
  const head = b('Head'), chest = b('spine_03'), ul = b('upperarm_l'), ur = b('upperarm_r')
  if (!head || !chest || !ul || !ur) return null
  c.root.updateMatrixWorld(true)
  const out = {} as Record<ArmourId, Piece>
  const at = (id: ArmourId, geo: THREE.BufferGeometry, mat: THREE.Material, bone: THREE.Bone, offset: THREE.Vector3, rotY = 0, rotX = 0) => {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.castShadow = true
    const w = bone.getWorldPosition(new THREE.Vector3()).add(offset)
    // the piece's wanted world transform, then put it in the bone's space
    const world = new THREE.Matrix4().compose(w, new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, 0)), new THREE.Vector3(1, 1, 1))
    const local = new THREE.Matrix4().copy(bone.matrixWorld).invert().multiply(world)
    mesh.matrixAutoUpdate = false
    mesh.matrix.copy(local)
    bone.add(mesh)
    out[id] = { mesh, bone, local }
  }
  const s = c.root.scale.x
  at('helmet', helmetGeo(), helmetSteel, head, new THREE.Vector3(0, 0.13 * s, 0.01 * s), 0, -0.12)
  at('chest', plateGeo(0.36, 0.34, 0.24, 0.26), steel, chest, new THREE.Vector3(0, -0.02 * s, 0.02 * s))
  for (const [id, bone, sx] of [['pauldron_l', ul, 1], ['pauldron_r', ur, -1]] as [ArmourId, THREE.Bone, number][]) {
    const g = new THREE.SphereGeometry(0.11, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.4)
    g.scale(1, 0.7, 1.15)
    at(id, g, steel, bone, new THREE.Vector3(sx * 0.04 * s, 0.07 * s, 0), 0, 0)
  }
  return out
}

/** Pieces falling off and lying in the mud. */
export class ArmourFalls {
  private falling: { p: Piece; v: THREE.Vector3; spin: THREE.Vector3; t: number; landed: boolean }[] = []
  private m = new THREE.Matrix4()
  /** Step 92: a piece came off at `at` (world), hit along `dir` (the game bleeds it, by the Gore setting). */
  onOff: ((at: THREE.Vector3, dir: THREE.Vector3) => void) | null = null
  constructor(private scene: THREE.Scene, private groundAt: (x: number, z: number) => number, private clang: (at: THREE.Vector3) => void) {}

  /** A piece comes off, thrown along `dir`. */
  drop(p: Piece, dir: THREE.Vector3): void {
    const mesh = p.mesh
    mesh.updateMatrixWorld(true)
    this.m.copy(mesh.matrixWorld)
    this.scene.add(mesh)
    mesh.matrixAutoUpdate = true
    this.m.decompose(mesh.position, mesh.quaternion, mesh.scale)
    const v = dir.clone().setY(0).normalize().multiplyScalar(1.2 + Math.random()).add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 2 + Math.random() * 1.5, (Math.random() - 0.5) * 1.5))
    this.falling.push({ p, v, spin: new THREE.Vector3(Math.random() * 8 - 4, Math.random() * 6 - 3, Math.random() * 8 - 4), t: 0, landed: false })
    this.clang(mesh.position)
    this.onOff?.(mesh.position, dir)
  }

  /** Put every piece back on its bone (the zombie is being reused). */
  restore(pieces: Record<ArmourId, Piece>): void {
    for (const id of ARMOUR_IDS) {
      const p = pieces[id]
      this.falling = this.falling.filter((f) => f.p !== p)
      if (p.mesh.parent !== p.bone) { p.bone.add(p.mesh) }
      p.mesh.matrixAutoUpdate = false
      p.mesh.matrix.copy(p.local)
      p.mesh.visible = true
    }
  }

  update(dt: number): void {
    for (const f of this.falling) {
      if (f.landed) continue
      f.t += dt
      const m = f.p.mesh
      f.v.y -= 9.8 * dt
      m.position.addScaledVector(f.v, dt)
      m.rotation.x += f.spin.x * dt; m.rotation.y += f.spin.y * dt; m.rotation.z += f.spin.z * dt
      const g = this.groundAt(m.position.x, m.position.z) + 0.04
      if (m.position.y <= g) {
        m.position.y = g
        if (f.v.y < -2.5) { this.clang(m.position); f.v.y *= -0.3; f.v.x *= 0.5; f.v.z *= 0.5; f.spin.multiplyScalar(0.4) }
        else { f.landed = true; m.rotation.x = Math.round(m.rotation.x / Math.PI) * Math.PI }
      }
    }
  }
}
