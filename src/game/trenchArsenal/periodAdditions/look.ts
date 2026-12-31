// The period additions' look on their base models: the service rifle shortened into the cavalry
// carbine (sight hood, saddle bar and ring, muzzle collar), the self-loader given the officer's long
// barrel, tangent ramp and front blade, and its wooden shoulder stock. Used on the view model's gun
// while a variant is in your hands, and on a find or a dropped variant lying on the duckboards.
//
// The extra parts use the stock trench gun materials (guns.ts gunMats), so the medal finishes tint
// them and the shared arsenal's wear (trenchArsenal/index.ts) is laid over them like the rest of the
// gun. No textures, no lights, nothing casting shadows. Everything is put back as it was when the
// variant leaves your hands, and disposed when the period additions are.
import * as THREE from 'three'
import { gunMats, type GunModel } from '../../guns.ts'
import { lookOf, type VariantKey } from './variants.ts'
import { CARBINE, OFFICER, officerMuzzle, shortZ } from './shapes.ts'

interface Dressed {
  key: VariantKey | null
  carbine?: THREE.Group
  officer?: THREE.Group
  stock?: THREE.Group
  /** The model's own muzzle, and what sat on it (the stock flash and flame) to move with it. */
  muzzle: THREE.Vector3
  moved: THREE.Object3D[]
}

const NAME = 'Period addition'

export function createPeriodLooks() {
  const dressed = new Map<GunModel, Dressed>()
  const geometries = new Set<THREE.BufferGeometry>()
  const own = <G extends THREE.BufferGeometry>(g: G): G => { geometries.add(g); return g }
  const M = () => gunMats()

  function mesh(g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
    const o = new THREE.Mesh(own(g), m)
    o.castShadow = false
    o.receiveShadow = false
    o.frustumCulled = false
    return o
  }

  // ---------------------------------------------------------------- the carbine's parts
  /** Built in the carbine's own (shortened) space: the group undoes the root's z scale. */
  function carbineParts(): THREE.Group {
    const g = new THREE.Group()
    g.name = `${NAME}: carbine`
    g.scale.z = 1 / CARBINE.length
    const steel = M().steel, dark = M().dark
    // front sight hood: an open arch over the blade, the sight line passes under its crown
    const h = CARBINE.hood
    const hood = mesh(new THREE.CylinderGeometry(h.r, h.r, h.len, 14, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2), steel)
    hood.position.set(0, h.y, shortZ(CARBINE.rifleFront))
    // its two feet, clamped to the barrel
    const foot = new THREE.BoxGeometry(0.0026, h.y - CARBINE.bore, h.len * 0.7)
    for (const x of [-h.r + 0.0013, h.r - 0.0013]) {
      const f = mesh(foot.clone(), steel)
      f.position.set(x, (h.y + CARBINE.bore) / 2, shortZ(CARBINE.rifleFront))
      g.add(f)
    }
    foot.dispose()
    // the muzzle collar
    const c = CARBINE.collar
    const collar = mesh(new THREE.CylinderGeometry(c.r, c.r, c.len, 14).rotateX(Math.PI / 2), dark)
    collar.position.set(0, CARBINE.bore, shortZ(CARBINE.rifleMuzzle) + c.len / 2)
    // saddle bar and ring down the left side of the receiver
    const s = CARBINE.saddle
    const bar = mesh(new THREE.BoxGeometry(0.003, 0.006, s.z1 - s.z0), steel)
    bar.position.set(s.x, s.y, (s.z0 + s.z1) / 2)
    const posts = new THREE.BoxGeometry(0.004, 0.008, 0.008)
    for (const z of [s.z0 + 0.004, s.z1 - 0.004]) {
      const p = mesh(posts.clone(), steel)
      p.position.set(s.x + 0.0015, s.y, z)
      g.add(p)
    }
    posts.dispose()
    const ring = mesh(new THREE.TorusGeometry(s.ring, 0.0016, 6, 20).rotateY(Math.PI / 2), M().worn)
    ring.position.set(s.x - 0.0005, s.y - s.ring, (s.z0 + s.z1) / 2)
    ring.rotation.x = 0.35 // it hangs a little back as the gun swings
    g.add(hood, collar, bar, ring)
    return g
  }

  // ---------------------------------------------------------------- the officer's pistol's parts
  function officerParts(): THREE.Group {
    const g = new THREE.Group()
    g.name = `${NAME}: officer's pistol`
    const steel = M().steel, dark = M().dark
    const [, y, z0] = OFFICER.semiMuzzle, z1 = officerMuzzle()[2]
    const b = OFFICER.barrel
    // the long barrel, from just inside the slide's nose out to the new muzzle
    const len = z0 - z1 + 0.006
    const barrel = mesh(new THREE.CylinderGeometry(b.r1, b.r0, len, 14).rotateX(Math.PI / 2), steel)
    barrel.position.set(0, y, (z0 + 0.006 + z1) / 2)
    // a collar where it leaves the frame, and the crowned muzzle
    const collar = mesh(new THREE.CylinderGeometry(b.r0 + 0.0022, b.r0 + 0.0022, 0.012, 14).rotateX(Math.PI / 2), dark)
    collar.position.set(0, y, z0 - 0.008)
    const crown = mesh(new THREE.CylinderGeometry(b.r1 + 0.001, b.r1 + 0.001, 0.006, 14).rotateX(Math.PI / 2), dark)
    crown.position.set(0, y, z1 + 0.003)
    // front blade on a base, its top on the sight line
    const bl = OFFICER.blade
    const top = OFFICER.sightY, under = y + b.r1
    const blade = mesh(new THREE.BoxGeometry(bl.w, top - under, bl.len), steel)
    blade.position.set(0, (top + under) / 2, z1 + 0.012)
    const base = mesh(new THREE.BoxGeometry(0.006, 0.003, bl.len * 1.6), steel)
    base.position.set(0, under + 0.0012, z1 + 0.012)
    // the tangent sight's ramp, its leaf folded down (under the sight line: the slide's notch is used)
    const r = OFFICER.ramp
    const ramp = mesh(new THREE.BoxGeometry(0.009, r.top - (y + b.r0), r.len), steel)
    ramp.position.set(0, (r.top + y + b.r0) / 2, r.z)
    const leaf = mesh(new THREE.BoxGeometry(0.008, 0.0016, r.len * 0.8), M().worn)
    leaf.position.set(0, r.top + 0.0008, r.z + 0.002)
    leaf.rotation.x = -0.06
    // range steps cut into the ramp's sides
    const step = new THREE.BoxGeometry(0.0104, 0.0007, 0.0012)
    for (let i = 0; i < 5; i++) {
      const s = mesh(step.clone(), dark)
      s.position.set(0, y + b.r0 + 0.002 + i * 0.0016, r.z - r.len / 2 + 0.005 + i * 0.005)
      g.add(s)
    }
    step.dispose()
    g.add(barrel, collar, crown, blade, base, ramp, leaf)
    return g
  }

  function stockParts(): THREE.Group {
    const g = new THREE.Group()
    g.name = `${NAME}: shoulder stock`
    const st = OFFICER.stock
    // the walnut board: the profile in (z, y), extruded across x and given a small rounded edge
    const shape = new THREE.Shape(st.profile.map(([z, y]) => new THREE.Vector2(z, y)))
    const board = new THREE.ExtrudeGeometry(shape, { depth: st.thick - 0.006, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 4 })
    // shape x -> gun z, extrusion -> gun x, centred
    board.rotateY(-Math.PI / 2).translate((st.thick - 0.006) / 2, 0, 0)
    // the wood texture is laid out per metre on the stock models: spread the shape's UVs to match
    const uv = board.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 4)
    g.add(mesh(board, M().wood))
    // the steel fitting at the grip's heel and the butt plate
    const [lz, ly] = st.lug
    const fit = mesh(new THREE.BoxGeometry(st.thick * 0.7, 0.022, 0.03), M().steel)
    fit.position.set(0, ly, lz)
    const last = st.profile.slice(4, 8)
    const zMax = Math.max(...last.map((p) => p[0])), yTop = Math.max(...last.map((p) => p[1])), yBot = Math.min(...last.map((p) => p[1]))
    const plate = mesh(new THREE.BoxGeometry(st.thick + 0.003, yTop - yBot, 0.004), M().dark)
    plate.position.set(0, (yTop + yBot) / 2, zMax + 0.0015)
    // a sling swivel under the toe
    const swivel = mesh(new THREE.TorusGeometry(0.006, 0.0012, 5, 12).rotateY(Math.PI / 2), M().worn)
    swivel.position.set(0, -0.2, 0.33)
    g.add(fit, plate, swivel)
    return g
  }

  // ---------------------------------------------------------------- applying
  const ZERO_LEN = 1e-6
  function moveMuzzle(model: GunModel, d: Dressed, to: THREE.Vector3): void {
    if (model.muzzle.distanceToSquared(to) < ZERO_LEN) return
    // whatever sits on the muzzle (the stock flash and flame) goes with it
    for (const o of model.root.children) {
      if (o.name.startsWith(NAME)) continue
      if (o.position.distanceToSquared(model.muzzle) < ZERO_LEN) { o.position.copy(to); if (!d.moved.includes(o)) d.moved.push(o) }
    }
    model.muzzle.copy(to)
  }

  function restoreMuzzle(model: GunModel, d: Dressed): void {
    for (const o of d.moved) if (o.position.distanceToSquared(model.muzzle) < ZERO_LEN && o.parent === model.root) o.position.copy(d.muzzle)
    d.moved.length = 0
    model.muzzle.copy(d.muzzle)
  }

  /** Dress `model` as variant `key` (null: the stock gun). Cheap when nothing changes. */
  function apply(model: GunModel, key: VariantKey | null): void {
    let d = dressed.get(model)
    if (!d) {
      if (!key) return
      d = { key: null, muzzle: model.muzzle.clone(), moved: [] }
      dressed.set(model, d)
    }
    // (the view model puts its flash on model.muzzle each time the gun comes up: that is already ours)
    if (d.key === key) return
    const want = lookOf(key)
    // the carbine: the whole rifle shortened along its length, its own parts on
    model.root.scale.z = want.carbine ? CARBINE.length : 1
    if (want.carbine && !d.carbine) d.carbine = carbineParts()
    toggle(model.root, d.carbine, want.carbine)
    // the officer's pistol: the long barrel and the muzzle with it
    if (want.officer && !d.officer) d.officer = officerParts()
    toggle(model.root, d.officer, want.officer)
    if (want.stock && !d.stock) d.stock = stockParts()
    toggle(model.root, d.stock, want.stock)
    if (want.officer) moveMuzzle(model, d, new THREE.Vector3(d.muzzle.x, d.muzzle.y, d.muzzle.z - OFFICER.extend))
    else restoreMuzzle(model, d)
    d.key = key
  }

  function toggle(root: THREE.Object3D, part: THREE.Object3D | undefined, on: boolean): void {
    if (!part) return
    if (on && part.parent !== root) root.add(part)
    else if (!on && part.parent) part.removeFromParent()
  }

  /** Dress a gun lying on the ground (ground.ts disposes its geometry when it is picked up: these are
   *  its own copies, not shared with the view model). */
  function dressLying(root: THREE.Object3D, key: VariantKey): void {
    if (root.userData.period === key) return
    root.userData.period = key
    const want = lookOf(key)
    const parts: THREE.Group[] = []
    if (want.carbine) { root.scale.z *= CARBINE.length; parts.push(carbineParts()) }
    if (want.officer) parts.push(officerParts())
    if (want.stock) parts.push(stockParts())
    for (const p of parts) {
      p.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) geometries.delete(m.geometry) })
      root.add(p)
    }
  }

  /** The stock on its peg in the dugout (a world object: the game's scene, no shadow). */
  /** In the peg's space: the wall is +z, the room -z, the dowel sticks out along -z at the origin. The
   *  stock hangs flat against the boards by its grip end, butt down: its length (z) runs down, its
   *  thickness (x) out from the wall, its drop (y) along the wall. */
  function pegStock(): THREE.Group {
    const g = stockParts()
    g.name = `${NAME}: stock on its peg`
    const turn = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0)) // a rotation (det +1)
    g.quaternion.setFromRotationMatrix(turn)
    // the lug end threaded over the dowel
    const [lz, ly] = OFFICER.stock.lug
    g.position.set(-ly, lz - 0.03, -0.02)
    return g
  }

  function dispose(): void {
    for (const [model, d] of dressed) {
      model.root.scale.z = 1
      for (const p of [d.carbine, d.officer, d.stock]) p?.removeFromParent()
      restoreMuzzle(model, d)
    }
    dressed.clear()
    for (const g of geometries) g.dispose()
    geometries.clear()
  }

  return { apply, dressLying, pegStock, dispose }
}

export type PeriodLooks = ReturnType<typeof createPeriodLooks>
