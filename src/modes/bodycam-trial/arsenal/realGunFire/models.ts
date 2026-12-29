import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BRASS } from '../../discharge.ts'

/** The rim, extractor groove, thin lip and recessed interior share one lathe.
 * +Z out of the open end, matching the case simulation. */
export function caseGeometry() {
  const r = BRASS.radius, h = BRASS.length / 2
  const section = [
    [0, -h + 0.0003], [0.002, -h], [r, -h], [r, -h + 0.001],
    [r * 0.79, -h + 0.0015], [r * 0.79, -h + 0.0023], [r, -h + 0.003],
    [r * 0.95, h], [r * 0.81, h], [r * 0.78, -h * 0.55], [0, -h * 0.55],
  ]
  return new THREE.LatheGeometry(section.map(([x, y]) => new THREE.Vector2(x, y)), 12).rotateX(Math.PI / 2)
}

/** Two flame sheets along the bore, two shorter lateral jets and a disc of
 * hot gas across the muzzle. A single pass, with dimensions in flame lengths. */
export function flameGeometry() {
  const jet = (width: number, length: number, yaw: number, roll: number) =>
    new THREE.PlaneGeometry(width, length).translate(0, length / 2, 0)
      .rotateX(-Math.PI / 2).rotateY(yaw).rotateZ(roll)
  const sheets = [
    jet(0.45, 1, 0, 0), jet(0.38, 0.87, 0, Math.PI / 2),
    jet(0.18, 0.42, 1.05, 0.25), jet(0.15, 0.36, -1.18, -0.16),
    new THREE.PlaneGeometry(1.32, 1.32),
  ]
  const merged = mergeGeometries(sheets)
  for (const sheet of sheets) sheet.dispose()
  return merged
}

/** The compact fallback has a guard but no articulated blade. Model space
 * is millimetres and the pivot sits just under the frame. */
export function fallbackTrigger() {
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -11, 4), new THREE.Vector3(0, -23, -1),
  ])
  const blade = new THREE.Mesh(new THREE.TubeGeometry(path, 7, 2.5, 7), new THREE.MeshBasicMaterial({ color: 0x171718 }))
  blade.position.set(0, -10, -48)
  blade.name = 'Trigger'
  return blade
}
