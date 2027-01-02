interface Fixture {
  name: string
  position: { x: number; z: number }
}

function centreLamp(o: Fixture) {
  return o.name === 'Ceiling lamp' && Math.abs(o.position.x) < 0.001 && Math.abs(o.position.z + 0.3) < 0.001
}

/** The hall and its pendants can arrive on different frames. Only search
 * direct children, in hall space, where the hook never moves with the swing. */
export function followCentreLamp<T extends Fixture>(mount: (lamp: T) => () => void) {
  let current: T | undefined
  let detach: (() => void) | undefined
  return (roots: readonly { name: string; children: readonly T[] }[]) => {
    const hall = roots.find(root => root.name === 'Asylum corridor')
    const lamp = hall?.children.find(centreLamp)
    if (lamp === current) return
    detach?.()
    detach = undefined
    current = lamp
    if (lamp) detach = mount(lamp)
  }
}

type Bend = [reach: number, drop: number, thickness: number]
type Turning = [drop: number, radius: number, tint?: number]

/** One indexed batch. Profiles are in mm down from the existing ceiling hook.
 * The enamel shade flares from 50 to 190 mm over drops of 500 to 620 mm. */
export function chandelierGeometry() {
  const position: number[] = [], color: number[] = [], index: number[] = []

  // Both turned fittings and bent rods are strips of rings. End a strip
  // with a single pole to close a socket or the end of a scroll.
  function strip(yaw: number, sides: number, rows: number,
    section: (row: number) => [x: number, drop: number, radius: number, tilt: number, tint: number]) {
    const c = Math.cos(yaw), s = Math.sin(yaw)
    let previous = 0, count = 0
    for (let i = 0; i < rows; i++) {
      const [x, drop, r, tilt, tint] = section(i)
      const start = position.length / 3, n = r ? sides : 1
      for (let j = 0; j < n; j++) {
        const angle = j * 2 * Math.PI / n
        const across = r * Math.cos(angle), z = r * Math.sin(angle)
        const reach = x + across * Math.cos(tilt)
        position.push((reach * c - z * s) / 1000, (across * Math.sin(tilt) - drop) / 1000,
          (reach * s + z * c) / 1000)
        color.push(tint, tint, tint)
      }
      if (i) for (let j = 0; j < sides; j++) {
        const a = previous + j % count, b = previous + (j + 1) % count
        const d = start + j % n, e = start + (j + 1) % n
        if (a !== b) index.push(a, b, d)
        if (d !== e) index.push(d, b, e)
      }
      previous = start
      count = n
    }
  }

  function turn(yaw: number, reach: number, sides: number, profile: Turning[]) {
    strip(yaw, sides, profile.length, i => {
      const [drop, radius, tint = 0.38] = profile[i]
      return [reach, drop, radius, 0, tint]
    })
  }

  function bend(yaw: number, path: Bend[]) {
    strip(yaw, 6, path.length, i => {
      const [x, drop, radius] = path[i]
      const before = path[Math.max(0, i - 1)], after = path[Math.min(path.length - 1, i + 1)]
      const tilt = Math.atan2(after[0] - before[0], after[1] - before[1])
      return [x, drop, radius, tilt, 0.32]
    })
  }

  // A ferrule on the flex and four bowed stays open around the original wire.
  turn(0, 0, 12, [[62, 5], [72, 32], [88, 34, 0.7], [107, 21], [122, 25], [126, 5]])
  for (let i = 0; i < 4; i++) {
    bend(0.18 + i * Math.PI / 2, [
      [12, 102, 12], [35, 178, 13], [74, 244, 14], [117, 291, 14], [133, 324, 14],
      [133, 353, 14], [118, 381, 14], [86, 401, 14], [32, 417, 15],
    ])
  }
  turn(0, 0, 16, [
    [389, 5], [402, 47], [421, 57, 0.65], [435, 42], [460, 72], [479, 76],
    [492, 69], [501, 81, 0.75], [516, 80], [522, 62],
  ])
  // Rolled band clasping the shade lip.
  turn(0, 0, 24, [[599, 164], [599, 190], [610, 202, 0.65], [627, 201], [631, 179], [618, 177]])

  // A slight turn separates the near and far cups in the axial view.
  for (let i = 0; i < 6; i++) {
    const yaw = 0.12 + i * Math.PI / 3
    bend(yaw, [
      [54, 478, 19], [119, 491, 20], [158, 529, 20], [193, 601, 21],
      [245, 638, 20], [308, 656, 19], [362, 702, 19], [394, 761, 19],
      [436, 797, 20], [487, 806, 21], [543, 793, 20], [584, 757, 19],
      [603, 709, 19], [604, 661, 18],
    ])
    // Forge the return into a smaller inward curl above the long sweep.
    bend(yaw, [
      [207, 615, 15], [231, 561, 15], [268, 517, 15], [312, 503, 15],
      [353, 512, 14], [380, 542, 14], [382, 576, 13], [365, 600, 13],
      [339, 605, 14], [320, 591, 17], [317, 574, 15], [326, 560, 0],
    ])
    // Hollow socket, flared drip tray, knuckle and narrow foot.
    turn(yaw, 604, 10, [
      [540, 0, 0.12], [540, 19, 0.12], [495, 21], [491, 32, 0.65],
      [504, 36], [518, 28], [570, 25], [582, 67], [595, 68, 0.7],
      [613, 40], [619, 19], [638, 34], [654, 32], [666, 23], [676, 16],
    ])
  }
  return { position, color, index }
}
