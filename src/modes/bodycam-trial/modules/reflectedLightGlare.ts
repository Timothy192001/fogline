// The wall return is a spotlight for shading, but has no bulb for the
// camera to see. Glare ranks visible spots before bounce moves its light,
// so even last frame's return can steal the partner's sightline query.
interface Light {
  readonly name: string
  readonly isSpotLight?: boolean
  visible: boolean
}

export interface ReflectedLightHooks {
  order: number
  onBeforeRender(state: { lights: readonly Light[] }): void
  dispose(): void
}

const GLARE_ORDER = 50
const BRACKET = 1e-3 // same narrow interval as phoneSight's HUD hooks

export function registerBodycamModule(api: { register(hooks: ReflectedLightHooks): void }): void {
  // Keep references, not indices. Lights may join or leave the list, and
  // a previously hidden light belongs to whoever hid it.
  const hidden: Light[] = []
  let disposed = false

  function restore() {
    for (const light of hidden) light.visible = true
    hidden.length = 0
  }

  function dispose() {
    disposed = true
    restore()
  }

  api.register({
    order: GLARE_ORDER - BRACKET,
    onBeforeRender({ lights }) {
      if (disposed) return
      restore() // recover if the previous frame stopped between the hooks
      for (const light of lights) {
        if (light.name !== 'Flashlight bounce' || !light.isSpotLight || !light.visible) continue
        hidden.push(light)
        light.visible = false
      }
    },
    dispose,
  })
  // Restore before bounce (60) and the floor mirror (95). Even one draw
  // with fewer lights would change the renderer's shader variants.
  api.register({
    order: GLARE_ORDER + BRACKET,
    onBeforeRender: restore,
    dispose,
  })
}
