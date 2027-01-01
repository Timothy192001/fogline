// File numbers in public/audio, grouped by the weight and rasp of each
// recording. Keep the low, middle and high voices distinct through a charge.
const takes: Record<string, number[][]> = {
  gurgle: [[6, 3], [4, 5], [1, 2]],
  groan: [[7, 8, 9], [2, 3, 4], [1, 5, 6]],
  screech: [[3, 4], [2, 5], [1, 6, 7]],
  zattack: [[3, 5], [2, 4], [1, 6]],
  zpain: [[3, 4], [2, 6], [1, 5]],
  zdie: [[2, 4], [5], [1, 3]],
}

/** Group by the original file number before dropping failed downloads.
 * An empty group falls back to the ordinary bank of surviving clips. */
export function voiceTakes<T>(name: string, decoded: PromiseSettledResult<T>[]) {
  return takes[name]?.map(group => group.flatMap(n => {
    const result = decoded[n - 1]
    return result?.status === 'fulfilled' ? [result.value] : []
  }))
}

/** Tied to the model, independent of download order. The small rate shift
 * also distinguishes the three actors when using synthesized cries. */
export class ZombieVoice {
  readonly register: number
  readonly rate: number
  private last = new Map<string, number>()

  constructor(model: string) {
    this.register = model === 'rb_zombie_2' ? 0 : model === 'rb_zombie_3' ? 2 : 1
    this.rate = [0.9, 1, 1.1][this.register]
  }

  // Sample uniformly from all but this actor's previous take for this cue.
  pick<T>(name: string, list: T[], roll: number): T {
    const previous = this.last.get(name)
    const skip = previous !== undefined && previous < list.length && list.length > 1
    let index = Math.floor(roll * (list.length - Number(skip)))
    if (skip && index >= previous) index++
    this.last.set(name, index)
    return list[index]
  }
}
