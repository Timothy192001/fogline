// Composited layers, no textures, network requests or second WebGL context.
function battlefield(): string {
  let seed = 1944
  const roll = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const row = (n: number, draw: (i: number) => string) => Array.from({length:n}, (_,i) => draw(i)).join('')
  const ruins = row(35, i => {
    const x = i*40, y = 366 - Math.floor(roll()*80)
    return `<path d="M${x} 440V${y}l12 -3 3 8 12 -14 7 12 12 -7v160Z"/><path fill="#e99253" opacity="${roll()}" d="M${x+8} ${y+14}h4v10h-4z"/>`
  })
  const dead = row(53, i => {
    const s = .24 + roll()*.54
    return `<use href="#walker" transform="translate(${i*27} ${429+38*s}) scale(${roll()<.5?-s:s} ${s}) rotate(${roll()*24-12})"/>`
  })
  const sparks = row(76, () => `<path d="M${Math.floor(roll()*1400)} ${Math.floor(roll()*660)}l3 -5" opacity="${roll()}"/>`)
  return `<svg class="front-art" viewBox="0 0 1400 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <radialGradient id="flare"><stop stop-color="#fff4cd"/><stop offset=".19" stop-color="#ffac60"/><stop offset=".48" stop-color="#cb5935" stop-opacity=".68"/><stop offset="1" stop-color="#9a301d" stop-opacity="0"/></radialGradient>
      <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#07121d"/><stop offset=".5" stop-color="#426379"/><stop offset=".68" stop-color="#acb5ac"/><stop offset="1" stop-color="#0a151d"/></linearGradient>
      <path id="walker" d="M-20 0l6 -36 -3 -34 4 -23 7 -6 -3 -14 8 -6 10 3 1 9 -4 8 10 6 9 21 21 -4 5 4 -31 10 -10 -15 4 32 -2 18 9 26 -9 1 -13 -33 -2 -12 -4 22 -6 23ZM-10 -90l-15 30 -6 25 -5 -1 3 -31 17 -28Z"/>
      <g id="mast"><path d="M-8 0l5 -290h7l6 290ZM-49 -265h98v6h-98ZM-35 -238h70v5h-70Z"/><path fill="none" stroke="currentColor" stroke-width="3" d="M-41 -262Q130 -110 411 -184M33 -261Q185 -150 410 -175M-25 -236q63 78 90 142"/></g>
    </defs>
    <rect width="1400" height="600" fill="url(#sky)"/>
    <g class="burn"><ellipse cx="1000" cy="337" rx="510" ry="340" fill="url(#flare)"/><ellipse cx="328" cy="387" rx="280" ry="175" fill="url(#flare)"/></g>
    <g fill="#182533" opacity=".83">${ruins}
      <path fill-rule="evenodd" d="M911 406V248l8 -9 12 -3 36 -113 27 114 13 -5v173ZM937 299h15v-44q-7 -19 -15 0ZM969 299h13v-44q-6 -19 -13 0Z"/>
      <path stroke="#182533" stroke-width="4" d="M967 147V99m-12 12h23"/>
    </g>
    <ellipse cx="1060" cy="405" rx="324" ry="162" fill="url(#flare)"/>
    <g fill="#17212a">${dead}</g>
    <g fill="#080e15" color="#080e15">
      <use href="#mast" transform="translate(235 461) rotate(-12) scale(1.3)"/>
      <use href="#mast" transform="translate(1190 450) rotate(9) scale(-.94 .94)"/>
      <use href="#walker" transform="translate(1030 485) scale(-1.62 1.62) rotate(9)"/>
      <use href="#walker" transform="translate(356 493) scale(1.22 1.22) rotate(-7)"/>
      <path d="M0 390l235 50 220 14 263 32 310 -16 372 -65v195H0Z"/>
      <path stroke="#060a0e" stroke-width="13" d="M5 520L286 334M63 344l173 190M1140 525l199 -200m-160 20 163 202"/>
      <g stroke="#080e15" stroke-width="3" fill="none">${row(36,i=>`<ellipse cx="${i*42}" cy="${487-Math.abs(i-17)*4}" rx="40" ry="32"/>`)} </g>
    </g>
    <g class="cinders" stroke="#ffbe71" stroke-width="2">${sparks}</g>
  </svg>`
}

export function swarmPanel(touch: boolean, launch?: () => void): HTMLElement {
  const el = document.createElement('div')
  el.className = 'overlay front-film'
  el.innerHTML = battlefield() + `<section><small>✦ &nbsp; MASSIVE SWARM &nbsp; ✦</small>
    <h1>FOGLINE</h1>
    ${launch ? '<button type="button">Hold the line</button>' :
    '<strong>THE FIRST LINE</strong><div class="film-track"><i></i></div><span role="status">Assembling the squad</span>'}
    </section><footer>${touch ? 'Drag FIRE to track targets &nbsp; / &nbsp; Pull the stick down to retreat' : 'Hold right click to aim &nbsp; / &nbsp; Hold S to retreat'}</footer>`
  if (launch) el.querySelector('button')!.onclick = () => { el.remove(); launch() }
  return el
}
