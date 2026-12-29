// Browser entry. Edit this file and pin-store.mjs, then run npm run build.
import * as pinStore from './pin-store.mjs'

const {
  STORAGE_KEY, LEGACY_STORAGE_KEY,
  normalizePins, decodeStoredPins, setPinned, prunePins,
  titlesToIds, sessionRowDecision, readySessions, currentSession, SESSION_ID_RE, formatPinTime,
} = pinStore
window.__ModuleLoader__.load({
  id: 'dsh-codex-pins',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports

    var name = 'dsh-codex-pins'
    var inject = ['sessions']

    var SECTION_ATTR = 'data-dsh-codex-pins'
    var SPLIT_ATTR = 'data-dsh-codex-pins-split'
    var HIDDEN_ATTR = 'data-dsh-codex-pins-hidden'
    var ROW_BTN_CLASS = 'dsh-codex-pins-row-btn'
    var PLUGIN_ID = 'dsh-codex-pins'
    var LOCALE_NS = 'dsh-codex-pins'
    var PIN_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M16 9V4h1c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z"/></svg>'

    var COPY = {
      zh: {
        saveFailed: '本机置顶名单暂时无法读写，本次更改未保存。',
        openFailed: '暂时无法打开，请稍后重试。',
        changed: '置顶名单已变化，请重新选择。',
        unavailable: '已满 50 条，其中 {count} 条当前不可见。要替换最早的一条不可见置顶吗？',
        replace: '替换并置顶', cancel: '取消',
        heading: '置顶', recent: '最近', pin: '置顶会话', unpin: '取消置顶', empty: '没有已置顶的会话', limit: '置顶已满（最多 50 个）' },
      en: {
        saveFailed: 'Could not read or save pins on this device. No changes saved.',
        openFailed: 'Could not open this session. Try again later.',
        changed: 'Pins have changed. Please choose again.',
        unavailable: 'All 50 slots are full. {count} hidden here. Replace the oldest hidden pin?',
        replace: 'Replace and pin', cancel: 'Cancel',
        heading: 'Pinned', recent: 'Recents', pin: 'Pin session', unpin: 'Unpin session', empty: 'No pinned sessions', limit: 'Pin limit reached (50)' },
    }

    function readPins(migrate) {
      const storage = window.localStorage
      const raw = storage.getItem(STORAGE_KEY)
      if (raw === null) {
        if (!migrate) return []
        const legacy = storage.getItem(LEGACY_STORAGE_KEY)
        const migrated = legacy ? decodeStoredPins(JSON.parse(legacy)) : []
        if (migrated.length) writePins(migrated)
        return migrated
      }
      const value = JSON.parse(raw)
      if (!Array.isArray(value) && (!Array.isArray(value?.pinned) || (value.v != null && value.v !== 1))) {
        throw new Error('Unknown pin document')
      }
      const ids = Array.isArray(value) ? value : value.pinned
      const normalized = normalizePins(ids)
      if (ids.length !== normalized.length) throw new Error('Incomplete pin document')
      return normalized
    }

    function writePins(pinned) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, pinned }))
    }

    // Catalog snapshots drive visibility, not persistence. A window with an
    // older catalog must not erase another window's additions or removals.
    function createStore(ctx) {
      let pinned = []
      let message = ''
      let replacement
      let disposed = false
      const listeners = new Set()
      function publish(next, notice = '', offer) {
        pinned = next
        message = notice
        replacement = offer
        for (const listener of listeners) listener()
      }
      function reload(migrate = false) {
        try { publish(readPins(migrate)) }
        catch { publish([], 'saveFailed') }
      }
      function onStorage(event) {
        if (event.key === null || event.key === STORAGE_KEY) reload()
      }
      function set(id, next, approved) {
        const list = sessionList(ctx)
        if (disposed) return
        if (!readySessions(list) || !list.ids.includes(id) || list.byId[id].blank ||
            typeof id !== 'string' || !SESSION_ID_RE.test(id)) {
          if (approved) publish(pinned, 'changed')
          return
        }
        let latest
        try {
          latest = readPins(false)
          if (approved) {
            const { previous, oldest } = approved
            if (previous.join() !== latest.join() || list.ids.includes(oldest)) {
              publish(latest, 'changed')
              return
            }
            latest = latest.filter(item => item !== oldest)
          }
          if (latest.includes(id) === next) return publish(latest)
          const result = setPinned(latest, id, next)
          if (result.limited) {
            const missing = latest.filter(item => !list.ids.includes(item))
            const oldest = missing.at(-1)
            publish(latest, oldest ? 'unavailable' : 'limit', oldest
              ? { id, oldest, previous: latest, count: missing.length }
              : undefined)
            return
          }
          writePins(result.pinned)
          publish(result.pinned)
        } catch {
          // A failed replacement must preserve the *original* list.
          publish(approved?.previous || latest || pinned, 'saveFailed')
        }
      }
      reload(true)
      window.addEventListener('storage', onStorage)
      return {
        get: () => pinned.slice(),
        isPinned: id => pinned.includes(id),
        status() {
          if (replacement) {
            const list = sessionList(ctx)
            if (!readySessions(list) || !list.ids.includes(replacement.id) ||
                list.byId[replacement.id].blank || list.ids.includes(replacement.oldest)) {
              replacement = undefined
              message = 'changed'
            }
          }
          return { message, replacement }
        },
        replace: offer => { if (offer && offer === replacement) set(offer.id, true, offer) },
        dismiss: () => publish(pinned),
        report: notice => publish(pinned, notice),
        set,
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
        dispose() {
          disposed = true
          window.removeEventListener('storage', onStorage)
          listeners.clear()
        }
      }
    }

    var STYLE_TEXT = [
      '[' + SPLIT_ATTR + ']{flex:0 1 auto;min-height:0;max-height:46%;display:flex;flex-direction:column;}',
      '[' + HIDDEN_ATTR + '="1"],[' + SPLIT_ATTR + '] [hidden]{display:none!important;}',
      '.dsh-codex-pins-notice{font-size:12px;line-height:1.5;padding:3px 8px;overflow:auto;}',
      '.dsh-codex-pins-notice span{display:block;}',
      '.dsh-codex-pins-notice button{color:inherit;background:transparent;border:1px solid currentColor;border-radius:5px;padding:2px 6px;margin:4px 6px 0 0;cursor:pointer;}',
      '.dsh-codex-pins-open{all:unset;flex:1;display:flex;gap:8px;align-items:center;min-width:0;height:100%;cursor:pointer;}',
      '.dsh-codex-pins-open:focus-visible,.dsh-codex-pins-toggle:focus-visible{outline:2px solid #3884ff;outline-offset:1px;border-radius:4px;}',
      '.dsh-codex-pins-pane-body{flex:1 1 auto;min-height:0;overflow:auto;}',
      '.dsh-codex-pins-divider{flex:none;height:1px;margin:4px 8px 2px;background:var(--dsw-alias-divider,rgba(140,149,159,.18));}',
      '[' + SECTION_ATTR + ']{flex:none;user-select:none;}',
      '.dsh-codex-pins-heading{display:flex;align-items:center;gap:8px;height:28px;padding:0 8px;color:var(--dsw-alias-label-secondary,#8b949e);font-size:12px;font-weight:600;letter-spacing:.02em;flex:none;}',
      '.dsh-codex-pins-heading svg{display:none;}',
      '.dsh-codex-pins-empty{padding:6px 8px 10px;color:var(--dsw-alias-label-tertiary,#8b949e);font-size:12px;}',
      '.dsh-codex-pins-list{display:flex;flex-direction:column;gap:1px;}',
      '.dsh-codex-pins-row{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:8px;width:100%;height:34px;padding:0 8px;border-radius:8px;color:var(--dsw-alias-label-primary,#e6edf3);cursor:pointer;font-size:13px;}',
      '.dsh-codex-pins-row:hover,.dsh-codex-pins-row:focus-visible{background:color-mix(in srgb, var(--dsw-alias-label-primary,#e6edf3) 8%, transparent);}',
      '.dsh-codex-pins-row[aria-current="true"]{background:color-mix(in srgb, var(--dsw-alias-label-primary,#e6edf3) 12%, transparent);}',
      '.dsh-codex-pins-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.dsh-codex-pins-time{flex:none;color:var(--dsw-alias-label-secondary,#8b949e);font-size:11px;}',
      '.dsh-codex-pins-toggle{all:unset;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:4px;color:#3884ff;cursor:pointer;flex:none;}',
      '.dsh-codex-pins-toggle:hover{background:rgba(56,132,255,.14);}',
      'button.' + ROW_BTN_CLASS + '{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:4px;color:var(--dsw-alias-label-secondary,#8b949e);cursor:pointer;flex:none;}',
      'button.' + ROW_BTN_CLASS + '.is-pinned{color:#3884ff;}',
      'button.' + ROW_BTN_CLASS + ':hover,button.' + ROW_BTN_CLASS + ':focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(140,149,159,.12));}',
    ].join('')

    function injectStyles() {
      var existing = document.querySelector('style[data-plugin="' + PLUGIN_ID + '"]')
      if (existing) return existing
      var tag = document.createElement('style')
      tag.dataset.plugin = PLUGIN_ID
      tag.textContent = STYLE_TEXT
      document.head.appendChild(tag)
      return tag
    }

    function detectLang(ctx) {
      try {
        var locale = ctx.locale
        var snap = locale && (locale.getLocale ? locale.getLocale() : locale.getSnapshot && locale.getSnapshot())
        var active = snap && typeof snap.active === 'string' ? snap.active : ''
        if (active.toLowerCase().indexOf('zh') === 0) return 'zh'
        if (active) return 'en'
      } catch { /* ignore */ }
      var nav = (navigator.language || '').toLowerCase()
      return nav.indexOf('zh') === 0 ? 'zh' : 'en'
    }

    function t(lang, key) {
      return (COPY[lang] || COPY.en)[key] || COPY.en[key] || key
    }

    function sessionList(ctx) {
      return ctx.sessions.list.getSnapshot()
    }

    function sessionTree(doc) {
      // Avoid searching, file trees and plugin-owned outlines. Both supported
      // hosts put the regular tree in the sidebar's list seat.
      for (const tree of doc.querySelectorAll('[role="tree"]')) {
        if (tree.matches('[class*="searchTree"]') || tree.closest('[' + SECTION_ATTR + ']')) continue
        const seat = tree.closest('[data-sidebar-list-area], [class*="listArea"]')
        if (!seat || !tree.closest('[class*="treeBody"]')) continue
        if (tree.querySelector('[role="treeitem"][class*="sessionRow"], [data-row-key^="workspace:"]') ||
            tree.matches('[class*="list"]')) return { tree, seat }
      }
    }

    function setHidden(node, hide) {
      if (node.hasAttribute(HIDDEN_ATTR) === hide) return
      if (hide) node.setAttribute(HIDDEN_ATTR, '1')
      else node.removeAttribute(HIDDEN_ATTR)
    }

    function identityIndex(list, pinned) {
      if (!readySessions(list)) return null
      return {
        live: new Set(list.ids.filter(id => SESSION_ID_RE.test(id) && !list.byId[id].blank)),
        titles: titlesToIds(list),
        current: currentSession(list),
        pinned: new Set(pinned),
      }
    }

    function identify(row, index) {
      if (!index) return { id: undefined, hide: false }
      const rowKey = row.getAttribute('data-row-key')
      const title = rowKey === null ? row.querySelector(':scope > [class*="title"]')?.textContent.trim() : ''
      return sessionRowDecision({ rowKey, title, selected: row.getAttribute('aria-selected') === 'true' }, index)
    }

    async function openPinned(ctx, id, report, getWorkspace) {
      const list = sessionList(ctx)
      if (!readySessions(list) || !list.ids.includes(id)) return
      try {
        if (typeof ctx.sessions.open === 'function') return await ctx.sessions.open(id)
        const workspace = getWorkspace()
        if (typeof workspace?.openSession === 'function') return await workspace.openSession(id)
      } catch { /* keep the list usable if the host is being disconnected */ }
      report('openFailed')
    }

    function setAttribute(node, key, value) {
      if (node.getAttribute(key) !== value) node.setAttribute(key, value)
    }

    function setText(node, text) {
      if (node.textContent !== text) node.textContent = text
    }

    function element(tag, name, parent) {
      const child = document.createElement(tag)
      child.className = 'dsh-codex-pins-' + name
      if (tag === 'button') child.type = 'button'
      parent?.appendChild(child)
      return child
    }

    // Insert a sibling of the host scroller. React remains the owner of the
    // native tree and its viewport, including search, navigation and remounts.
    function mountPanel(seat, store) {
      const split = document.createElement('div')
      split.setAttribute(SPLIT_ATTR, '')
      const pinHeading = element('div', 'heading', split)
      const section = element('div', 'pane-body', split)
      section.setAttribute(SECTION_ATTR, '')
      const pinList = element('div', 'list', section)
      pinList.setAttribute('role', 'list')
      const pinEmpty = element('div', 'empty', section)
      const notice = element('div', 'notice', split)
      const message = element('span', 'message', notice)
      message.setAttribute('role', 'status')
      const confirm = element('button', 'replace', notice)
      const cancel = element('button', 'cancel', notice)
      let currentOffer
      confirm.onclick = () => store.replace(currentOffer)
      cancel.onclick = () => store.dismiss()
      const divider = element('div', 'divider', split)
      divider.setAttribute('aria-hidden', 'true')
      const recentHeading = element('div', 'heading', split)
      seat.before(split)
      return {
        split, seat, pinList,
        update(lang, count) {
          const { message: key, replacement } = store.status()
          currentOffer = replacement
          setText(pinHeading, t(lang, 'heading'))
          setText(recentHeading, t(lang, 'recent'))
          setText(pinEmpty, t(lang, 'empty'))
          if (pinEmpty.hidden !== (count !== 0)) pinEmpty.hidden = count !== 0
          if (pinList.hidden !== (count === 0)) pinList.hidden = count === 0
          if (notice.hidden !== (!key)) notice.hidden = !key
          setText(message, key ? t(lang, key).replace('{count}', String(replacement?.count)) : '')
          if (confirm.hidden !== (!replacement)) confirm.hidden = !replacement
          if (cancel.hidden !== (!replacement)) cancel.hidden = !replacement
          setText(confirm, t(lang, 'replace'))
          setText(cancel, t(lang, 'cancel'))
        }
      }
    }

    function mountSidebar(ctx, store, getWorkspace) {
      let scheduled = false
      let disposed = false
      let layout
      let lastTree
      let lang = detectLang(ctx)

      function renderPins(root, pins, list, current) {
        const rows = new Map()
        for (const row of [...root.children]) {
          if (!pins.includes(row.dataset.sessionId)) row.remove()
          else rows.set(row.dataset.sessionId, row)
        }
        pins.forEach((id, index) => {
          let row = rows.get(id)
          if (!row) {
            row = element('div', 'row')
            row.setAttribute('role', 'listitem')
            row.dataset.sessionId = id
            const toggle = element('button', 'toggle', row)
            toggle.innerHTML = PIN_SVG
            toggle.onclick = () => store.set(id, false)
            const open = element('button', 'open', row)
            element('span', 'title', open)
            const time = element('span', 'time', open)
            time.setAttribute('aria-hidden', 'true')
            open.onclick = () => {
              if (!disposed && store.isPinned(id) && row.isConnected) openPinned(ctx, id, store.report, getWorkspace)
            }
          }
          const summary = list.byId[id]
          const title = String(summary.displayTitle || summary.title || id)
          setText(row.querySelector('.dsh-codex-pins-title'), title)
          setText(row.querySelector('.dsh-codex-pins-time'), formatPinTime(summary.updatedAt, lang))
          const toggle = row.querySelector('.dsh-codex-pins-toggle')
          setAttribute(toggle, 'aria-label', t(lang, 'unpin') + ' · ' + title)
          setAttribute(toggle, 'title', t(lang, 'unpin'))
          if (id === current) setAttribute(row, 'aria-current', 'true')
          else row.removeAttribute('aria-current')
          if (root.children[index] !== row) root.insertBefore(row, root.children[index] || null)
        })
      }

      function createPin(row) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = ROW_BTN_CLASS
        btn.innerHTML = PIN_SVG
        btn.onclick = event => {
          event.preventDefault()
          event.stopPropagation()
          // A reused row may be clicked before MutationObserver's next frame.
          if (disposed || !btn.isConnected || !lastTree?.contains(row)) return
          const fresh = identify(row, identityIndex(sessionList(ctx), store.get()))
          if (fresh.id !== btn.dataset.sessionId) return schedule()
          store.set(fresh.id, !store.isPinned(fresh.id))
        }
        return btn
      }

      function paintOfficialRows(tree, index) {
        const selector = '[role="treeitem"][class*="sessionRow"]'
        for (const row of tree.querySelectorAll(selector)) {
          const { id, hide } = identify(row, index)
          const existing = row.querySelector('button.' + ROW_BTN_CLASS)
          setHidden(row, hide)
          if (!id) {
            existing?.remove()
            continue
          }
          const btn = existing || createPin(row)
          const actions = row.querySelector(':scope > [class*="rowActions"]')
          if (actions) {
            if (actions.firstChild !== btn) actions.prepend(btn)
          } else if (btn.parentNode !== row) row.appendChild(btn)
          if (btn.dataset.sessionId !== id) btn.dataset.sessionId = id
          setAttribute(btn, 'aria-pressed', String(hide))
          btn.classList.toggle('is-pinned', hide)
          const label = t(lang, hide ? 'unpin' : 'pin')
          setAttribute(btn, 'title', label)
          setAttribute(btn, 'aria-label', label)
        }
        for (const group of tree.querySelectorAll('[class*="groupSection"],[class*="GroupSection"]')) {
          const rows = [...group.querySelectorAll(selector)]
          const more = group.querySelector('[class*="sessionOverflow"],[data-row-key^="overflow:"],[aria-expanded]')
          setHidden(group, !more && rows.length > 0 && rows.every(row => row.hasAttribute(HIDDEN_ATTR)))
        }
      }

      function restoreNative(node) {
        setHidden(node, false)
        for (const row of node.querySelectorAll('[' + HIDDEN_ATTR + ']')) setHidden(row, false)
        for (const btn of node.querySelectorAll('button.' + ROW_BTN_CLASS)) btn.remove()
      }

      function cleanDetachedRows(records) {
        for (const record of records) {
          for (const node of record.removedNodes) {
            if (node.nodeType === 1 && !lastTree?.contains(node)) restoreNative(node)
          }
        }
      }

      function detach() {
        cleanDetachedRows(rowsObserver.takeRecords())
        rowsObserver.disconnect()
        if (lastTree) restoreNative(lastTree)
        layout?.split.remove()
        layout = undefined
        lastTree = undefined
      }

      function render() {
        scheduled = false
        if (disposed) return
        const found = sessionTree(document)
        if (!found) {
          detach()
          observeSeat()
          return
        }
        const { tree, seat } = found
        if (tree !== lastTree || !layout?.split.isConnected || layout.split.nextElementSibling !== seat) {
          detach()
          layout = mountPanel(seat, store)
          lastTree = tree
          rowsObserver.observe(tree, {
            childList: true, subtree: true, characterData: true, attributes: true,
            attributeFilter: ['aria-selected', 'data-row-key', 'aria-expanded', 'role']
          })
          observeSeat()
        }
        lang = detectLang(ctx)
        const list = sessionList(ctx)
        const pins = store.get()
        const index = identityIndex(list, pins)
        const visible = index ? prunePins(pins, index.live) : []
        layout.update(lang, visible.length)
        renderPins(layout.pinList, visible, list, index?.current)
        paintOfficialRows(tree, index)
      }

      function schedule() {
        if (disposed || scheduled) return
        scheduled = true
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(render)
        else setTimeout(render, 0)
      }

      // Observe text only inside the session tree. Streaming or typing in the
      // conversation must not trigger a sidebar render on every token.
      const rowsObserver = new MutationObserver(records => {
        cleanDetachedRows(records)
        schedule()
      })
      const observer = new MutationObserver(records => {
        if (lastTree) {
          if (!lastTree.isConnected || !layout.seat.contains(lastTree) ||
              layout.split.nextElementSibling !== layout.seat) schedule()
          else observeSeat()
          return
        }
        for (const change of records) {
          for (const node of change.addedNodes) {
            if (node.nodeType === 1 && (node.matches('[role="tree"]') || node.querySelector('[role="tree"]'))) {
              schedule()
              return
            }
          }
        }
      })
      function observeSeat() {
        observer.disconnect()
        if (!lastTree) {
          observer.observe(document.body, { childList: true, subtree: true })
          return
        }
        for (let node = lastTree.parentElement; node; node = node.parentElement) {
          observer.observe(node, { childList: true })
        }
      }
      observeSeat()
      const unsubStore = store.subscribe(schedule)
      const unsubSessions = ctx.sessions.list.subscribe(schedule)
      schedule()
      return () => {
        disposed = true
        unsubSessions()
        unsubStore()
        observer.disconnect()
        detach()
      }
    }

    function HeaderPin(props) {
      var React = require('react')
      var pin = props.pin
      var id = props.sessionId
      var isPinned = React.useSyncExternalStore(pin.subscribe, function () { return pin.isPinned(id) })
      if (!id || typeof id !== 'string' || !SESSION_ID_RE.test(id)) return null
      var lang = props.lang ? props.lang() : 'en'
      var label = t(lang, isPinned ? 'unpin' : 'pin')
      return React.createElement('button', {
        type: 'button',
        className: ROW_BTN_CLASS + (isPinned ? ' is-pinned' : ''),
        title: label,
        'aria-label': label,
        'aria-pressed': isPinned,
        style: { opacity: 1, width: '24px', height: '24px' },
        onClick: function (event) {
          event.stopPropagation()
          pin.set(id, !isPinned)
        },
      }, React.createElement('span', { dangerouslySetInnerHTML: { __html: PIN_SVG } }))
    }

    function apply(ctx) {
      var styleTag = injectStyles()
      var store = createStore(ctx)
      ctx.effect(function () {
        return function () {
          store.dispose()
          if (styleTag && styleTag.parentNode) styleTag.remove()
        }
      }, 'dsh-codex-pins: store')
      // Modern hosts split navigation from the session catalog. Keep that
      // dependency optional so the original sessions.open contract still loads.
      let navigation
      if (typeof ctx.sessions.open !== 'function') {
        ctx.inject(['uiWorkspace'], scope => {
          scope.effect(() => {
            const workspace = scope.uiWorkspace || scope.get?.('uiWorkspace')
            navigation = workspace
            return () => { if (navigation === workspace) navigation = undefined }
          }, 'dsh-codex-pins: workspace navigation')
        })
      }
      ctx.effect(function () {
        return mountSidebar(ctx, store, () => navigation || ctx.get?.('uiWorkspace'))
      }, 'dsh-codex-pins: sidebar')

      ctx.inject(['slots'], function (scoped) {
        scoped.effect(function () {
          return scoped.slots.inject('conversation.session.header.actions', function () {
            return scoped.slots.register({
              name: 'conversation.session.header.actions',
              id: PLUGIN_ID,
              order: 40,
              inject: function () {
                return {
                  pin: store,
                  lang: function () { return detectLang(ctx) },
                }
              },
            }, HeaderPin)
          })
        }, 'dsh-codex-pins: header pin')
      })

      ctx.inject(['locale'], function (scoped) {
        scoped.effect(function () {
          return scoped.locale.register(LOCALE_NS, COPY)
        }, 'dsh-codex-pins: dictionaries')
      })
    }

    // The same stateless helpers consumed by the UI are available to artifact checks.
    exports.pinStore = pinStore
    exports.apply = apply
    exports.inject = inject
    exports.name = name
    return module.exports
  },
})
