#!/usr/bin/env node
// Phone performance check (plan Step 8): `npm run perf`.
// Builds, starts a preview on its own port, opens phone-size views at Medium quality, reads triangles and
// draw calls from the renderer, writes reference/perf.json, and fails (exit 1) if any view is over the budget
// in reference/perf-budget.json. Headless Chromium draws in software, so frame times are not judged (plan
// rule 4); game ms is written down for information only.
//
//   npm run perf                 build + check
//   npm run perf -- --no-build   use the dist/ that's there
//   npm run perf -- --only front,mid5
//   npm run perf -- --quality low          another tier (writes reference/perf-low.json; the budget is still judged)
//   npm run perf -- --shots /some/dir      also save a screenshot of each view (to compare the look before/after)
const { chromium } = require('playwright')
const { spawn, execSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const argv = process.argv.slice(2)
const only = (() => { const i = argv.indexOf('--only'); return i >= 0 ? argv[i + 1].split(',') : null })()
const PORT = Number(process.env.PERF_PORT || 47339) // PERF_PORT: several checks at once (parallel worktrees)
const flag = (k) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : null }
const QUALITY = flag('quality') || 'medium'
const SHOTS = flag('shots')

// Step 97: busy views. ROUND(n) ends whatever is on and starts round n (the break's clock run out), with the player
// unhurtable so a hard round can't end the game before it's measured; `pre` runs just before it starts, `then` just
// after.
const ROUND = (n, then = '', pre = '') => `new Promise((r) => { const g = fogline, h = g.horde; g.hurt = () => {}; g.input.forceLive = true; const go = () => { if (h.inBreak) { h.wave = ${n - 1}; ${pre}; h.breakT = 0; setTimeout(() => { ${then}; r(1) }, 600) } else { h.debugNextWave(); setTimeout(go, 2500) } }; go() })`
// The headless clock runs slow (a few game seconds a minute), so a round never fills up by itself before it's measured:
// CROWD tops it up to the phone's cap (horde.maxAlive) from the round's own queue (or Last Stand's flow) every 0.3 s,
// put down 6-46 m out in front of the player (walking in), as at the height of a fight.
const CROWD = 'setInterval(() => { const h = fogline.horde, p = fogline.player.pos; if (h.aliveCount >= h.maxAlive) return; if (!h.queue.length && h.flow) h.queue = h.flow.batch(); if (!h.queue.length) return; const was = new Set(h.all.filter((z) => z.alive)); h.spawnOne(); for (const z of h.all) if (z.alive && !was.has(z)) { const a = Math.random(); z.place(p.x + (Math.random() - 0.5) * 50, -6 - a * a * 40, 0) } }, 300)'
// the flamethrower going at the crowd and every zombie alight (as the burn view)
const FLAME = 'const cam = g.stage.camera; setInterval(() => { const d = cam.getWorldDirection(cam.position.clone()); g.combat.onFlame(cam.position.clone().addScaledVector(d, 0.6), d, 0.05); for (const z of h.all) if (z.alive) g.burns.ignite(z) }, 50)'
// Last Stand with every defence socket filled (Step 80: wire, sandbags, mines, petrol, wire, sandbags; the third gun)
// and both petrol pits alight, in the small hours
const DEFENCES = 'const g = fogline; g.input.forceLive = true; g.hurt = () => {}; g.defences = [["wire",0],["sandbags",1],["mines",2],["petrol",3],["petrol",4],["sandbags",5],["gun",6]].map(([id, s]) => ({ s, id, hp: 100 })); g.campaign.defences = g.defences; g.showDefences(); g.defScene.fire.set(3, 60); g.defScene.fire.set(4, 60); g.nightT = 520'

/** The views. `js` runs in the page once the game is up; it may return a promise. */
const VIEWS = [
  { id: 'front', label: 'start, looking out at x 0', js: '1' },
  { id: 'along-left', label: 'along the trench, left', js: 'fogline.player.yaw = Math.PI / 2' },
  { id: 'along-right', label: 'along the trench, right', js: 'fogline.player.yaw = -Math.PI / 2' },
  { id: 'support', label: 'support trench (Step 23), looking along it', js: 'fogline.player.pos.set(-6, -1.66, 40); fogline.player.yaw = -Math.PI / 2' },
  { id: 'comm', label: 'communication trench (Step 23), looking back up it', js: 'fogline.player.pos.set(6, -1.66, 2); fogline.player.yaw = Math.PI' },
  { id: 'hq', label: 'HQ dugout (Step 24), from its door', js: 'fogline.gates.state.openGates.add("hq"); fogline.player.pos.set(-12, -3.4, 45); fogline.player.yaw = Math.PI' },
  { id: 'ruin', label: 'ruined farm (Step 25), inside looking back at the line', js: 'fogline.player.pos.set(-36, 0.3, -64); fogline.player.yaw = Math.PI * 0.8' },
  { id: 'ruin-out', label: 'ruined farm (Step 25), from the wire lane', js: 'fogline.player.pos.set(-22, 0.3, -30); fogline.player.yaw = 0.2' },
  { id: 'over-top', label: 'out of the trench at the x 24 wire lane, looking out', js: 'fogline.player.pos.set(24, 0.2, -4); fogline.player.yaw = 0' },
  // wave 5 is a big push (tanks); each debugNextWave either ends a break or finishes a wave
  // Step 41: a full burn: mid-wave 3, every zombie on fire and the flamethrower going
  { id: 'burn', label: 'mid-wave 3, all burning, flamethrower firing', wait: 6000, js: 'new Promise((r) => { let i = 5; const go = () => { fogline.horde.debugNextWave(); if (--i > 0) setTimeout(go, 2500); else { const g = fogline, cam = g.stage.camera; g.input.forceLive = true; setInterval(() => { const d = cam.getWorldDirection(cam.position.clone()); g.combat.onFlame(cam.position.clone().addScaledVector(d, 0.6), d, 0.05); for (const z of g.horde.all) if (z.alive) g.burns.ignite(z) }, 50); setTimeout(() => r(1), 6000) } }; go() })' },
  // Step 43: the Storm Coil firing into a crowd every 0.3 s (arcs, glow and the borrowed light)
  { id: 'coil', label: 'mid-wave 3, Storm Coil arcs', wait: 6000, js: 'new Promise((r) => { let i = 5; const go = () => { fogline.horde.debugNextWave(); if (--i > 0) setTimeout(go, 2500); else { const g = fogline, cam = g.stage.camera; setInterval(() => { const d = cam.getWorldDirection(cam.position.clone()); g.coilShot(cam.position.clone().addScaledVector(d, 0.8), d) }, 300); setTimeout(() => r(1), 6000) } }; go() })' },
  { id: 'mid5', label: 'mid-wave 5, looking out', wait: 20000, js: 'new Promise((r) => { let i = 9; const go = () => { fogline.horde.debugNextWave(); if (--i > 0) setTimeout(go, 2500); else r(1) }; go() })' },
  // Last Stand (Steps 56-59): a night's small hours, the flow busy, searchable spots out; and from the farm (cupboards, packs)
  { id: 'stand', q: '?mode=stand', label: 'Last Stand, the small hours, looking out', wait: 20000, js: 'fogline.input.forceLive = true; fogline.nightT = 520' },
  // Step 97: the busiest moments
  { id: 'round20', label: 'round 20, the crowd up, looking out', wait: 25000, js: ROUND(20, CROWD) },
  { id: 'gas', label: 'a gas round (12), the gas in, looking out', wait: 25000, js: ROUND(12, CROWD, 'h.nextGas = 12') },
  { id: 'boss', label: 'round 15, the Mudborn up (raised at once), looking out', wait: 25000, js: ROUND(15, CROWD + '; g.raiseBoss()') },
  { id: 'burn20', label: 'round 20, the crowd all burning, flamethrower firing', wait: 25000, js: ROUND(20, CROWD + '; ' + FLAME) },
  { id: 'fogwall', label: 'round 20, the crowd up, the fog wall held mid-roll', wait: 25000, js: ROUND(20, CROWD + '; setTimeout(() => setInterval(() => { g.fogLight.wallT = 8 }, 100), 15000)') },
  { id: 'stand-def', q: '?mode=stand', label: 'Last Stand, every defence placed, pits alight, the small hours, the crowd up', wait: 25000, js: DEFENCES + '; ' + CROWD },
  { id: 'stand-field', q: '?mode=stand', label: 'Last Stand, out by the packs, looking at the farm', wait: 4000, js: 'fogline.input.forceLive = true; fogline.player.pos.set(-28, 0.3, -36); fogline.player.yaw = 0.5' },
]

function sh(cmd) { execSync(cmd, { cwd: root, stdio: 'inherit' }) }

;(async () => {
  if (!argv.includes('--no-build')) sh('npx vite build --logLevel warn')
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' })
  const stop = () => { try { server.kill() } catch { /* gone */ } }
  process.on('exit', stop)
  await new Promise((r) => setTimeout(r, 2500))
  const budgetFile = path.join(root, 'reference/perf-budget.json')
  const budget = JSON.parse(fs.readFileSync(budgetFile, 'utf8'))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const results = {}
  let failed = 0
  for (const v of VIEWS) {
    if (only && !only.includes(v.id)) continue
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
    await ctx.addInitScript((q) => { try { localStorage.setItem('fogline.settings.v1', JSON.stringify({ quality: q })) } catch { /* blocked */ } }, QUALITY)
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.goto(`http://localhost:${PORT}/${v.q ?? '?mode=hold'}`, { timeout: 90000 })
    await page.waitForFunction(() => window.fogline && document.querySelector('#boot')?.hidden, null, { timeout: 90000 })
    await page.waitForTimeout(6000)
    // the characters' simpler models (_lod/_far) stream in after Play: until they're in, setDetail draws the full
    // model, so wait till their count stops growing (3 s the same, at most 40 s) before measuring
    await page.evaluate(() => new Promise((res) => {
      const count = () => { let n = 0; window.fogline.stage.scene.traverse((o) => { if (/_(lod|far)$/.test(o.name)) n++ }); return n }
      let last = -1, same = 0, t = 0
      const iv = setInterval(() => { const n = count(); same = n === last ? same + 1 : 0; last = n; t++; if (same >= 3 || t >= 40) { clearInterval(iv); res(n) } }, 1000)
    }))
    if (v.q === '?mode=stand') await page.waitForFunction(() => window.fogline.state.state === 'campaignNight', null, { timeout: 60000 })
    await page.evaluate(v.js)
    await page.waitForTimeout(v.wait ?? 2500)
    // the heaviest of a few frames
    let tris = 0, calls = 0, ms = 0
    for (let i = 0; i < 4; i++) {
      const s = await page.evaluate(() => { const g = window.fogline; const r = g.stage.renderer.info.render; return { t: r.triangles, c: r.calls, ms: g.frameMs } })
      tris = Math.max(tris, s.t); calls = Math.max(calls, s.c); ms = Math.max(ms, s.ms)
      await page.waitForTimeout(700)
    }
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${v.id}-${QUALITY}.png`) }) }
    const lim = { ...budget.default, ...(budget.views?.[v.id] ?? {}) }
    const over = tris > lim.triangles || calls > lim.calls
    if (over || errors.length) failed++
    results[v.id] = { label: v.label, triangles: tris, calls, gameMsInfoOnly: Math.round(ms * 10) / 10, budget: lim, ok: !over && !errors.length, errors: errors.length ? errors : undefined }
    console.log(`${over || errors.length ? 'OVER' : 'ok  '} ${v.id.padEnd(12)} ${(tris / 1000).toFixed(0).padStart(4)}k tris (budget ${(lim.triangles / 1000).toFixed(0)}k)  ${String(calls).padStart(3)} draws (budget ${lim.calls})${errors.length ? '  ERRORS: ' + errors.join(' | ') : ''}`)
    await ctx.close()
  }
  await browser.close()
  stop()
  if (!only) fs.writeFileSync(path.join(root, QUALITY === 'medium' ? 'reference/perf.json' : `reference/perf-${QUALITY}.json`), JSON.stringify({ when: new Date().toISOString(), tier: QUALITY, viewport: '844x390', results }, null, 2) + '\n')
  console.log(failed ? `perf check FAILED: ${failed} view(s) over budget` : 'perf check passed')
  process.exit(failed ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
