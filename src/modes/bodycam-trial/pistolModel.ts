import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { pistolAction, pistolPose } from './pistolMotion.ts'

// Batch by moving part. Local dimensions are millimetres, muzzle along -Z.
function batch(material: THREE.Material) {
  const parts: THREE.BufferGeometry[] = []
  function add(shape: THREE.BufferGeometry, color: number, x: number, y: number, z: number, tilt = 0) {
    const g = shape.index ? shape.toNonIndexed() : shape
    g.rotateX(tilt).translate(x, y, z)
    const rgb = new THREE.Color(color)
    const data = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < data.length; i += 3) rgb.toArray(data, i)
    g.setAttribute('color', new THREE.BufferAttribute(data, 3))
    parts.push(g)
  }
  return {
    add,
    box(color: number, x: number, y: number, z: number, w: number, h: number, d: number, r = 0, tilt = 0) {
      add(r ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d), color, x, y, z, tilt)
    },
    mesh(name: string) {
      const mesh = new THREE.Mesh(mergeGeometries(parts), material)
      mesh.name = name
      parts.length = 0
      return mesh
    },
  }
}

const black = 0x17191a, steel = 0x363e44, edge = 0x63676b, hide = 0x2a2a27, pad = 0x1a1b1c
const rake = -0.19

function upper(material: THREE.Material) {
  const b = batch(material)
  b.box(steel, 0, 19, -62, 29, 27, 192, 4)
  b.box(black, 0, 19, 34, 20, 21, 2, 1)
  for (let i = 0; i < 5; i++) b.box(steel, 0, 13 + 2.4 * i, 35.3, 16, 0.75, 1)
  b.box(black, 0, 32.5, -66, 23, 1, 44)
  b.box(edge, 1, 33, -66, 19, 1, 40)
  b.box(black, 0, 33, 18, 26, 3, 12)
  b.box(black, 0, 36, -146, 4, 7, 10, 1)
  b.box(0xb3c78b, 0, 37, -140, 2.6, 3, 1)
  for (const side of [-1, 1]) {
    b.box(black, side * 7.6, 37, 18, 9, 7, 10, 1)
    b.box(0xe1e2cd, side * 7, 37, 23.2, 2.4, 2.4, 1)
    for (let i = 0; i < 10; i++) {
      b.box(black, side * 14.5, 18, 25 - 3.9 * i, 1, 20, 1.9, 0, 0.22)
    }
    b.box(pad, side * 14.5, 11, -72, 0.7, 1.5, 157)
    for (let i = 0; i < 5; i++) {
      b.box(pad, side * 14.5, 17, -109 - 4 * i, 1, 17, 2, 0, 0.22)
    }
    b.box(edge, side * 12, 32, -67, 0.65, 0.65, 167)
  }
  return b.mesh('Pistol slide')
}

function grip(material: THREE.Material) {
  const b = batch(material)
  b.box(pad, 0, -3, -57, 31, 17, 174, 4)
  b.box(black, 0, -55, 9, 33, 104, 49, 8, rake)
  b.add(new THREE.CylinderGeometry(8, 8, 186, 16), black, 0, 19, -68, Math.PI / 2)
  b.box(black, 0, -41, -42, 14, 5, 50, 2)
  b.box(black, 0, -26, -65, 14, 34, 5, 2, -0.18)
  b.box(pad, 0, -58, 9, 34, 65, 36, 4, rake)
  for (let i = 0; i < 12; i++) {
    b.box(black, -17, -32 - 5 * i, 4 + i, 1, 1, 28)
  }
  b.box(steel, -16, 0, -9, 5, 6, 19, 2)
  return b.mesh('Pistol frame')
}

function glove(material: THREE.Material, side: number) {
  const b = batch(material)
  const offset = side === 1 ? 0 : 14
  b.box(hide, side * (23 + offset), -58, 16 - offset, 38, 78, 86, 18, rake)
  b.box(pad, side * (39 + offset), -56, 22 - offset, 12, 53, 65, 6, rake)
  for (let i = 0; i < 4; i++) {
    b.box(hide, side * (45 + offset), -36 - 13 * i, 9, 6, 9, 36, 3)
  }
  b.box(hide, side * 26, -66, 55 - offset, 60, 62, 72, 27, 0.4)
  for (let i = 0; i < 4; i++) {
    const y = -31 - 18 * i
    const z = -32 - offset + 3 * i
    b.box(hide, side * (22 + offset), y, z + 20, 19, 19, 50, 9)
    b.box(pad, side * (25 + offset), y, z + 10, 17, 14, 24, 6)
    b.box(hide, side * 5, y, z, 50 + offset, 18, 20, 9)
    if (side === 1 && i > 0) {
      b.box(hide, -19, y, z + 11, 16, 17, 35, 8)
      b.box(pad, -26, y, z + 11, 5, 10, 15, 2)
    }
  }
  // Stagger thumbs along the frame, clear of the moving slide.
  if (side === 1) {
    b.box(hide, 2, -31, 47, 55, 38, 35, 16, 0.3)
    b.box(hide, -20, -20, 37, 26, 28, 43, 12, 0.55)
  }
  const x = -23 - offset, y = -15 - offset, z = 12 - offset * 3
  b.box(hide, x, y, z, 22, 23, 59, 10, -0.19)
  b.box(pad, x - 8, y, z + 4, 8, 16, 22, 4, -0.19)
  b.box(hide, x + 2, y + 4, z - 24, 20, 19, 26, 9, 0.08)
  return b.mesh(side === 1 ? 'Trigger hand' : 'Support hand')
}

function sleeve(material: THREE.Material) {
  const b = batch(material)
  // Unit length down local Y. The cuffs stay attached to the moving wrists.
  b.add(new THREE.CylinderGeometry(68, 39, 1, 16), 0x373932, 0, 0.5, 0)
  b.add(new THREE.CylinderGeometry(44, 40, 0.11, 16), black, 0, 0.055, 0)
  for (const y of [0.018, 0.09, 0.17, 0.31, 0.39, 0.6]) {
    const r = 43 + y * 29
    b.add(new THREE.CylinderGeometry(r, r - 3, 0.04, 16), pad, 0, y, 0)
  }
  return b.mesh('Sleeve')
}

export function makePistol() {
  const root = new THREE.Group()
  root.name = 'Bodycam pistol'
  // Compress all camera-space distances equally for clearance near walls.
  // Still in the scene depth buffer, inside both lens and sensor passes.
  root.scale.setScalar(0.00034)
  const gun = new THREE.Group()
  root.add(gun)

  // Camera-space bounce and grazing highlights keep the silhouette readable
  // outside the flashlight cone without adding lights to the hallway.
  const material = new THREE.ShaderMaterial({
    vertexColors: true,
    uniforms: { pulse: { value: 0 } },
    vertexShader: `
      varying vec3 tint, n, eye;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        tint = color;
        n = normalize(normalMatrix * normal);
        eye = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform float pulse;
      varying vec3 tint, n, eye;
      void main() {
        vec3 N = normalize(n), V = normalize(eye);
        vec3 light = normalize(vec3(-.65, .8, -.45));
        float diffuse = max(dot(N, light), 0.);
        float glint = pow(max(dot(N, normalize(light + V)), 0.), 26.);
        float rim = pow(1. - clamp(dot(N, V), 0., 1.), 3.);
        vec3 c = vec3(.84, .93, 1.) * (tint * (.46 + 1.65 * diffuse + 2. * glint) + .026 * rim);
        c += vec3(1., .52, .18) * pulse * (tint * (2. + 9. * diffuse) + .24 * rim);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })

  const slide = upper(material)
  const mag = batch(material)
  mag.box(black, 0, -65, 0, 23, 98, 34, 3)
  mag.box(steel, 0, -114, 0, 34, 10, 49, 3)
  const magazine = mag.mesh('Pistol magazine')
  magazine.rotation.x = rake
  const support = glove(material, -1)
  gun.add(grip(material), slide, magazine, glove(material, 1), support)

  const up = new THREE.Vector3(0, 1, 0)
  const direction = new THREE.Vector3()
  const arms = [-1, 1].map(side => {
    const mesh = sleeve(material)
    root.add(mesh)
    return { side, mesh }
  })
  return {
    root,
    pose(p: ReturnType<typeof pistolPose>, a: ReturnType<typeof pistolAction>) {
      gun.position.set(p.x, p.y, p.z)
      gun.rotation.set(p.pitch, p.yaw, p.roll, 'YXZ')
      material.uniforms.pulse.value = a.flash
      slide.position.z = a.slide
      magazine.position.set(0, -a.magazine * Math.cos(rake), -a.magazine * Math.sin(rake))
      support.position.set(-85 * a.separate, -a.support * Math.cos(rake), -a.support * Math.sin(rake))
      for (const { side, mesh } of arms) {
        const wrist = mesh.position.set(side * 26, -66, side === 1 ? 69 : 55)
        if (side === -1) wrist.add(support.position)
        wrist.applyQuaternion(gun.quaternion).add(gun.position)
        direction.set(side * 250, -380, -26).sub(wrist)
        mesh.scale.y = direction.length()
        mesh.quaternion.setFromUnitVectors(up, direction.normalize())
      }
    },
    dispose() {
      root.removeFromParent()
      root.traverse(child => { if (child instanceof THREE.Mesh) child.geometry.dispose() })
      material.dispose()
    },
  }
}
