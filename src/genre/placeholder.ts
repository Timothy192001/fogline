// Genre plan Step A1: the "coming soon" panel a mode shows until it is built. Loaded lazily with its mode.

export interface ModeHost { canvas: HTMLCanvasElement; ui: HTMLElement; progress: (f: number) => void; quit: () => void }

export function comingSoon(o: ModeHost, title: string, text: string): () => void {
  const el = document.createElement('div')
  el.className = 'overlay title'
  el.innerHTML = `<section class="panel menu"><h1>${title}</h1><p class="sub">${title}: coming soon</p><p>${text}</p><div class="main"><button data-a="back">Back</button></div></section>`
  el.querySelector('[data-a=back]')!.addEventListener('click', o.quit)
  o.ui.append(el)
  return () => el.remove()
}

/** ?mode=endure until Phase D (its start gate is closed): Endure will run inside the normal Game. */
export async function enterEndure(o: ModeHost): Promise<void> {
  o.progress(1)
  comingSoon(o, 'Endure', 'Alone on the line. How many days? Coming soon.')
}
