import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Kit } from '../../weaponModel.ts'

/** Keep the kit's highlight compression. A strip reflected from overhead
 * picks out the crown and scallops even in corridors without an env map. */
export function bluing(kit: Kit) {
  const metal = kit.steel
  metal.color.set(0xffffff)
  metal.vertexColors = true
  metal.metalness = 0.66
  metal.roughness = 0.38
  const compile = metal.onBeforeCompile
  metal.onBeforeCompile = (shader, renderer) => {
    compile.call(metal, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace('float vmTop =', `
      vec3 reflected = reflect(-normalize(vViewPosition), normal);
      float strip = clamp(1.0 - abs(reflected.y + 0.32 * reflected.x - 0.67) * 4.0, 0., 1.);
      float rim = pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.), 3.);
      outgoingLight += (strip * strip * .52 + rim * .45) * diffuseColor.rgb * vec3(.85,.94,1.);
      float vmTop =`)
  }
  metal.customProgramCacheKey = () => 'revolver-blue-1'
  return metal
}

export const blue = 0x49525c, shadow = 0x20262d, edge = 0x8b9091, black = 0x0e1012

/** Build in millimetres. Only independently moving assemblies survive as
 * meshes. Bevels get broken silver highlights baked into their vertex colours. */
export class Batch {
  private pieces: THREE.BufferGeometry[] = []
  add(g: THREE.BufferGeometry, tint: number, x = 0, y = 0, z = 0, wear = false) {
    const geo = g.index ? g.toNonIndexed() : g
    if (geo !== g) g.dispose()
    geo.deleteAttribute('uv')
    geo.translate(x, y, z)
    const p = geo.attributes.position, n = geo.attributes.normal
    const base = new THREE.Color(tint), silver = new THREE.Color(edge), c = new THREE.Color()
    const colors = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)
    for (let i = 0; i < p.count; i++) {
      const grain = Math.sin(p.getX(i) * 73 + p.getY(i) * 157 + p.getZ(i) * 2)
      const axis = Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i)))
      c.copy(base).multiplyScalar(1 + 0.11 * grain)
      if (wear && axis < 0.94) c.lerp(silver, 0.32 + grain * 0.25)
      colors.setXYZ(i, c.r, c.g, c.b)
    }
    geo.setAttribute('color', colors)
    this.pieces.push(geo)
  }

  box(tint: number, x: number, y: number, z: number, w: number, h: number, d: number, radius = 0, pitch = 0) {
    const g = radius ? new RoundedBoxGeometry(w, h, d, 1, radius) : new THREE.BoxGeometry(w, h, d)
    this.add(g.rotateX(pitch), tint, x, y, z, radius > 0)
  }

  shaft(tint: number, x: number, y: number, z: number, r: number, length: number, segments = 16, hollow = false) {
    this.add(new THREE.CylinderGeometry(r, r, length, segments, 1, hollow).rotateX(Math.PI / 2), tint, x, y, z)
  }

  ring(tint: number, x: number, y: number, z: number, inside: number, outside: number, count = 24) {
    this.add(new THREE.RingGeometry(inside, outside, count), tint, x, y, z)
  }

  mesh(name: string, material: THREE.Material) {
    const geometry = mergeGeometries(this.pieces)
    for (const g of this.pieces) g.dispose()
    this.pieces.length = 0
    geometry.scale(0.001, 0.001, 0.001)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = name
    return mesh
  }
}
