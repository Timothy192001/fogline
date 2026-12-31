// Three sends a character to the graphics card the first time it is drawn, all
// in one frame. A zombie walks in behind the player, so that frame is the one
// where they turn round and find it. Spread the work over calm frames instead.
// No three import, so node can test it.
export const WARMUP = {
  // Pixels of texture to send in one frame: a single 1024 map, or several small ones.
  budget: 1024 * 1024,
  // Metres to lower a zombie that is not in the hall yet while it is drawn.
  // Past the lamps' reach and the far plane, so none of it can show.
  sink: 1000,
} as const

export interface Sheet { image?: { width?: number; height?: number } | null }

/** Take the next frame's worth off the front. Always at least one, however large. */
export function nextSheets<T extends Sheet>(waiting: T[], budget: number = WARMUP.budget): T[] {
  let count = 0, pixels = 0
  while (count < waiting.length) {
    const image = waiting[count].image
    pixels += (image?.width ?? 1) * (image?.height ?? 1)
    if (count && pixels > budget) break
    count++
  }
  return waiting.splice(0, count)
}

/** Shaders are built for one exact set of lights. When it changes they are all
 * built again, and that would wait for the next look too. */
export function lightSet(lights: readonly { visible: boolean; castShadow: boolean }[]): string {
  const on = lights.filter(l => l.visible)
  return `${on.length}/${on.filter(l => l.castShadow).length}`
}

interface Part { frustumCulled: boolean }
interface Root { visible: boolean; position: { y: number } }

/** Have the next draw include this body wherever it is. Call the result
 * straight after that draw to put everything back. */
export function forceDraw(root: Root, parts: readonly Part[]): () => void {
  const { visible, position: { y } } = root
  const culled = parts.map(part => part.frustumCulled)
  if (!visible) {
    root.visible = true
    root.position.y = y - WARMUP.sink
  }
  for (const part of parts) part.frustumCulled = false
  return () => {
    root.visible = visible
    root.position.y = y
    parts.forEach((part, i) => { part.frustumCulled = culled[i] })
  }
}
