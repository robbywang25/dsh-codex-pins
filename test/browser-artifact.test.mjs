import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import * as source from '../pin-store.mjs'

const calls = []
// Access outside the one loader entry fails, including localStorage and the DOM.
const window = new Proxy({
  __ModuleLoader__: { load: (definition) => calls.push(definition) },
}, {
  get(target, key) {
    if (!(key in target)) throw new Error(`Unexpected window access: ${String(key)}`)
    return target[key]
  },
})
runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), { window }, {
  filename: 'client.js', timeout: 1000,
})
assert.equal(calls.length, 1)
assert.equal(calls[0].id, 'dsh-codex-pins')
const plugin = calls[0].factory((name) => {
  throw new Error(`Unexpected require while loading: ${name}`)
})
const browser = plugin.pinStore
const plain = (value) => JSON.parse(JSON.stringify(value))
const a = 'session-aaaaaa'
const b = 'session-bbbbbb'
const c = 'session-cccccc'
const full = Array.from({ length: 50 }, (_, i) => `session-${String(i).padStart(6, '0')}`)

function compare(name, ...args) {
  assert.deepEqual(plain(browser[name](...args)), plain(source[name](...args)), name)
}

test('the shipped artifact loads through ModuleLoader without host or storage access', () => {
  assert.equal(plugin.name, 'dsh-codex-pins')
  assert.deepEqual(plain(plugin.inject), ['sessions'])
  assert.equal(typeof plugin.apply, 'function')
  assert.deepEqual(Object.keys(browser).sort(), Object.keys(source).sort())
  for (const key of ['STORAGE_KEY', 'LEGACY_STORAGE_KEY', 'MAX_PINS']) {
    assert.equal(browser[key], source[key])
  }
  assert.equal(String(browser.SESSION_ID_RE), String(source.SESSION_ID_RE))
})

test('browser and source agree on junk, legacy envelopes and pin limits', () => {
  for (const input of [null, {}, [], 'invalid', [a, a, null, 'x', b], [...full, c]]) {
    compare('normalizePins', input)
    compare('decodeStoredPins', input)
    compare('decodeStoredPins', { v: 1, pinned: input, workspacePinned: ['ignored'] })
  }
})

test('browser and source agree across pin, re-pin, unpin and pruning transitions', () => {
  let pinned = []
  for (const [id, next] of [[a, true], [b, true], [a, true], [c, false], [a, false]]) {
    compare('setPinned', pinned, id, next)
    pinned = browser.setPinned(pinned, id, next).pinned
  }
  for (const id of [c, full[20], 'bad', null, 23, Symbol('invalid')]) {
    compare('setPinned', full, id, true)
    compare('setPinned', full, id, false)
  }
  for (const live of [[], [a, c], new Set([a, c])]) compare('prunePins', [a, b, b, 'x', c], live)
})

test('browser and source preserve title coercion and duplicate-title ambiguity', () => {
  const list = {
    ids: [a, b, c, ...full.slice(0, 4)],
    byId: {
      [a]: { displayTitle: ' Dup ' }, [b]: { title: 'Dup' }, [c]: { title: 'Unique' },
      [full[0]]: { displayTitle: 123 }, [full[1]]: { displayTitle: '', title: 'Fallback' },
      [full[2]]: { title: '  ' },
    },
  }
  const expected = source.titlesToIds(list)
  const actual = browser.titlesToIds(list)
  assert.deepEqual(plain([...actual]), plain([...expected]))
  assert.deepEqual(plain(actual.get('123')), [full[0]])
  for (const title of ['Dup', 'Unique', 'Missing', '123', 'Fallback']) {
    for (const current of [undefined, a, b, c]) {
      assert.equal(browser.sessionIdForTitle(title, actual, current), source.sessionIdForTitle(title, expected, current))
    }
  }
})

test('browser and source agree on relative-time boundaries in both languages', () => {
  const now = 2_000_000_000_000
  for (const age of [-1, 0, 59_999, 60_000, 3_599_999, 3_600_000, 86_400_000, 30 * 86_400_000, 365 * 86_400_000]) {
    for (const lang of ['zh', 'en']) compare('formatPinTime', now - age, lang, now)
  }
  for (const invalid of [undefined, null, NaN, -1, '1']) compare('formatPinTime', invalid, 'en', now)
  for (const fallback of [null, undefined]) compare('formatPinTime', Date.now(), 'en', fallback)
})
