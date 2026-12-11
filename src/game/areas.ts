// Hides and shows whole areas of the map (rules in rules/areas.ts). Steps 23-25 and the raid sites register
// their groups here: `game.areas.add({ id, box, enclosed }, group)`. Checked a few times a second.
import type * as THREE from 'three'
import { visibleAreas, type AreaDef } from './rules/areas.ts'

export class Areas {
  private defs: AreaDef[] = []
  private groups = new Map<string, THREE.Object3D[]>()
  private t = 0

  add(def: AreaDef, ...objs: THREE.Object3D[]): void {
    if (!this.defs.some((d) => d.id === def.id)) this.defs.push(def)
    const g = this.groups.get(def.id) ?? []
    g.push(...objs)
    this.groups.set(def.id, g)
  }

  update(dt: number, pos: THREE.Vector3): void {
    this.t -= dt
    if (this.t > 0 || !this.defs.length) return
    this.t = 0.2
    const vis = visibleAreas(this.defs, pos.x, pos.z)
    for (const [id, objs] of this.groups) { const on = vis.has(id); for (const o of objs) o.visible = on }
  }
}
