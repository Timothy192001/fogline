import * as THREE from 'three'
import { aliasBones } from '../../../engine/rigmap.ts'
import { CONTACT_BONES, ContactFrame, MAX_PATCHES, type ContactFloor, type ContactPose } from '../actorContact.ts'
import type { BodycamAPI } from '../registry.ts'

// Both corridors have a flat receiver. The scaffold tiles share a single
// batch with walls and trim, while the asylum has a separate floor slab.
const tiles: ContactFloor = { minX: -2.25, maxX: 2.25, minZ: -8, maxZ: 5, y: 0 }

function receiver(scene: THREE.Scene, slab: ContactFloor, bounds: THREE.Box3) {
  for (const room of scene.children) {
    if (!room.visible) continue
    if (room.name === 'Trial corridor') return tiles
    if (room.name !== 'Asylum corridor') continue
    const floor = room.getObjectByName('Asylum floor')
    if (!(floor instanceof THREE.Mesh) || !floor.visible || !floor.material.visible) continue
    floor.updateWorldMatrix(true, false)
    bounds.setFromObject(floor)
    slab.minX = bounds.min.x
    slab.maxX = bounds.max.x
    slab.minZ = bounds.min.z
    slab.maxZ = bounds.max.z
    slab.y = bounds.max.y
    return slab
  }
}

function activeSkeleton(root: THREE.Object3D, scene: THREE.Scene, camera: THREE.Camera) {
  for (let node: THREE.Object3D | null = root; node !== scene; node = node.parent) {
    if (!node?.visible) return
  }
  let skeleton: THREE.Skeleton | undefined
  let casts = false
  // A hidden high-detail mesh may still have castShadow set. Conversely
  // a non-casting accessory doesn't mean the whole character needs help.
  root.traverseVisible(node => {
    if (!(node instanceof THREE.SkinnedMesh) || !camera.layers.test(node.layers)) return
    const m = node.material
    if (Array.isArray(m) ? !m.some(part => part.visible) : !m.visible) return
    if (node.castShadow) casts = true
    skeleton ??= node.skeleton
  })
  if (!casts) return skeleton
}

function bind(skeleton: THREE.Skeleton) {
  const bones = aliasBones(new Map(skeleton.bones.map(b => [b.name, b])))
  const pose: ContactPose = {}
  const samples: { bone: THREE.Bone; position: THREE.Vector3 }[] = []
  for (const name of CONTACT_BONES) {
    const bone = bones.get(name)
    if (!bone) continue
    const position = new THREE.Vector3()
    pose[name] = position
    samples.push({ bone, position })
  }
  return { samples, pose }
}

function makeBatch() {
  const geometry = new THREE.PlaneGeometry().rotateX(-Math.PI / 2)
  const material = new THREE.ShaderMaterial({
    transparent: true, depthTest: true, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: /* glsl */ `
      varying vec2 local;
      varying float strength;
      void main() {
        local = uv * 2.0 - 1.0;
        // As in engine/contact, the plane has no height, leaving Y scale
        // available for opacity without a second dynamic buffer.
        strength = instanceMatrix[1].y;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 local;
      varying float strength;
      void main() {
        float rim = max(0.0, 1.0 - dot(local, local));
        float soft = rim * rim;
        gl_FragColor = vec4(0.0, 0.0, 0.0, strength * soft * (0.6 + 0.4 * soft));
      }
    `,
  })
  const mesh = new THREE.InstancedMesh(geometry, material, MAX_PATCHES)
  mesh.name = 'Actor contacts'
  mesh.userData.bodycamNoCollide = true
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.renderOrder = -1 // darken the floor before the flashlight haze
  mesh.count = 0
  return mesh
}

export function registerBodycamModule({ scene, camera, register }: BodycamAPI) {
  const batch = makeBatch()
  const rigs = new WeakMap<THREE.Skeleton, ReturnType<typeof bind>>()
  const frame = new ContactFrame()
  const transform = new THREE.Matrix4(), scale = new THREE.Vector3()
  const bounds = new THREE.Box3(), slab = { ...tiles }

  function sample(root: THREE.Object3D, floor: ContactFloor) {
    if (frame.count >= MAX_PATCHES) return
    const skeleton = activeSkeleton(root, scene, camera)
    if (!skeleton) return
    let rig = rigs.get(skeleton)
    if (!rig) {
      rig = bind(skeleton)
      rigs.set(skeleton, rig)
    }
    for (const { bone, position } of rig.samples) bone.getWorldPosition(position)
    frame.add(rig.pose, floor)
  }

  register({
    order: 30,
    onInit() { scene.add(batch) },
    onBeforeRender({ zombies }) {
      // Rebuild from the final pose after animation and physics. No history
      // to trail a lifted boot or survive a teleport, detail change or exit.
      frame.clear()
      const floor = receiver(scene, slab, bounds)
      if (floor) {
        for (const { root } of zombies) sample(root, floor)
        const partner = scene.children.find(node => node.name === 'Flashlight partner')
        if (partner) sample(partner, floor)
      }
      batch.count = frame.count
      batch.visible = frame.count > 0
      if (!batch.visible) return
      for (let i = 0; i < frame.count; i++) {
        const p = frame.patches[i]
        transform.makeRotationY(p.yaw).scale(scale.set(p.width, p.opacity, p.length))
        transform.setPosition(p.x, p.y + 0.003, p.z)
        batch.setMatrixAt(i, transform)
      }
      batch.instanceMatrix.needsUpdate = true
    },
    dispose() {
      batch.removeFromParent()
      batch.dispose()
      batch.geometry.dispose()
      batch.material.dispose()
    },
  })
}
