# dsh-codex-pins

English | [中文](README.zh.md)

Codex-style **pinned sessions** for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). The sidebar splits into two panes — **Pinned** and **Recents** — each with its own heading and scroll. Pinned chats do not repeat in Recents.

```
┌─ sidebar ─────────────────────┐
│  New session                  │
│                               │
│  Pinned                       │
│    📌 Fix login flow      3h  │
│    📌 Weekly review       2d  │
│  ───────────────────────────  │
│  Recents                      │
│    other sessions…            │
└───────────────────────────────┘
```

## Install

```sh
dsh plugin --profile web add github:robbywang25/dsh-codex-pins
dsh plugin --profile desktop add github:robbywang25/dsh-codex-pins
```

Restart DeepSeek Harness (or DSH Desktop), then:

1. Hover a session row and click the pin.
2. Or open a session and click the pin in the conversation header.
3. The sidebar shows **Pinned** on top and **Recents** below. Click a pinned row to open it; click the pin again to move it back to Recents.

## Why this plugin

Community pin plugins either reorder rows inside a workspace or hide the list behind a footer panel. Codex (and ChatGPT) keep Pinned and Recents as two separate panes. That is the whole product.

## Behaviour

- Newest pin is listed first.
- Pins persist in `localStorage` (`dsh-codex-pins.v1`), per browser origin.
- If you previously used `dsh-session-pin`, existing local pins are imported once.
- Current Harness builds expose stable row keys, so duplicate titles stay independent. On older builds an ambiguous row may stay visible in Recents. Open it and use the header pin. When every candidate is pinned the duplicate rows are hidden.
- Up to 50 pins. Only sessions in the current catalog appear. Refreshes leave missing pins alone. At capacity, you can explicitly replace the oldest unavailable pin or cancel.
- Each click re-reads local storage and applies the one requested change. Simultaneous writes can still race. A failed save leaves the original row available and displays a notice.
- UI-only: no model traffic, no host HTTP routes, no session-log reads, no install scripts.

## Uninstall

```sh
dsh plugin --profile desktop remove dsh-codex-pins
dsh plugin --profile web remove dsh-codex-pins
```

## Plugin markets

Direct installation uses `github:robbywang25/dsh-codex-pins`. Marketplace listings may use the original repository alias.

## Development

`pin-store.mjs` is the single source for pin normalization, updates, pruning, title matching, and relative times. `client.entry.mjs` imports those helpers; esbuild produces the checked-in `client.js` consumed by DSH's ModuleLoader. React stays supplied by DSH at runtime.

```sh
npm ci
npm run build
npm run check
```

Commit the source and generated `client.js` together. CI and packaging reject a stale bundle. Tests also load the actual browser artifact with an isolated ModuleLoader and compare its pure helpers against the source using synthetic sessions. DOM tests use an isolated in-memory storage instance and synthetic host snapshots. No running DSH profile is accessed. The shipped package includes the generated browser file; users do not need to build it.

## License

MIT
