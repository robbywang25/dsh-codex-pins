import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import { STORAGE_KEY, LEGACY_STORAGE_KEY } from '../pin-store.mjs'

const browser = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const [a, b, c] = ['session-aaaaaa', 'session-bbbbbb', 'session-cccccc']
const button = '.dsh-codex-pins-row-btn'
const panel = '[data-dsh-codex-pins-split]'
const hidden = item => item.hasAttribute('data-dsh-codex-pins-hidden')
const pinnedRows = '.dsh-codex-pins-row'
const pack = pinned => JSON.stringify({ v: 1, pinned })

// Actual browser entry and real DOM observers, synthetic snapshots only.
// The fixture preserves the two host generations' different list seats,
// row identities and navigation methods. No running Harness profile needed.
function mount(t, { modern = true, pins = [a], selected = a, phase = 'ready',
  storage = pack(pins), legacy, denied, scopedOnly = false, rejectOpen = false, lang = 'en' } = {}) {
  const { window } = new JSDOM('<main><div class="root"><div class="listArea"><div class="treeBody">' +
    '<div class="list" role="tree"><div class="groupSection"></div></div></div></div></div></main>',
    { url: 'https://example.invalid/' })
  const { document, HTMLElement, navigator, MutationObserver, localStorage } = window
  const frames = []
  const cleanup = []
  const opened = []
  const seat = document.querySelector('.listArea')
  const tree = document.querySelector('[role=tree]')
  const group = document.querySelector('.groupSection')
  if (modern) seat.dataset.sidebarListArea = ''
  const list = { phase, ids: [a, b, c], byId: {} }
  if (!modern) list.current = selected
  for (const id of list.ids) {
    const title = id === c ? 'Separate' : 'Duplicate'
    list.byId[id] = { id, displayTitle: title, retainedBy: id === selected ? { mainView: 1 } : {} }
    const row = document.createElement('div')
    row.setAttribute('role', 'treeitem')
    row.className = 'css_sessionRow'
    if (modern) row.dataset.rowKey = 'session:' + id
    row.setAttribute('aria-selected', String(id === selected))
    row.innerHTML = '<span class="slot"></span><span class="title">' + title +
      '</span><span class="rowActions"><button>menu</button></span>'
    group.append(row)
  }
  const items = [...group.children]
  if (storage !== null) localStorage.setItem(STORAGE_KEY, storage)
  if (legacy != null) localStorage.setItem(LEGACY_STORAGE_KEY, legacy)
  if (denied) window.Storage.prototype[denied] = () => { throw new Error('unavailable') }
  const snapshot = () => JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]').pinned || []
  let notify = () => {}, plugin, header
  window.__ModuleLoader__ = { load(entry) { plugin = entry.factory(() => { throw Error('unexpected import') }) } }
  const frame = fn => { frames.push(fn); return frames.length }
  runInNewContext(browser, { window, document, navigator, HTMLElement, MutationObserver,
    requestAnimationFrame: frame, setTimeout, clearTimeout }, { timeout: 1000 })
  const sessions = { list: { getSnapshot: () => list, subscribe(fn) {
    notify = fn
    return () => { notify = () => {} }
  } } }
  if (!modern) sessions.open = id => opened.push(id)
  const workspace = { openSession: id => {
    if (rejectOpen) return Promise.reject(new Error('not connected'))
    return opened.push(id)
  } }
  const ctx = {
    sessions, locale: { getLocale: () => ({ active: lang }) },
    get: key => modern && !scopedOnly && key === 'uiWorkspace' ? workspace : undefined,
    effect(fn) { cleanup.push(fn()) },
    inject(keys, fn) {
      if (keys.includes('uiWorkspace') && modern) fn({ ...ctx, uiWorkspace: workspace })
      if (keys.includes('slots')) fn({ ...ctx, slots: {
        inject(_, build) { return build() },
        register(config) { header = config.inject(); return () => {} }
      } })
    }
  }
  plugin.apply(ctx)
  const dispose = () => { for (const fn of cleanup.splice(0).reverse()) fn?.() }
  t.after(() => { dispose(); window.close() })
  async function paint(limit = 1) {
    for (let n = 0; n < limit; n++) {
      await Promise.resolve()
      if (!frames.length) return n
      frames.shift()()
    }
    await Promise.resolve()
    return limit
  }
  const announce = () => window.dispatchEvent(new window.StorageEvent('storage', { key: STORAGE_KEY }))
  return { window, document, list, seat, tree, group, items, opened, localStorage, header,
    snapshot, paint, notify: () => notify(), frames, dispose, announce, flags: () => items.map(hidden) }
}

test('stable row keys isolate duplicates even when the selection moves', async t => {
  const h = mount(t)
  await h.paint()
  assert.deepEqual(h.flags(), [true, false, false])
  assert.equal(h.items[1].querySelector(button)?.dataset.sessionId, b)
  h.items[0].setAttribute('aria-selected', 'false')
  h.items[2].setAttribute('aria-selected', 'true')
  h.notify()
  await h.paint()
  assert.deepEqual(h.flags(), [true, false, false])
  assert.equal(h.items[1].querySelector('.rowActions').firstElementChild.matches(button), true)
})

test('a keyed row cannot fall through to an unrelated title on malformed or stale keys', async t => {
  const h = mount(t, { pins: [c] })
  const row = h.items[2]
  for (const key of ['session:session-zzzzzz', 'workspace:session-cccccc', 'session:bad', '']) {
    row.dataset.rowKey = key
    h.notify()
    await h.paint()
    assert.equal(hidden(row), false)
    assert.equal(row.querySelector(button), null)
  }
})

test('reuse with only an attribute change restores the unrelated row', async t => {
  const h = mount(t, { pins: [c] })
  const row = h.items[2]
  await h.paint(8)
  assert.equal(hidden(row), true)
  row.dataset.rowKey = 'session:' + b
  await h.paint(8)
  assert.equal(hidden(row), false)
  assert.equal(row.querySelector(button)?.dataset.sessionId, b)
})

test('a click racing row reuse cannot pin either a stale id or an unintended replacement', async t => {
  const h = mount(t)
  await h.paint()
  const row = h.items[2]
  const pin = row.querySelector(button)
  row.dataset.rowKey = 'session:' + b
  pin.click()
  assert.deepEqual(h.snapshot(), [a])
  await h.paint()
  row.querySelector(button).click()
  assert.deepEqual(h.snapshot(), [b, a])
})

for (const modern of [true, false]) {
  test((modern ? 'workspace' : 'classic') + ' open routes once while unpin never opens', async t => {
    const h = mount(t, { modern })
    await h.paint()
    h.document.querySelector('.dsh-codex-pins-title').click()
    assert.deepEqual(h.opened, [a])
    h.document.querySelector('.dsh-codex-pins-toggle').click()
    await h.paint()
    assert.deepEqual(h.snapshot(), [])
    assert.deepEqual(h.opened, [a])
    assert.deepEqual(h.flags(), [false, false, false])
  })
}

test('legacy: only the selected matching row may take current identity', async t => {
  const h = mount(t, { modern: false })
  await h.paint()
  assert.deepEqual(h.flags(), [true, false, false])
  assert.equal(h.items[1].querySelector(button), null)
  h.list.current = c
  h.notify()
  await h.paint()
  assert.deepEqual(h.flags(), [false, false, false])
})

test('legacy: all duplicate candidates pinned is enough to hide, never enough to assign a pin id', async t => {
  const h = mount(t, { modern: false, pins: [a, b], selected: c })
  await h.paint()
  assert.deepEqual(h.flags(), [true, true, false])
  assert.equal(h.items[0].querySelector(button), null)
  h.localStorage.setItem(STORAGE_KEY, pack([a]))
  h.announce()
  await h.paint()
  assert.deepEqual(h.flags(), [false, false, false])
})

test('legacy: active title and selected state must agree, including during a transition', async t => {
  const h = mount(t, { modern: false, selected: a, pins: [a] })
  h.items[0].setAttribute('aria-selected', 'false')
  h.items[2].setAttribute('aria-selected', 'true')
  await h.paint()
  assert.deepEqual(h.flags(), [false, false, false])
  assert.equal(h.items[2].querySelector(button), null)
})

test('host owns its scroll seat, tree, overflow control and native inline styles', async t => {
  const h = mount(t, { pins: [a, b, c] })
  const original = h.tree.parentElement
  const overflow = h.document.createElement('button')
  overflow.className = 'sessionOverflowButton'
  h.group.append(overflow)
  h.items[2].style.display = 'flex'
  await h.paint()
  assert.equal(h.seat.firstElementChild, original)
  assert.equal(h.document.querySelector(panel).nextElementSibling, h.seat)
  assert.equal(hidden(h.group), false)
  assert.deepEqual(h.flags(), [true, true, true])
  h.dispose()
  assert.equal(h.items[2].style.display, 'flex')
  assert.deepEqual(h.flags(), [false, false, false])
  assert.equal(h.document.querySelector(panel), null)
})

test('never wraps a search or file tree and restores the panel when the session tree returns', async t => {
  const h = mount(t)
  const other = h.document.createElement('div')
  other.innerHTML = '<div role="tree"><div role="treeitem" aria-selected="true">Files</div></div>'
  h.document.body.prepend(other)
  await h.paint()
  assert.equal(other.firstElementChild.getAttribute('role'), 'tree')
  const parent = h.tree.parentElement
  h.tree.remove()
  await h.paint(5)
  assert.equal(h.document.querySelector(panel), null)
  parent.appendChild(h.tree)
  await h.paint(5)
  assert.equal(h.document.querySelectorAll(panel).length, 1)
})

test('rendering settles without a frame loop and a queued callback cannot resurrect a disposed plugin', async t => {
  const h = mount(t)
  assert.ok(await h.paint(8) < 8, 'expected a quiet DOM')
  h.notify()
  h.dispose()
  await h.paint(5)
  assert.equal(h.document.querySelector(panel), null)
  assert.equal(h.document.querySelector(button), null)
  assert.equal(h.frames.length, 0)
})

test('a pending or incomplete list cannot prune pins or hide recents', async t => {
  const h = mount(t, { phase: 'pending' })
  await h.paint()
  assert.deepEqual(h.flags(), [false, false, false])
  assert.equal(h.document.querySelector(pinnedRows), null)
  h.list.phase = 'ready'
  h.list.ids = [c]
  delete h.list.byId[c]
  h.notify()
  await h.paint()
  assert.deepEqual(h.snapshot(), [a])
})

test('a stale window never removes a newer pin from storage in the background', async t => {
  const h = mount(t, { pins: [a, 'session-remote'] })
  await h.paint()
  assert.deepEqual(h.snapshot(), [a, 'session-remote'])
  assert.equal(h.document.querySelectorAll(pinnedRows).length, 1)
  h.localStorage.setItem(STORAGE_KEY, pack([b, a]))
  h.items[2].querySelector(button).click()
  assert.deepEqual(h.snapshot(), [c, b, a])
})

test('a rejected write cannot announce a pin or hide its session', async t => {
  const h = mount(t, { denied: 'setItem', lang: 'zh' })
  await h.paint()
  h.items[2].querySelector(button).click()
  await h.paint()
  assert.deepEqual(h.snapshot(), [a])
  assert.equal(hidden(h.items[2]), false)
  assert.match(h.document.querySelector('[role=status]')?.textContent || '', /保存/)
})

test('a damaged document is preserved without silently reading the migration key', async t => {
  const h = mount(t, { storage: '{', legacy: pack([b]) })
  await h.paint()
  h.items[2].querySelector(button).click()
  await h.paint()
  assert.equal(h.localStorage.getItem(STORAGE_KEY), '{')
  assert.deepEqual(h.flags(), [false, false, false])
})

const oldPins = Array.from({ length: 50 }, (_, i) => 'session-id' + String(i).padStart(5, '0'))

test('at capacity the one oldest unavailable pin may be replaced only by explicit confirmation', async t => {
  const h = mount(t, { pins: oldPins })
  await h.paint(5)
  const add = () => h.items[2].querySelector(button).click()
  const confirm = h.document.querySelector('.dsh-codex-pins-replace')
  add()
  await h.paint()
  assert.equal(confirm.hidden, false)
  assert.match(h.document.querySelector('[role=status]').textContent, /50/)
  assert.doesNotMatch(h.document.body.textContent, /session-id/)
  assert.deepEqual(h.snapshot(), oldPins)
  h.document.querySelector('.dsh-codex-pins-cancel').click()
  await h.paint()
  assert.deepEqual(h.snapshot(), oldPins)
  assert.equal(confirm.hidden, true)
  add()
  await h.paint()
  confirm.click()
  await h.paint()
  assert.deepEqual(h.snapshot(), [c, ...oldPins.slice(0, -1)])
  assert.equal(hidden(h.items[2]), true)
  assert.equal(confirm.hidden, true)
})

test('a newly present bookmark is safe against confirming an earlier replacement', async t => {
  const h = mount(t, { pins: oldPins })
  await h.paint()
  h.items[2].querySelector(button).click()
  await h.paint()
  const restored = oldPins.at(-1)
  h.list.ids.push(restored)
  h.list.byId[restored] = { id: restored, displayTitle: 'Restored' }
  h.document.querySelector('.dsh-codex-pins-replace').click()
  await h.paint()
  assert.deepEqual(h.snapshot(), oldPins)
  assert.match(h.document.querySelector('[role=status]').textContent, /changed/i)
})

test('a replacement cannot erase a concurrent removal or proceed after its target disappears', async t => {
  const h = mount(t, { pins: oldPins })
  await h.paint()
  h.items[2].querySelector(button).click()
  await h.paint()
  h.localStorage.setItem(STORAGE_KEY, pack(oldPins.slice(1)))
  h.document.querySelector('.dsh-codex-pins-replace').click()
  await h.paint()
  assert.deepEqual(h.snapshot(), oldPins.slice(1))
  h.localStorage.setItem(STORAGE_KEY, pack(oldPins))
  h.announce()
  await h.paint()
  h.items[2].querySelector(button).click()
  await h.paint()
  h.list.ids.pop()
  h.document.querySelector('.dsh-codex-pins-replace').click()
  await h.paint()
  assert.deepEqual(h.snapshot(), oldPins)
  assert.equal(h.document.querySelector('.dsh-codex-pins-replace').hidden, true)
})

test('write failure during replacement leaves all 50 items and the new row alone', async t => {
  const h = mount(t, { pins: oldPins, denied: 'setItem' })
  await h.paint()
  h.items[2].querySelector(button).click()
  await h.paint()
  h.document.querySelector('.dsh-codex-pins-replace').click()
  await h.paint()
  assert.deepEqual(h.snapshot(), oldPins)
  assert.equal(hidden(h.items[2]), false)
  assert.deepEqual([...h.header.pin.get()], oldPins)
  assert.match(h.document.querySelector('[role=status]').textContent, /save/)
})

test('at capacity with no missing pins the plugin never offers replacement', async t => {
  const h = mount(t, { pins: oldPins })
  for (const id of oldPins) {
    h.list.ids.push(id)
    h.list.byId[id] = { id, displayTitle: 'Available' }
  }
  await h.paint(5)
  h.items[2].querySelector(button).click()
  await h.paint()
  assert.deepEqual(h.snapshot(), oldPins)
  assert.equal(h.document.querySelector('.dsh-codex-pins-replace').hidden, true)
  assert.match(h.document.querySelector('[role=status]').textContent, /limit/i)
})

test('adding one pin cannot resurrect another window’s removed pins', async t => {
  const h = mount(t, { pins: [a, b] })
  await h.paint()
  h.localStorage.setItem(STORAGE_KEY, pack([b]))
  h.items[2].querySelector(button).click()
  await h.paint()
  assert.deepEqual(h.snapshot(), [c, b])
  assert.deepEqual(h.flags(), [false, true, true])
})

test('a storage event updates both views without writing, clear restores native rows', async t => {
  const h = mount(t)
  await h.paint()
  h.localStorage.setItem(STORAGE_KEY, pack([b]))
  h.announce()
  await h.paint(5)
  assert.deepEqual(h.flags(), [false, true, false])
  assert.equal(h.header.pin.isPinned(b), true)
  h.localStorage.clear()
  h.window.dispatchEvent(new h.window.StorageEvent('storage', { key: null }))
  await h.paint(5)
  assert.deepEqual(h.flags(), [false, false, false])
  assert.equal(h.localStorage.length, 0)
})

test('legacy pins import with the expected order; future or damaged documents survive clicks', async t => {
  const migrated = mount(t, { storage: null, legacy: pack([b, a]) })
  await migrated.paint()
  assert.deepEqual(migrated.snapshot(), [b, a])
  assert.equal(migrated.localStorage.getItem(LEGACY_STORAGE_KEY), pack([b, a]))
  for (const raw of ['null', '{"v":2,"pinned":[]}', '["bad"]', '{"pinned":{}}']) {
    const h = mount(t, { storage: raw })
    await h.paint()
    h.items[2].querySelector(button).click()
    await h.paint()
    assert.equal(h.localStorage.getItem(STORAGE_KEY), raw)
    assert.deepEqual(h.flags(), [false, false, false])
  }
})

test('when storage access is denied, the host and its rows remain usable', async t => {
  const h = mount(t, { denied: 'getItem' })
  await h.paint(5)
  assert.deepEqual(h.flags(), [false, false, false])
  h.items[2].querySelector(button).click()
  await h.paint()
  assert.match(h.document.querySelector('[role=status]').textContent, /save/)
  assert.equal(h.document.querySelectorAll(pinnedRows).length, 0)
})

test('new clients use main-view retention for current marker; a delayed title is inert text', async t => {
  const h = mount(t)
  await h.paint()
  assert.equal(h.document.querySelector(pinnedRows).getAttribute('aria-current'), 'true')
  h.list.byId[a].displayTitle = '<img src="never" onerror="never">'
  h.list.byId[a].retainedBy = {}
  h.list.byId[c].retainedBy = { mainView: 1 }
  h.notify()
  await h.paint(4)
  assert.equal(h.document.querySelector(pinnedRows).getAttribute('aria-current'), null)
  assert.equal(h.document.querySelector('.dsh-codex-pins-title').textContent, h.list.byId[a].displayTitle)
  assert.equal(h.document.querySelector('img'), null)
})

test('search can replace a mounted tree using native DOM operations and unmount exactly', async t => {
  const h = mount(t)
  const original = h.tree.parentElement
  const next = h.document.createElement('div')
  next.innerHTML = '<div class="searchTree" role="tree"><div class="searchResult" role="treeitem">a</div></div>'
  await h.paint(4)
  h.seat.replaceChild(next, original)
  await h.paint(4)
  assert.equal(h.document.querySelector(panel), null)
  assert.deepEqual(h.flags(), [false, false, false])
  assert.equal(original.querySelector(button), null)
  h.seat.replaceChild(original, next)
  await h.paint(4)
  assert.deepEqual(h.flags(), [true, false, false])
  assert.equal(h.document.querySelectorAll(panel).length, 1)
})

test('typing and streaming outside the sidebar do not schedule a sidebar render', async t => {
  const h = mount(t)
  const stream = h.document.createElement('article')
  h.document.body.appendChild(stream)
  await h.paint(6)
  for (let i = 0; i < 100; ++i) {
    stream.textContent = 'stream ' + i
    stream.setAttribute('aria-selected', String(i % 2 === 0))
    await Promise.resolve()
  }
  assert.equal(h.frames.length, 0)
  h.items[0].dataset.rowKey = 'session:' + c
  await h.paint(5)
  assert.equal(hidden(h.items[0]), false)
})

test('a row detached from the tree does not carry hidden state or actions into a different list', async t => {
  const h = mount(t)
  await h.paint(5)
  const row = h.items[0]
  assert.equal(hidden(row), true)
  h.document.body.append(row)
  await h.paint(5)
  assert.equal(hidden(row), false)
  assert.equal(row.querySelector(button), null)
  h.group.append(row)
  await h.paint(5)
  assert.equal(hidden(row), true)
})

test('an unchanged catalog snapshot does not rewrite attributes or text', async t => {
  const h = mount(t)
  await h.paint(6)
  const mutations = []
  const obs = new h.window.MutationObserver(changes => mutations.push(...changes))
  obs.observe(h.document.body, { subtree:true, attributes:true, childList:true, characterData:true })
  h.notify()
  await h.paint(5)
  obs.disconnect()
  assert.equal(mutations.length, 0)
})

test('classic title-only rows respond to text changes inside the original tree', async t => {
  const h = mount(t, { modern: false, pins: [c], selected: a })
  await h.paint(4)
  const row = h.items[2]
  assert.equal(hidden(row), true)
  row.querySelector('.title').firstChild.data = 'Duplicate'
  await h.paint(4)
  assert.equal(hidden(row), false)
  assert.equal(row.querySelector(button), null)
})

test('modern navigation also works with a workspace available only through dependency injection', async t => {
  const h = mount(t, { scopedOnly: true })
  await h.paint()
  h.document.querySelector('.dsh-codex-pins-title').click()
  assert.deepEqual(h.opened, [a])
})

test('an asynchronous navigation failure stays local and leaves unpin available', async t => {
  const h = mount(t, { rejectOpen: true })
  await h.paint()
  h.document.querySelector('.dsh-codex-pins-title').click()
  await Promise.resolve()
  await h.paint(5)
  assert.match(h.document.querySelector('[role=status]').textContent, /open/)
  h.document.querySelector('.dsh-codex-pins-toggle').click()
  await h.paint()
  assert.deepEqual(h.snapshot(), [])
})
