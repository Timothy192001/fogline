import assert from 'node:assert/strict'
import {
  DARK_FACE, FaceSwap, TORCH_FACE, beamProfile, faceRadiance, pickLens, torchFace, torchPower,
  type FaceInput, type LensCandidate,
} from './partnerTorchFace.ts'

// The partner's beam from modules/partner.ts: 42 cd, 0.31 rad, 0.84 penumbra.
const beam = { intensity: 42, rated: 42, on: true, cone: 0.31, penumbra: 0.84 }
const look = (off: number, extra: Partial<FaceInput> = {}) => torchFace({ ...beam, off, facing: Math.cos(off), ...extra })
const centre = (off: number, extra: Partial<FaceInput> = {}) => faceRadiance(look(off, extra), 0)
const BLOOM = 0.32 // BODYCAM_POSTFX.bloom.threshold

// --- The spot cone ---------------------------------------------------------
assert.equal(beamProfile(0, 0.31, 0.84), 1)
assert.equal(beamProfile(0.31, 0.31, 0.84), 0)
assert.equal(beamProfile(1, 0.31, 0.84), 0)
assert.equal(beamProfile(0.1, 0, 0.5), 0, 'no cone, no light')
assert.equal(beamProfile(Number.NaN, 0.31, 0.84), 0)
assert.equal(beamProfile(0.2, 0.31, 0), 1, 'a hard-edged cone is full right to its edge')
for (let off = 0; off < 0.31; off += 0.01) {
  assert.ok(beamProfile(off + 0.01, 0.31, 0.84) <= beamProfile(off, 0.31, 0.84) + 1e-12)
}

// --- Power -------------------------------------------------------------------
assert.equal(torchPower(42, 42, true), 1)
assert.equal(torchPower(21, 42, true), 0.5)
assert.equal(torchPower(0, 42, true), 0)
assert.equal(torchPower(42, 42, false), 0)
assert.equal(torchPower(42, 0, true), 0, 'never divides by an unknown rating')
assert.equal(torchPower(-5, 42, true), 0)
assert.equal(torchPower(1e6, 42, true), TORCH_FACE.maxPower)

// --- Angular falloff ---------------------------------------------------------
// Facing the camera: a single clipped point, far past the bloom threshold.
const head = look(0)
assert.ok(centre(0) > 20, `on axis ${centre(0)}`)
assert.ok(head.spread > 0.85, 'the whole reflector is lit down the axis')
// The point is the bulb: its centre outshines the reflector ring around it.
assert.ok(faceRadiance(head, 0) > 2 * faceRadiance(head, 0.5))
// The blackened ring never glows, so the disc ends inside the casing's rim.
assert.ok(faceRadiance(head, 1) < 1e-3)

// Brightness falls steadily as the partner sweeps across the hall.
let last = Infinity
for (let off = 0; off <= Math.PI / 2 + 1e-9; off += 0.02) {
  const now = centre(off)
  assert.ok(now <= last + 1e-9, `rises at ${off.toFixed(2)}: ${now} > ${last}`)
  last = now
}
// Past the edge of the beam only the bare bulb glimmers, far dimmer.
assert.ok(centre(0.35) < 0.06 * centre(0), `edge of the beam ${centre(0.35)}`)
assert.ok(centre(0.35) > BLOOM, 'still a point just outside the beam')
// Well across the hall the glass is dull: no bloom and no disc.
for (const off of [0.8, 1.0, 1.3, 1.5]) {
  const face = look(off)
  assert.ok(faceRadiance(face, 0) < 0.05 * BLOOM, `dull at ${off}: ${faceRadiance(face, 0)}`)
  assert.ok(face.spread < 0.35, 'the lit spot has shrunk to the bulb')
}
// Seen from behind the glass, nothing at all, whatever the beam does.
for (const facing of [0, -0.2, -1]) {
  assert.deepEqual(look(0, { facing }), DARK_FACE)
}
// Edge-on, the sliver of lens fades out rather than staying a hard line.
assert.ok(centre(0, { facing: 0.04 }) < 0.5 * centre(0, { facing: 0.5 }))

// A narrower cone hides the bulb sooner, so the lens and the beam agree.
assert.ok(centre(0.2, { cone: 0.22 }) < centre(0.2))

// --- Live intensity and an unpowered beam -------------------------------------
assert.ok(Math.abs(centre(0, { intensity: 21 }) - centre(0) / 2) < 1e-9, 'tracks the live intensity')
for (const off of [0, 0.15, 0.5, 1.2]) {
  for (const unpowered of [{ intensity: 0 }, { on: false }, { rated: 0 }]) {
    const face = look(off, unpowered)
    assert.equal(face.core, 0)
    assert.equal(face.fill, 0)
    assert.equal(face.ember, 0)
    for (let r = 0; r <= 1; r += 0.1) assert.equal(faceRadiance(face, r), 0)
  }
}
const flicker = look(0, { intensity: 1e5 })
assert.ok(flicker.core <= TORCH_FACE.maxPower * (TORCH_FACE.core + TORCH_FACE.side) + 1e-9)
assert.deepEqual(look(Number.NaN), DARK_FACE)

// --- Picking the lens among the torch's parts ---------------------------------
const lens: LensCandidate = { radius: 0.023, roundness: 1, depth: 0, offset: 0.004, alignment: 1, plain: true }
const casing: LensCandidate = { radius: 0.095, roundness: 3.65, depth: 0.052, offset: 0.1, alignment: 0, plain: true }
assert.equal(pickLens([casing, lens]), 1)
assert.equal(pickLens([casing]), -1)
assert.equal(pickLens([]), -1)
assert.equal(pickLens([{ ...lens, alignment: -1 }]), -1, 'a disc facing back into the torch')
assert.equal(pickLens([{ ...lens, alignment: 0.5 }]), -1, 'a disc that does not face down the beam')
assert.equal(pickLens([{ ...lens, plain: false }]), -1, 'never an instanced haze or a material array')
assert.equal(pickLens([{ ...lens, radius: 0.2 }]), -1, 'a big disc is not a hand torch lens')
assert.equal(pickLens([{ ...lens, roundness: 2 }]), -1, 'a strap or a label')
assert.equal(pickLens([{ ...lens, depth: 0.02 }]), -1, 'a solid, not a face')
assert.equal(pickLens([{ ...lens, offset: 0.3 }]), -1, 'a disc somewhere else on the body')
assert.equal(pickLens([{ ...lens, offset: 0.03 }, lens]), 1, 'the nearest disc wins')

// --- Lending, restoring and rebinding ----------------------------------------
class Material {
  disposed = 0
  readonly name: string
  private readonly onDispose?: (m: Material) => void
  constructor(name: string, onDispose?: (m: Material) => void) {
    this.name = name
    this.onDispose = onDispose
  }
  dispose() {
    this.disposed++
    this.onDispose?.(this)
  }
}

{
  // Bind, detach, then the partner rejoins with a fresh torch.
  const swap = new FaceSwap<Material>()
  const first = { material: new Material('first lens') }, firstOriginal = first.material
  const faceA = new Material('face A')
  swap.bind(first, faceA)
  assert.equal(first.material, faceA)
  assert.ok(swap.bound && swap.held())
  assert.equal(swap.lens, first)
  swap.bind(first, faceA)
  assert.equal(faceA.disposed, 0, 'binding twice is a no-op')

  const second = { material: new Material('second lens') }, secondOriginal = second.material
  const faceB = new Material('face B')
  swap.bind(second, faceB)
  assert.equal(first.material, firstOriginal, 'the old lens gets its own material back')
  assert.equal(faceA.disposed, 1)
  assert.equal(firstOriginal.disposed, 0, 'and it is still usable')
  assert.equal(second.material, faceB)

  swap.release()
  assert.equal(second.material, secondOriginal)
  assert.equal(faceB.disposed, 1)
  assert.ok(!swap.bound && !swap.held())
  swap.release()
  assert.equal(faceB.disposed, 1, 'releasing twice is harmless')

  // A third torch later still binds cleanly.
  const faceC = new Material('face C')
  swap.bind(first, faceC)
  assert.equal(first.material, faceC)
  swap.release()
  assert.equal(first.material, firstOriginal)
}

{
  // Someone else re-dresses the lens: step aside without clobbering it.
  const swap = new FaceSwap<Material>()
  const slot = { material: new Material('original') }, original = slot.material
  const face = new Material('face')
  swap.bind(slot, face)
  const theirs = new Material('theirs')
  slot.material = theirs
  assert.equal(swap.held(), false)
  assert.equal(slot.material, theirs)
  assert.equal(face.disposed, 1)
  assert.equal(original.disposed, 0)
  swap.release()
  assert.equal(slot.material, theirs)
}

{
  // The partner tears down first and disposes the face, thinking it its own.
  const swap = new FaceSwap<Material>()
  const slot = { material: new Material('original') }, original = slot.material
  let handled = 0
  const face: Material = new Material('face', m => { if (swap.ownerDisposed(m)) handled++ })
  swap.bind(slot, face)
  face.dispose()
  assert.equal(handled, 1)
  assert.equal(slot.material, original, 'the original is back on the lens')
  assert.equal(original.disposed, 1, 'and released as the owner meant')
  assert.ok(!swap.bound)
  swap.release()
  assert.equal(original.disposed, 1)
  assert.equal(face.disposed, 1)

  // Our own release raises the same event, which must not be taken for theirs.
  const again = { material: new Material('again') }, kept = again.material
  const own: Material = new Material('own', m => { if (swap.ownerDisposed(m)) handled++ })
  swap.bind(again, own)
  swap.release()
  assert.equal(handled, 1)
  assert.equal(again.material, kept)
  assert.equal(kept.disposed, 0)
  assert.equal(own.disposed, 1)
  assert.equal(swap.ownerDisposed(own), false, 'a stale face is ignored')
}
