import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { WARD, followWard, trimReflection } from '../wardWarningLamp.ts'
import type { BodycamAPI } from '../registry.ts'

const { lens, glassRadius, glassHalfHeight, cageRadius } = WARD

// One iron batch, in coordinates relative to the centre of the glass.
function hardware() {
  const parts: THREE.BufferGeometry[] = []
  const reach = WARD.wallBack - lens.z
  const arm = 2.85 - lens.y
  parts.push(new THREE.BoxGeometry(0.125, 0.14, 0.018).translate(0, arm, reach - 0.009))
  for (const x of [-0.043, 0.043]) {
    for (const y of [-0.05, 0.05]) {
      parts.push(new THREE.CylinderGeometry(0.008, 0.008, 0.008, 6)
        .rotateX(Math.PI / 2).translate(x, arm + y, reach - 0.02))
    }
  }
  // Bent conduit into a cast bell with a rolled lip and retaining ring.
  const v = (y: number, z: number) => new THREE.Vector3(0, y, z)
  const pipe = new THREE.CurvePath<THREE.Vector3>()
  pipe.add(new THREE.LineCurve3(v(arm, reach), v(arm, 0.065)))
  pipe.add(new THREE.QuadraticBezierCurve3(v(arm, 0.065), v(arm, 0), v(arm - 0.065, 0)))
  pipe.add(new THREE.LineCurve3(v(arm - 0.065, 0), v(0.1, 0)))
  parts.push(new THREE.TubeGeometry(pipe, 36, 0.014, 8))
  const profile = [
    [0, 0.054], [0.06, 0.054], [0.064, 0.058], [0.064, 0.065],
    [0.057, 0.067], [0.054, 0.078], [0.032, 0.096], [0.024, 0.097],
    [0.024, 0.114], [0.021, 0.118], [0, 0.118],
  ]
  parts.push(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 20))
  // Leave the front sightline between two guard wires. Bow the returns
  // around the glass and tie them together below the hot part of the lens.
  for (let i = 0; i < 6; i++) {
    const guard = new THREE.CatmullRomCurve3([
      v(0.058, cageRadius), v(-0.038, cageRadius), v(-0.062, 0.043),
      v(-0.076, 0.02), v(-0.076, 0),
    ])
    parts.push(new THREE.TubeGeometry(guard, 12, 0.0028, 5).rotateY((i + 0.5) * Math.PI / 3))
  }
  parts.push(new THREE.TorusGeometry(cageRadius, 0.003, 6, 24).rotateX(Math.PI / 2).translate(0, -0.035, 0))
  return mergeGeometries(parts)
}

function rubyGlass() {
  // Rounded pressed glass. Bake the hot filament band into the glass itself
  // so even its brightest pixels obey the cage, door and jamb depth tests.
  const profile = [
    [0, -1, 0.22], [0.55, -0.94, 0.38], [0.88, -0.72, 0.65],
    [1, -0.47, 0.96], [1, -0.15, 1.65], [1, 0.12, 1.8],
    [1, 0.5, 0.78], [0.96, 0.78, 0.38], [0.9, 1, 0.14],
  ]
  const geometry = new THREE.LatheGeometry(profile.map(([r, y]) =>
    new THREE.Vector2(r * glassRadius, y * glassHalfHeight)), 24)
  const color: number[] = []
  for (let i = 0; i < geometry.attributes.position.count; i++) {
    const heat = profile[i % profile.length][2]
    color.push(heat, 0.012 * heat ** 3, 0.018 * heat ** 2)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  return geometry
}

function reflection() {
  const { position, color, index } = trimReflection()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  geometry.setIndex(index)
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, blending: THREE.AdditiveBlending,
    depthTest: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }))
}

function mount(hall: THREE.Object3D) {
  const group = new THREE.Group()
  group.name = 'Ward warning lamp'
  const iron = new THREE.Mesh(hardware(), new THREE.MeshStandardMaterial({
    color: 0x493f37, roughness: 0.56, metalness: 0.44,
  }))
  iron.receiveShadow = true
  const glass = new THREE.Mesh(rubyGlass(), new THREE.MeshBasicMaterial({ vertexColors: true }))
  iron.position.copy(lens)
  glass.position.copy(lens)
  const tint = reflection()
  group.add(iron, glass, tint)
  hall.add(group)
  return () => {
    group.removeFromParent()
    for (const mesh of [iron, glass, tint]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
}

export function registerBodycamModule(api: BodycamAPI) {
  const sync = followWard(mount)
  api.register({
    onBeforeRender() { sync(api.scene.children) },
    dispose() { sync([]) },
  })
}
