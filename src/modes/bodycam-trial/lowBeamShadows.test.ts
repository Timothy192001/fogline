import assert from 'node:assert/strict'
import { registerBodycamModule } from './modules/lowBeamShadows.ts'
import { registerModules, type BodycamContext } from './registry.ts'

const part = (name: string, castShadow = false, isSkinnedMesh = true) =>
  ({ name, castShadow, isSkinnedMesh, visible: true })
const body = part('body_0_lod'), head = part('body_1_lod'), hidden = part('body_2_lod')
const original = part('body_0_lod', true), full = part('body_0'), extra = part('gear_lod', false, false)
const uniform = part('partner_lod')
hidden.visible = false

function actor(name: string, ...parts: ReturnType<typeof part>[]) {
  return {
    name, visible: true,
    traverseVisible(visit: (mesh: ReturnType<typeof part>) => void) {
      if (this.visible) parts.filter(p => p.visible).forEach(visit)
    },
  }
}
const root = actor('zombie', body, head, hidden, original, full, extra)
const partner = actor('Flashlight partner', uniform)
const light = { name: 'Body flashlight', visible: true, castShadow: true, intensity: 148 }
const shadowMap = { enabled: true }
const entry = { root, alive: true }
const session = (quality: string) => registerModules({
  settings: { quality }, scene: { children: [root, partner] }, renderer: { shadowMap },
  state: { lights: [light], zombies: [entry] },
} as unknown as BodycamContext, '', { './modules/lowBeamShadows.ts': { registerBodycamModule } })

function check(zombie: boolean, mate: boolean) {
  assert.equal(body.castShadow, zombie)
  assert.equal(head.castShadow, zombie)
  assert.equal(uniform.castShadow, mate)
  assert.ok(original.castShadow)
  assert.ok(!full.castShadow && !extra.castShadow && !hidden.castShadow)
}

for (const quality of ['auto', 'medium', 'high']) {
  const other = session(quality)
  other.render(() => check(false, false))
  other.dispose()
}

const low = session('low')
low.render(() => check(true, true))
check(false, false)
entry.alive = false
partner.visible = false
low.render(() => check(true, false))
root.visible = false
partner.visible = true
low.render(() => check(false, true))
root.visible = true
light.intensity = 0
low.render(() => check(false, false))
light.intensity = 148
shadowMap.enabled = false
low.render(() => check(false, false))
shadowMap.enabled = true

// If the renderer throws before after-render, the next draw or disposal
// still has to restore the previous flags, even for a hidden actor.
const fail = () => { throw new Error('draw failed') }
assert.throws(() => low.render(fail))
root.visible = false
low.render(() => check(false, true))
root.visible = true
assert.throws(() => low.render(fail))
low.dispose()
check(false, false)
