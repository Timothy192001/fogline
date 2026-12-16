// Cut wide meshes into squares so the camera skips the squares it can't see (three culls whole objects by their
// bounding sphere, so one mesh running the length of the line is drawn in full even when you only see a slice of
// it). Nothing is drawn differently: the same triangles, the same instances, just in pieces.
import * as THREE from 'three'

const key = (x: number, z: number, sx: number, sz = sx) => `${Math.floor(x / sx)},${Math.floor(z / sz)}`

/** Split an indexed mesh's triangles into `size` x `sizeZ`-metre pieces (by triangle centre, world x/z). The pieces share
 *  the original vertex buffers (normals stay smooth across the seams); each has its own index and bounds. Returns
 *  the pieces with the original's name, material, shadow flags and transform; the caller adds them in its place. */
export function tileMesh(mesh: THREE.Mesh, size: number, sizeZ = size): THREE.Mesh[] {
  const geo = mesh.geometry
  const idx = geo.index
  if (!idx) return [mesh]
  mesh.updateMatrixWorld(true)
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const w = mesh.matrixWorld
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const bins = new Map<string, number[]>()
  for (let i = 0; i < idx.count; i += 3) {
    const ia = idx.getX(i), ib = idx.getX(i + 1), ic = idx.getX(i + 2)
    a.fromBufferAttribute(pos, ia).applyMatrix4(w)
    b.fromBufferAttribute(pos, ib).applyMatrix4(w)
    c.fromBufferAttribute(pos, ic).applyMatrix4(w)
    const k = key((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3, size, sizeZ)
    let l = bins.get(k)
    if (!l) bins.set(k, (l = []))
    l.push(ia, ib, ic)
  }
  if (bins.size < 2) return [mesh]
  const out: THREE.Mesh[] = []
  const box = new THREE.Box3(), v = new THREE.Vector3()
  for (const list of bins.values()) {
    const g = new THREE.BufferGeometry()
    for (const [name, attr] of Object.entries(geo.attributes)) g.setAttribute(name, attr)
    g.setIndex(list)
    // bounds from this piece's own vertices (three would otherwise measure the whole shared buffer)
    box.makeEmpty()
    for (const i of list) box.expandByPoint(v.fromBufferAttribute(pos, i))
    g.boundingBox = box.clone()
    const s = new THREE.Sphere()
    box.getCenter(s.center)
    let r2 = 0
    for (const i of list) r2 = Math.max(r2, s.center.distanceToSquared(v.fromBufferAttribute(pos, i)))
    s.radius = Math.sqrt(r2)
    g.boundingSphere = s
    const m = new THREE.Mesh(g, mesh.material)
    m.name = mesh.name
    m.castShadow = mesh.castShadow
    m.receiveShadow = mesh.receiveShadow
    m.position.copy(mesh.position); m.quaternion.copy(mesh.quaternion); m.scale.copy(mesh.scale)
    m.matrixAutoUpdate = mesh.matrixAutoUpdate
    m.updateMatrix(); m.updateMatrixWorld(true)
    out.push(m)
  }
  return out
}

/** Group instance matrices (world space, from compose) into `size`-metre squares by their position. */
export function tileMatrices(list: THREE.Matrix4[], size: number): THREE.Matrix4[][] {
  const bins = new Map<string, THREE.Matrix4[]>()
  for (const m of list) {
    const k = key(m.elements[12], m.elements[14], size)
    let l = bins.get(k)
    if (!l) bins.set(k, (l = []))
    l.push(m)
  }
  return [...bins.values()]
}
