import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_PREFS, mergePrefs, type Prefs } from '../../src/core/types.ts'

test('settings saved with a marker in the wrong place are read without harm', () => {
  const p = mergePrefs({ ...DEFAULT_PREFS, stamp: '40cec667-8c51-4120-9a69-f3363463ddcc' } as unknown as Partial<Prefs>)
  assert.deepEqual(p.stamp, DEFAULT_PREFS.stamp)
  assert.equal(mergePrefs({ stamp: { ...DEFAULT_PREFS.stamp, motif: 'veena' } }).stamp.motif, 'veena')
  assert.deepEqual(mergePrefs({ shape: { kind: 'rect' } } as unknown as Partial<Prefs>).shape, { ...DEFAULT_PREFS.shape, kind: 'rect' })
})
