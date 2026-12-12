#!/usr/bin/env node
// Step 93: every screen at every phone / tablet size, both ways up, saved as jpg in reference/phone/ (one shot.cjs run
// each). Needs a preview server: npm run build && npx vite preview --port 47330 (or pass --port).
//   node tools/shots/phone-gallery.cjs [--port 47330] [--only midwave,day] [--views small,big-land] [--notch]
//     [--init "js"] [--prefix big-] [--out dir] [--jobs 4]
// --notch     also emulate a notch (upright 47 px top / 34 px bottom; on its side 47 px left and right, 21 px bottom)
// --init      JS run before the page (e.g. saved settings); --prefix goes in front of each file name
const { spawn } = require('child_process')
const path = require('path')

const args = process.argv.slice(2)
const flag = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d)
const port = flag('port', 47330)
const out = flag('out', path.join(__dirname, '..', '..', 'reference', 'phone'))
const jobs = Number(flag('jobs', 4))
const prefix = flag('prefix', '')
const init = flag('init', '')
const notch = args.includes('--notch')

// view name in shot.cjs -> file tag
const VIEWS = {
  small: '360x640', 'small-land': '640x360', portrait: '390x844', phone: '844x390',
  big: '430x932', 'big-land': '932x430', tablet: '820x1180', 'tablet-land': '1180x820',
}
const NOTCH = { up: '47,0,34,0', side: '0,47,21,47' }
const sleep = (ms) => `await new Promise((r) => setTimeout(r, ${ms}))`
const ready = `for (let i = 0; i < 120 && document.querySelector('[data-a=play]')?.disabled; i++) ${sleep(500)}`
// each screen: query, js run after loading
const SCREENS = {
  title: { q: '', js: `(async () => { ${ready}; return 'title' })()` },
  mode: { q: '', js: `(async () => { ${ready}; document.querySelector('.panel.menu [data-a=play]').click(); return 'mode' })()` },
  settings: { q: '', js: `(async () => { ${ready}; document.querySelector('.panel.menu [data-a=settings]').click(); return 'settings' })()` },
  pause: { q: '?test', js: `fogline.openPause()` },
  midwave: { q: '?test', js: `(async () => { fogline.horde.debugNextWave(); ${sleep(3000)}; fogline.combat.hud.callout('Mercer', 'Here they come!'); return 'midwave' })()` },
  context: { q: '?test', js: `(async () => { const g = fogline.mgs.guns[0]; fogline.player.pos.copy(g.seat); ${sleep(800)}; return document.querySelector('[data-btn=use]')?.textContent })()` },
  day: { q: '?mode=stand&test', js: `(async () => { for (let i = 0; i < 60 && fogline.state.state !== 'campaignNight'; i++) ${sleep(500)}; fogline.debugDawn(); ${sleep(2500)}; return fogline.state.state })()` },
  end: { q: '?test', js: `(async () => { fogline.gameOver(); ${sleep(1500)}; return 'end' })()` },
}

const only = flag('only', '').split(',').filter(Boolean)
const views = flag('views', '').split(',').filter(Boolean)
const tasks = []
for (const [view, tag] of Object.entries(VIEWS)) {
  if (views.length && !views.includes(view)) continue
  for (const [name, s] of Object.entries(SCREENS)) {
    if (only.length && !only.includes(name)) continue
    const a = [path.join(__dirname, 'shot.cjs'), `${prefix}${name}-${tag}${notch ? '-notch' : ''}`, view, s.js,
      '--port', String(port), '--q', s.q, '--out', out, '--format', 'jpg', '--wait', '5000']
    if (notch) a.push('--notch', NOTCH[view.endsWith('land') || view === 'phone' ? 'side' : 'up'])
    if (init) a.push('--init', init)
    tasks.push(a)
  }
}

let bad = 0
const run = (a) => new Promise((res) => {
  const p = spawn(process.execPath, a, { stdio: ['ignore', 'pipe', 'inherit'] })
  let o = ''
  p.stdout.on('data', (d) => { o += d })
  p.on('close', (code) => {
    const line = o.trim().split('\n').pop() || ''
    let j = {}
    try { j = JSON.parse(line) } catch { /* not json */ }
    if (code || j.errors) bad++
    console.log(`${code || j.errors ? 'FAIL' : 'ok  '} ${a[1]} ${j.js ?? ''}${j.errors ? ' ' + j.errors.join(' | ') : ''}`)
    res()
  })
})
;(async () => {
  const queue = tasks.slice()
  await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) await run(queue.shift()) }))
  console.log(bad ? `${bad} shots failed` : `${tasks.length} shots saved in ${out}`)
  process.exit(bad ? 1 : 0)
})()
