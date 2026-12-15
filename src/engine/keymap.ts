// Desktop key bindings (plan Step 17): every action has one key you can change in Settings > Controls,
// plus a few fixed extras (arrow keys, Ctrl for crouch, 1 / 2 to swap) that always work. Plain code, tested.

export type KeyAction =
  | 'forward' | 'back' | 'left' | 'right' | 'sprint' | 'jump' | 'crouch' | 'prone'
  | 'reload' | 'use' | 'swap' | 'melee' | 'grenade' | 'shoulder' | 'view' | 'pause' | 'inventory' | 'map'

/** In the order Settings lists them, with what the row says. */
export const KEY_ACTIONS: [KeyAction, string][] = [
  ['forward', 'Forward'], ['back', 'Back'], ['left', 'Left'], ['right', 'Right'],
  ['sprint', 'Run'], ['jump', 'Jump / vault'], ['crouch', 'Crouch (hold: prone; at a run: slide)'], ['prone', 'Prone'], ['reload', 'Reload'],
  ['use', 'Use / take'], ['swap', 'Swap gun'], ['melee', 'Melee'], ['grenade', 'Grenade'],
  ['shoulder', 'Swap shoulder'], ['view', 'First person / over the shoulder'], ['pause', 'Pause'], ['inventory', 'Inventory'], ['map', 'Field map'],
]

export const DEFAULT_KEYS: Record<KeyAction, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', jump: 'Space',
  crouch: 'KeyC', prone: 'KeyZ', reload: 'KeyR', use: 'KeyE', swap: 'KeyQ', melee: 'KeyV', grenade: 'KeyG',
  shoulder: 'KeyX', view: 'KeyT', pause: 'KeyP', inventory: 'KeyI', map: 'KeyM',
}

/** Keys that always do their action whatever the bindings say. Escape always pauses (browsers need it). */
export const FIXED_KEYS: Partial<Record<KeyAction, string[]>> = {
  forward: ['ArrowUp'], back: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
  sprint: ['ShiftRight'], crouch: ['ControlLeft'], use: ['KeyF'], swap: ['Digit1', 'Digit2'], pause: ['Escape'], inventory: ['Tab'],
}

/** Keys that can't be bound (Escape opens the pause menu and frees the mouse in every browser). */
export const UNBINDABLE = new Set(['Escape', 'MetaLeft', 'MetaRight', 'Tab'])

/** The bindings in use: defaults with the saved changes on top (unknown actions in a save are ignored). */
export function resolveKeys(saved: Partial<Record<string, string>> | undefined): Record<KeyAction, string> {
  const out = { ...DEFAULT_KEYS }
  if (saved) for (const [a] of KEY_ACTIONS) { const c = saved[a]; if (typeof c === 'string' && c) out[a] = c }
  return out
}

/** Bind `code` to `action`. If another action had that key it takes this action's old key (a swap),
 *  so no action is ever left without a key. Returns the new bindings (the input isn't changed). */
export function rebind(keys: Record<KeyAction, string>, action: KeyAction, code: string): Record<KeyAction, string> {
  if (UNBINDABLE.has(code)) return keys
  const out = { ...keys }
  const old = out[action]
  for (const [a] of KEY_ACTIONS) if (a !== action && out[a] === code) out[a] = old
  out[action] = code
  return out
}

/** code → actions, for the input to look up each key press. */
export function codeTable(keys: Record<KeyAction, string>): Map<string, KeyAction[]> {
  const m = new Map<string, KeyAction[]>()
  const add = (c: string, a: KeyAction) => { const l = m.get(c); if (l) { if (!l.includes(a)) l.push(a) } else m.set(c, [a]) }
  for (const [a] of KEY_ACTIONS) add(keys[a], a)
  for (const [a, cs] of Object.entries(FIXED_KEYS) as [KeyAction, string[]][]) {
    // a fixed extra gives way when the player bound that key to something else
    for (const c of cs) if (!KEY_ACTIONS.some(([b]) => b !== a && keys[b] === c)) add(c, a)
  }
  return m
}

/** A key's name as the player knows it: KeyE → E, ShiftLeft → Shift, Mouse1 → Middle mouse. */
export function keyName(code: string): string {
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6)
  const named: Record<string, string> = {
    Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R-Shift', ControlLeft: 'Ctrl', ControlRight: 'R-Ctrl',
    AltLeft: 'Alt', AltRight: 'R-Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    Escape: 'Esc', Enter: 'Enter', Backspace: 'Backspace', CapsLock: 'Caps', Backquote: '`', Minus: '-', Equal: '=',
    BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\',
  }
  return named[code] ?? code
}
