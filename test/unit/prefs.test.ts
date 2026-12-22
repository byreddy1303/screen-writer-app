import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_PREFS, mergePrefs, type Prefs } from '../../src/core/types.ts'

test('settings saved with a marker in the wrong place are read without harm', () => {
  const p = mergePrefs({ ...DEFAULT_PREFS, stamp: '40cec667-8c51-4120-9a69-f3363463ddcc' } as unknown as Partial<Prefs>)
  assert.deepEqual(p.stamp, DEFAULT_PREFS.stamp)
  assert.equal(mergePrefs({ stamp: { ...DEFAULT_PREFS.stamp, motif: 'veena' } }).stamp.motif, 'veena')
  assert.deepEqual(mergePrefs({ shape: { kind: 'rect' } } as unknown as Partial<Prefs>).shape, { ...DEFAULT_PREFS.shape, kind: 'rect' })
})

test('settings from 1.4.0 are kept: its shape pen, its waves, its free-form colour', () => {
  const p = mergePrefs({ tool: 'area', shape: { color: '#0f8a5f', size: 6, alpha: 1, kind: 'loops', fill: true, pen: 'chalk', waves: 9, height: 22 }, area: { color: '#ff9ccb', alpha: 0.5 }, scribble: false } as unknown as Partial<Prefs>)
  assert.equal(p.tool, 'area'); assert.deepEqual(p.shape, { ...DEFAULT_PREFS.shape, color: '#0f8a5f', size: 6, kind: 'loops', fill: true, pen: 'chalk', waves: 9, height: 22 }); assert.deepEqual(p.area, { color: '#ff9ccb', alpha: 0.5 }); assert.equal(p.scribble, false)
  assert.equal(mergePrefs({ tool: 'ball' }).scribble, true)
})
