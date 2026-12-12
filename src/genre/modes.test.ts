import assert from 'node:assert/strict'
import { GENRE, visibleModes, genreFlags, genreModeFromQuery } from './modes.ts'

assert.equal(GENRE.showUnfinished, false, 'unfinished modes hidden on the live game')
assert.deepEqual(visibleModes(genreFlags('')), [], 'nothing ready yet: no cards')
assert.deepEqual(visibleModes(genreFlags('?genre=all')).map((c) => c.id), ['holdfast', 'endure', 'chronicle'])
assert.ok(visibleModes(genreFlags('?genre=all')).every((c) => c.early))
const t = { showUnfinished: false, modes: { ...GENRE.modes, endure: { ...GENRE.modes.endure, ready: true } } }
assert.deepEqual(visibleModes(genreFlags('', t), t).map((c) => [c.id, c.early]), [['endure', false]])
assert.equal(genreFlags('', { ...GENRE, showUnfinished: true }).showAll, true)
assert.equal(genreModeFromQuery('?mode=holdfast'), 'holdfast')
assert.equal(genreModeFromQuery('?mode=chronicle&debug'), 'chronicle')
assert.equal(genreModeFromQuery('?mode=endure'), 'endure')
assert.equal(genreModeFromQuery('?mode=hold'), null)
assert.equal(genreModeFromQuery('?mode=blight'), null)
console.log('genre modes ok')
