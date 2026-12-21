# Architecture & Technical Details

AnkiCreator is a zero-build vanilla HTML, CSS, and JavaScript web application designed to run 100% offline on Desktop, iOS/iPadOS, and Android.

## Offline Libraries & Loading Strategy
- **Vendored in `lib/`:** `PDF.js` (viewer + worker), `JSZip`, `sql.js` (SQLite WASM + inline base64 fallback for `file://`), `fzstd` (Zstd decompression), and `MathJax` (`tex-mml-svg.js`).
- **Lazy loading:** `js/offline-loader.js` loads `PDF.js` and `MathJax` on startup (falling back to CDNs if `lib/` is omitted) and defers loading `JSZip`, `sql.js`, and `fzstd` until `.apkg` export or `Paths` import is used, saving ~15–20 MB of startup RAM on iPads.
- **Service Worker (`sw.js`):** Network-first for app shell code (HTML/CSS/JS) with offline cache fallback; cache-first with background refresh for `lib/` and media assets. Precaches all core assets and vendored libraries on install.
- **Fonts:** Optional Google Fonts (`Inter`, `JetBrains Mono`, `Silkscreen`, `Pixelify Sans`) are requested only when online and fall back cleanly to local system fonts when offline.

## Performance, Memory & Storage
- **Virtualized PDF rendering (`js/pdf-viewer.js`):** Renders only pages near the viewport using an LRU canvas cache capped at **6 rendered pages on iPad/touch** (staying safely under WebKit's GPU canvas memory ceiling) and **12 pages on desktop**. Inactive PDF tabs automatically hibernate when opening large (20 MB+) scanned PDFs.
- **Persistence:** Queued `.apkg` cards and compressed WebP/JPEG/PNG captures are stored locally in **IndexedDB** (`AnkiPdfCreatorExportDB`). Draft text, preferences, language, theme, Quick Edit state, and custom Front shortcuts persist in `localStorage`.
- **Built-in Diagnostics (`js/perf-monitor.js`):** Tap the header logo **5 times** to toggle the live FPS, GPU canvas VRAM, JS heap, and IndexedDB storage overlay.

## Anki Format Compatibility
- **Export (`js/export.js`):** Builds SQLite-backed `.apkg` archives and multi-deck Super `.apkg` bundles using `sql.js` and `JSZip`, with neutral card CSS so cards respect Anki's native Light and Dark modes.
- **Path Editor & Merger (`js/apkg-paths.js`):** Reads, rewrites, and merges both classic `collection.anki2` / `collection.anki21` archives and modern Anki `.anki21b` (Zstd-compressed SQLite + Protobuf) exports.

## Project Structure

```text
├── index.html                    # App shell, modals, & zero-flash theme/language boot
├── manifest.json / sw.js         # PWA manifest (any + maskable icons) & offline Service Worker
├── favicon.svg / apple-touch-icon.png / icon-192.png / icon-512.png
├── installer-hors-ligne.command  # Optional macOS script to refresh vendored libs
├── css/
│   ├── tailwind-offline.css      # Self-contained offline utility CSS
│   ├── base.css                  # Layout, LaTeX guide, dialogs, & mobile shell
│   └── themes.css                # 5 themes / 6 looks (with prefers-reduced-motion)
├── js/
│   ├── offline-loader.js         # Local-first loader with lazy .apkg engines & CDN fallback
│   ├── i18n.js                   # Auto-detected FR / EN dictionary & 1-click switcher
│   ├── state.js                  # Shared state, image compression, favorites, & MathJax preview
│   ├── themes.js                 # Theme manager & ambient backdrops (auto-paused when PDF open)
│   ├── editor.js                 # Card editor, Quick Edit mode, LaTeX cursor detector, & shortcuts
│   ├── annotate.js               # Non-destructive canvas annotator & 1-click occlusion studio
│   ├── pdf-viewer.js             # Virtualized multi-tab PDF renderer, LRU cache, & touch cropper
│   ├── anki.js                   # AnkiConnect integration & collapsible deck tree
│   ├── export.js                 # IndexedDB queue, card editor, & .apkg / Super .apkg builder
│   ├── apkg-paths.js             # .apkg / .anki21b path editor & Super .apkg merger
│   ├── undo.js                   # Multi-step undo stack (including sent/queued cards)
│   ├── perf-monitor.js           # Hidden 5-tap FPS / VRAM / storage diagnostic overlay
│   └── main.js                   # App initialization, keyboard shortcuts, & responsive navigation
├── docs/
│   ├── ARCHITECTURE.md           # This file
│   └── screenshots/              # README demo GIF & showcase screenshots
└── lib/                          # Vendored third-party offline libraries
```
