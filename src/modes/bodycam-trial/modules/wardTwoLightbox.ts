import * as THREE from 'three'
import { decayNoise, generator } from '../asylum.ts'
import { meterBeam } from '../asylumMaterials.ts'
import type { BodycamAPI } from '../registry.ts'
import { followFigure, lens, lightboxMetal, shelfHeight, type Shelf } from '../wardTwoLightbox.ts'

// Measure in the parent's frame. The carving's arm and staff project well
// past the plinth overhead, outside the height swept by the cabinet.
function baseBounds(figure: THREE.Object3D) {
  if (!(figure instanceof THREE.Mesh)) return
  const positions = figure.geometry.getAttribute('position')
  if (!positions) return
  if (figure.matrixAutoUpdate) figure.updateMatrix()
  const p = new THREE.Vector3()
  const bounds = new THREE.Box3()
  for (let i = 0; i < positions.count; i++) {
    p.fromBufferAttribute(positions, i).applyMatrix4(figure.matrix)
    if (p.y <= shelfHeight + 0.58) bounds.expandByPoint(p)
  }
  const { min, max } = bounds
  return { minX: min.x, maxX: max.x, minZ: min.z, maxZ: max.z }
}

function hardware(shelf: Shelf) {
  const sheet = lightboxMetal(shelf)
  const geometry = new THREE.BufferGeometry()
  for (const key of ['position', 'normal', 'color', 'uv'] as const) {
    geometry.setAttribute(key, new THREE.Float32BufferAttribute(sheet[key], key === 'uv' ? 2 : 3))
  }
  geometry.setIndex(sheet.index)
  const grit = new THREE.DataTexture(decayNoise(128), 128, 128)
  grit.wrapS = grit.wrapT = THREE.RepeatWrapping
  grit.magFilter = THREE.LinearFilter
  grit.minFilter = THREE.LinearMipmapLinearFilter
  grit.generateMipmaps = grit.needsUpdate = true
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, map: grit, roughness: 0.68, metalness: 0.32,
  })
  material.onBeforeCompile = shader => {
    // The builder's UVs are metres. Concentrate flaked enamel and exposed
    // steel on the folded edges, leaving broad, quieter areas on the panels.
    shader.vertexShader = 'varying float vHeight;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeight = position.y;')
    shader.fragmentShader = 'varying float vHeight;\n' + meterBeam(shader.fragmentShader)
      .replace('#include <map_fragment>', '')
      .replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        vec3 tarnish = texture2D(map, vMapUv * 2.4).rgb;
        vec3 pit = texture2D(map, vMapUv * 12.0).rgb;
        float seam = min(abs(vHeight - 0.433), abs(vHeight - 0.515));
        seam = min(seam, min(abs(vHeight), abs(vHeight - 0.04)));
        float wear = 0.47 * tarnish.r + 0.53 * pit.g
                   + 0.20 * (1.0 - smoothstep(0.0, 0.017, seam));
        diffuseColor.rgb *= vec3(1.0, 0.94, 0.82) * (0.41 + tarnish.b * 0.8 + pit.r * 0.32);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.047, 0.018), smoothstep(0.71, 0.78, wear));
        float bare = smoothstep(0.78, 0.81, wear);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.29, 0.24), bare);
      `)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.58 + 0.26 * pit.b - 0.32 * bare;')
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

// Paint the mask into the diffuser so the ink blocks both backlight and
// reflected light, with a single depth sample even at grazing angles.
function diffuserMap() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 288
  const g = canvas.getContext('2d')!
  const wash = g.createRadialGradient(256, 134, 32, 256, 134, 301)
  wash.addColorStop(0, '#fffef8')
  wash.addColorStop(0.78, '#ebe9df')
  wash.addColorStop(1, '#a9a18c')
  g.fillStyle = wash
  g.fillRect(0, 0, 512, 288)
  const random = generator(224)
  for (let y = 0; y < 288; y += 32) {
    const rib = g.createLinearGradient(0, y, 0, y + 32)
    rib.addColorStop(0, 'rgba(46,37,24,0.41)')
    rib.addColorStop(0.08, 'rgba(46,37,24,0.19)')
    rib.addColorStop(0.22, 'rgba(46,37,24,0)')
    rib.addColorStop(0.81, 'rgba(255,255,255,0.04)')
    rib.addColorStop(1, 'rgba(255,255,255,0.75)')
    g.fillStyle = rib
    g.fillRect(0, y, 512, 32)
  }
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = 'rgba(55,39,18,0.19)'
    const x = 256 + (random() < 0.5 ? -1 : 1) * 256 * (1 - random() ** 3)
    g.fillRect(x, random() * 288, 0.5 + random() * 1.6, random() * 3)
  }
  // A broad crown, clipped terminal and flat foot survive the wide lens.
  g.fillStyle = '#000'
  g.beginPath()
  g.moveTo(197, 115)
  g.bezierCurveTo(198, 78, 223, 60, 258, 60)
  g.bezierCurveTo(292, 60, 315, 78, 315, 108)
  g.bezierCurveTo(315, 142, 290, 154, 249, 190)
  g.lineTo(317, 190)
  g.lineTo(317, 224)
  g.lineTo(197, 224)
  g.lineTo(197, 194)
  g.lineTo(256, 141)
  g.bezierCurveTo(268, 130, 277, 122, 277, 110)
  g.bezierCurveTo(277, 85, 237, 85, 234, 118)
  g.closePath()
  g.fill()
  const texture = new THREE.CanvasTexture(canvas)
  texture.anisotropy = 4
  return texture
}

function diffuser(shelf: Shelf) {
  const map = diffuserMap()
  const material = new THREE.MeshLambertMaterial({
    color: 0xfffdf5, emissive: 0xfff9eb, emissiveIntensity: 0.046, map,
  })
  // Compress the light incident on the milk glass *before* applying the
  // mask. Otherwise bright beam samples bleed through the 2's mip edges.
  material.onBeforeCompile = shader => {
    shader.fragmentShader = meterBeam(shader.fragmentShader)
      .replace('#include <map_fragment>', '')
      .replace('#include <opaque_fragment>', /* glsl */ `
        vec3 mask = texture2D(map, vMapUv).rgb;
        outgoingLight = (1.12 * outgoingLight / (1.12 + outgoingLight)) * mask;
        #include <opaque_fragment>
      `)
  }
  const geometry = new THREE.PlaneGeometry(lens.width, lens.height)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Ribbed ward glass'
  mesh.receiveShadow = true
  mesh.rotation.y = shelf.angle
  const inset = shelf.thickness / 2 - 0.014
  mesh.position.set(inset * Math.sin(shelf.angle), lens.y, shelf.centre + inset * Math.cos(shelf.angle))
  return mesh
}

function mount(hall: THREE.Object3D, shelf: Shelf) {
  const root = new THREE.Group()
  root.name = 'Ward 2 lightbox'
  root.position.set(shelf.back, shelfHeight, shelf.z)
  root.rotation.y = -Math.PI / 2
  const face = diffuser(shelf)
  const metal = hardware(shelf)
  root.add(metal, face)
  hall.add(root)
  return () => {
    root.removeFromParent()
    for (const mesh of [metal, face]) {
      mesh.geometry.dispose()
      mesh.material.map?.dispose()
      mesh.material.dispose()
    }
  }
}

export function registerBodycamModule({ scene, register }: BodycamAPI) {
  const sync = followFigure(baseBounds, mount)
  register({
    onBeforeRender() { sync(scene.children) },
    dispose() { sync([]) },
  })
}
