// Searchable spots in Last Stand (plan Step 59): crates with lids, dugout shelf cupboards, packs on the dead in no-man's-land
// (a greatcoated body lump beside each), the farm's cupboards with a door. All instanced: 4 draw calls in all.
// Searched ones are marked: lid / door / flap open and the whole thing darker, until the next dusk.
import * as THREE from 'three'
import { SEARCH, Searched, type Spot } from './rules/search.ts'
import { groundAt } from './map.ts'

/** Sizes (m) of each place's box, its lid or door, and the colour (multiplied over the wood texture / the cloth). */
const LOOK = {
  crate: { box: [0.62, 0.36, 0.4], lid: [0.64, 0.04, 0.42], color: 0xffffff },
  shelf: { box: [0.55, 0.95, 0.34], lid: [0.57, 0.03, 0.36], color: 0xd8c7a8 },
  cupboard: { box: [0.8, 1.25, 0.4], lid: [0.76, 1.15, 0.03], color: 0xb09a80 },
  pack: { box: [0.34, 0.16, 0.42], lid: [0.34, 0.03, 0.22], color: 0x8a8460 },
  // Step 81's raid targets: a salvage locker from the wreck, shell boxes, a field desk box
  plane: { box: [0.7, 0.4, 0.45], lid: [0.72, 0.04, 0.47], color: 0x9aa4a0 },
  artillery: { box: [0.8, 0.3, 0.42], lid: [0.82, 0.04, 0.44], color: 0x96a074 },
  post: { box: [0.6, 0.5, 0.4], lid: [0.62, 0.04, 0.42], color: 0xb8a888 },
}
const DARK = 0.42

export class SearchSpots {
  readonly group = new THREE.Group()
  readonly searched = new Searched()
  private boxes: THREE.InstancedMesh
  private lids: THREE.InstancedMesh
  private bodies: THREE.InstancedMesh
  /** How far open each spot's lid is (0..1), and where it's heading. */
  private open: number[]
  private m = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private e = new THREE.Euler()
  private v = new THREE.Vector3()
  private s = new THREE.Vector3()
  readonly spots: Spot[] = SEARCH.spots
  readonly base: THREE.Vector3[]

  constructor(scene: THREE.Scene, wood: THREE.Material) {
    const n = this.spots.length
    const box = new THREE.BoxGeometry(1, 1, 1)
    const cloth = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 })
    // crates, shelf boxes and cupboards are wood; packs are cloth (a second mesh would cost a draw: tinted wood will do)
    this.boxes = new THREE.InstancedMesh(box, wood, n)
    this.lids = new THREE.InstancedMesh(box, wood, n)
    // the dead under the packs: a long lump in a greatcoat, with a helmet-sized bump
    const body = new THREE.CapsuleGeometry(0.2, 1.15, 3, 6); body.rotateZ(Math.PI / 2); body.scale(1, 0.62, 1)
    const packs = this.spots.filter((s) => s.place === 'pack').length
    this.bodies = new THREE.InstancedMesh(body, cloth, packs)
    this.open = new Array(n).fill(0)
    this.base = this.spots.map((s) => new THREE.Vector3(s.x, groundAt(s.x, s.z), s.z))
    let b = 0
    this.spots.forEach((s, i) => {
      const L = LOOK[s.place]
      this.boxes.setColorAt(i, new THREE.Color(L.color))
      this.lids.setColorAt(i, new THREE.Color(L.color))
      if (s.place === 'pack') {
        const p = this.base[i]
        this.q.setFromEuler(this.e.set(0, s.yaw, 0))
        this.v.set(p.x - Math.sin(s.yaw) * 0.45, p.y + 0.1, p.z - Math.cos(s.yaw) * 0.45)
        this.bodies.setMatrixAt(b, this.m.compose(this.v, this.q, this.s.set(1, 1, 1)))
        this.bodies.setColorAt(b++, new THREE.Color(0x2a281f))
      }
      this.place(i)
    })
    for (const im of [this.boxes, this.lids, this.bodies]) {
      im.castShadow = false; im.receiveShadow = true
      im.instanceMatrix.needsUpdate = true
      if (im.instanceColor) im.instanceColor.needsUpdate = true
      im.computeBoundingSphere()
      this.group.add(im)
    }
    this.group.name = 'search-spots'
    this.group.visible = false
    scene.add(this.group)
  }

  /** Where a spot's lid / door is when it's `open` of the way open. */
  private place(i: number): void {
    const s = this.spots[i], L = LOOK[s.place], p = this.base[i], u = this.open[i]
    const [bw, bh, bd] = L.box, [lw, lh, ld] = L.lid
    this.q.setFromEuler(this.e.set(0, s.yaw, 0))
    this.v.set(p.x, p.y + bh / 2, p.z)
    this.boxes.setMatrixAt(i, this.m.compose(this.v, this.q, this.s.set(bw, bh, bd)))
    const lid = new THREE.Object3D()
    lid.position.set(p.x, p.y, p.z); lid.rotation.set(0, s.yaw, 0)
    const inner = new THREE.Object3D(); lid.add(inner)
    if (s.place === 'cupboard') {
      // a door on the front (+z local), hinged on its left edge, swinging out
      inner.position.set(-bw / 2, bh / 2, bd / 2 + lh / 2); inner.rotation.y = -u * 1.9
      const door = new THREE.Object3D(); door.position.set(lw / 2, 0, 0); door.scale.set(lw, lh, ld); inner.add(door)
      lid.updateMatrixWorld(true); this.lids.setMatrixAt(i, door.matrixWorld)
    } else {
      // a lid (crate, box) or flap (pack) hinged along the back edge, lifting up and over
      inner.position.set(0, bh + lh / 2, -bd / 2); inner.rotation.x = -u * (s.place === 'pack' ? 2.4 : 1.95)
      const top = new THREE.Object3D(); top.position.set(0, 0, ld / 2); top.scale.set(lw, lh, ld); inner.add(top)
      lid.updateMatrixWorld(true); this.lids.setMatrixAt(i, top.matrixWorld)
    }
  }

  /** Mark a spot searched: open it and darken it. */
  mark(id: string): void {
    const i = this.spots.findIndex((s) => s.id === id)
    if (i < 0) return
    this.searched.mark(id)
    const c = new THREE.Color(LOOK[this.spots[i].place].color).multiplyScalar(DARK)
    this.boxes.setColorAt(i, c); this.lids.setColorAt(i, c)
    this.boxes.instanceColor!.needsUpdate = true; this.lids.instanceColor!.needsUpdate = true
  }

  /** Dusk: everything shut and searchable again. */
  reset(): void {
    this.searched.reset()
    this.spots.forEach((s, i) => {
      this.open[i] = 0
      const c = new THREE.Color(LOOK[s.place].color)
      this.boxes.setColorAt(i, c); this.lids.setColorAt(i, c)
      this.place(i)
    })
    this.boxes.instanceColor!.needsUpdate = true; this.lids.instanceColor!.needsUpdate = true
    this.boxes.instanceMatrix.needsUpdate = true; this.lids.instanceMatrix.needsUpdate = true
  }

  /** Lids swing open on searched spots. */
  update(dt: number): void {
    if (!this.group.visible) return
    let moved = false
    this.spots.forEach((s, i) => {
      const want = this.searched.has(s.id) ? 1 : 0
      if (this.open[i] === want) return
      this.open[i] = want ? Math.min(1, this.open[i] + dt * 2.5) : 0
      this.place(i); moved = true
    })
    if (moved) this.lids.instanceMatrix.needsUpdate = true
  }
}
