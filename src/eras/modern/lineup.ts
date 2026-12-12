// Genre C14: Holdfast's people in a row (?mode=holdfast&lineup): the modern Forge models (recipes/genre/modern/),
// survivors on the left, the dead on the right, each with its kind's pose. Test hook: window.lineup (look(x, dist, yaw)).
import * as THREE from 'three'
import { createStage } from '../../engine/stage.ts'
import { loadCharacter, setDetail, type Character, type Detail } from '../../engine/character.ts'
import { Body } from '../../engine/body.ts'
import { dress } from '../../game/gear.ts'
import { shamble, crawl } from '../../game/poses.ts'
import { Tracker } from '../../genre/track.ts'
import type { ModeHost } from '../../genre/placeholder.ts'

interface Entry { id: string; name: string; kind: string }

export async function runLineup(o: ModeHost): Promise<() => void> {
  const t = new Tracker()
  const st = createStage(o.canvas)
  t.track(st.renderer)
  st.scene.fog = new THREE.FogExp2(0x9aa0a6, 0.01)
  st.scene.background = new THREE.Color(0x9aa0a6)
  const ground = new THREE.Mesh(t.track(new THREE.CircleGeometry(30, 48)), t.track(new THREE.MeshStandardMaterial({ color: 0x55534e, roughness: 1 })))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  st.scene.add(ground)
  const list = (await (await fetch('./eras/modern/models/index.json', { cache: 'no-store' })).json()) as Entry[]
  list.sort((a, b) => (a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind === 'zombie' ? 1 : -1))
  const gap = 1.05, total = (list.length - 1) * gap
  const people: { c: Character; body: Body; e: Entry; seed: number }[] = []
  await Promise.all(list.map(async (e, i) => {
    const c = await loadCharacter(`./eras/modern/models/${e.id}.json`, { lod: true })
    t.track(c.root)
    dress(c, c.meta.gear ?? {})
    c.root.position.set(-total / 2 + i * gap, 0, 0)
    st.scene.add(c.root)
    const body = new Body(c)
    body.play(e.kind === 'zombie' && !e.id.includes('crawler') ? 'Walk_Loop' : 'Idle_Loop', 0, 0.6)
    if (e.id.includes('crawler')) { c.model.rotation.x = 1.42; c.model.position.set(0, 0.16, -0.95) }
    people.push({ c, body, e, seed: (i * 0.37) % 1 })
  }))
  let lookX = 0, dist = 9, yaw = 0, detail: Detail = 'high', time = 0
  const clock = new THREE.Clock()
  let raf = 0
  const frame = () => {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.05, clock.getDelta()); time += dt
    for (const p of people) {
      p.body.update(dt)
      if (p.e.id.includes('crawler')) crawl(p.body, time, p.seed)
      else if (p.e.kind === 'zombie') shamble(p.body, time, p.seed, 1)
      p.c.root.rotation.y = yaw
      setDetail(p.c, detail)
    }
    st.camera.position.set(lookX, 1.45, dist)
    st.camera.lookAt(lookX, 0.95, 0)
    st.renderer.render(st.scene, st.camera)
  }
  const onResize = () => st.resize()
  t.on(window, 'resize', onResize)
  st.resize()
  frame()
  ;(window as unknown as { lineup: unknown }).lineup = {
    people: people.map((p) => p.e.id),
    look: (x: number, d: number, y = 0) => { lookX = x; dist = d; yaw = y },
    detail: (d: Detail) => { detail = d },
    slotX: (i: number) => -total / 2 + i * gap,
    order: list.map((e) => e.id),
  }
  t.later(() => cancelAnimationFrame(raf))
  return () => t.dispose()
}
