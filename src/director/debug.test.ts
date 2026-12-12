import assert from 'node:assert/strict'
import { DirectorWatch, panelText } from './debug.ts'

type Fn = (e: never) => void
function fakeGame(zs: { alive: boolean; pos: { x: number; z: number } }[]) {
  const subs: Record<string, Fn[]> = {}
  return {
    subs,
    emit(name: string, e: unknown) { for (const f of subs[name] ?? []) (f as (e: unknown) => void)(e) },
    on(name: string, fn: Fn) { (subs[name] ??= []).push(fn); return () => { subs[name] = subs[name].filter((f) => f !== fn) } },
    player: () => ({ x: 0, z: 0 }), maxHp: () => 100, zombies: () => zs, maxAlive: () => 30,
  }
}

{ // events feed intensity; it decays when nothing is near
  const g = fakeGame([])
  const w = new DirectorWatch(g as never, null)
  g.emit('playerHurt', { dmg: 20, hp: 80 })
  assert.ok(w.intensity.value > 20)
  const before = w.intensity.value
  for (let i = 0; i < 100; i++) w.update(0.1)
  assert.ok(w.intensity.value < before)
  assert.ok(w.hist.length >= 9 && w.hist.length <= 10) // 100 x 0.1 s, float sums
}

{ // a close kill raises intensity, a far one does not
  const g = fakeGame([])
  const w = new DirectorWatch(g as never, null)
  g.emit('zombieKilled', { at: { x: 50, z: 0 } })
  assert.equal(w.intensity.value, 0)
  g.emit('zombieKilled', { at: { x: 1, z: 0 } })
  assert.ok(w.intensity.value > 0)
}

{ // dispose unsubscribes
  const g = fakeGame([])
  const w = new DirectorWatch(g as never, null)
  w.dispose()
  g.emit('playerDowned', { times: 1 })
  assert.equal(w.intensity.value, 0)
}

{ // panel text shows state, strip and log
  const g = fakeGame([{ alive: true, pos: { x: 2, z: 0 } }])
  const w = new DirectorWatch(g as never, null)
  for (let i = 0; i < 30; i++) w.update(0.1)
  const t = panelText(w.out!, w.intensity.value, { secs: w.secs, peaks: w.director.peaks }, ['x'], w.hist)
  assert.match(t, /state BUILD_UP/)
  assert.match(t, /watching only/)
  assert.equal(t.split('\n').length, 6)
}
console.log('director debug ok')
