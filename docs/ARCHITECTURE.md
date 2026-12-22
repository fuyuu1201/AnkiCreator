# Architecture & Technical Details

AnkiCreator is a zero-build vanilla HTML, CSS, and JavaScript web application designed to run 100% offline on Desktop, iOS/iPadOS, and Android.

## Offline Libraries & Loading Strategy
- **Vendored in `lib/`:** `PDF.js` (viewer + worker), `JSZip`, `sql.js` (SQLite WASM + inline base64 fallback for `file://`), `fzstd` (Zstd decompression), and `MathJax` (`tex-mml-svg.js`).
- **Lazy loading:** `js/offline-loader.js` loads `PDF.js` and `MathJax` on startup (falling back to CDNs if `lib/` is omitted) and defers loading `JSZip`, `sql.js`, and `fzstd` until `.apkg` export or `Paths` import is used, saving ~15–20 MB of startup RAM on iPads.
- **Service Worker (`sw.js`):** Network-first for app shell code (HTML/CSS/JS) with offline cache fallback; cache-first with background refresh for `lib/` and media assets. Precaches all core assets and vendored libraries on install.
- **Fonts:** Optional Google Fonts (`Inter`, `JetBrains Mono`, `Silkscreen`, `Pixelify Sans`) are requested only when online and fall back cleanly to local system fonts when offline.

## Image Compression & Capture Quality
Every PDF crop and pasted screenshot is compressed client-side in `js/state.js` (`compressCanvasToDataUrl`) to keep Anki decks and sync payloads tiny with virtually no visible quality loss:
- **High-DPI re-rendering:** Even when viewing a PDF zoomed out, `js/pdf-viewer.js` re-renders the cropped region at up to **`2.4×` scale** so small math subscripts and handwritten ink stay sharp.
- **WebP encoding with smart fallbacks:** Captures are encoded in **WebP at quality `0.80`** (or **`0.84`** for annotated images in `js/annotate.js` to keep thin colored strokes and occlusion masks razor-sharp), automatically falling back to **JPEG (`0.82` / `0.85`)** on browsers without WebP canvas encoding.
- **Automatic lossless PNG for tiny crops:** For small captures (`≤ 220,000 px`, e.g. ~600 × 360), lossless PNG is also checked and kept whenever it is smaller than WebP.
- **Bounded dimensions & real-world size:** Output is capped at **`1400 × 2800 px`** and **`2.5 MP` (`2,500,000 px`)** maximum. Typical theorem/formula captures weigh **~15–40 KB** instead of 300 KB–1 MB+ raw PNGs (a ~80–90% reduction — e.g. a 3-card batch with 3 theorem captures totals ~69 KB). Media blobs are also content-hashed on export to avoid duplicate files inside `.apkg` archives.

## Performance, Stylus Support & Storage
- **Virtualized PDF rendering (`js/pdf-viewer.js`):** Renders only pages near the viewport using an LRU canvas cache capped at **6 rendered pages on iPad/Android touch devices** (staying safely under WebKit's GPU canvas memory ceiling) and **12 pages on desktop**. Inactive PDF tabs automatically hibernate when opening large (20 MB+) scanned PDFs.
- **Cross-platform stylus support:** Both the PDF cropper (`js/pdf-viewer.js`) and Image Annotator (`js/annotate.js`) use W3C Pointer Events (`pointerType === 'pen'`), supporting **Android styluses (S Pen, USI, Lenovo, Xiaomi), Apple Pencil, and Windows/ChromeOS pens** directly in `Scroll` mode with palm rejection while cropping and pressure sensitivity in the annotator.
- **PDF `Text` Mode & `Auto-exit` (`js/pdf-viewer.js`):** Digital PDFs can toggle `Text` mode to render a PDF.js text layer and send highlighted prose straight to **→ Front**, **→ Back**, or **Copy** with zero crop conflict. The adjacent `Auto-exit` (`Auto-retour`) toggle defaults to ON and persists in `localStorage` (`anki_creator_text_auto_exit`) even when `Text` mode is off — automatically returning to Crop mode after sending text, or staying in `Text` mode for multiple selections. On narrow toolbars (`≤ 540px` while `Text` mode is open), button labels collapse to compact icons via `@container pdftoolbar`.
- **LaTeX-Only Live Preview (`js/state.js`):** `updateMathPreview` hides the Front/Back preview boxes on plain prose and reveals/typesets them with offline MathJax only when actual LaTeX delimiters (`\(`, `\[`, `$$`, `$...$`, or `\begin{...}`) are detected.
- **Unified Top-Left Logo Theme Switcher (`js/themes.js`):** Clicking the top-left app logo cycles all 5 themes (`forest`, `space`, `minimal`, `scrapbook`, `pastel`) with a spring animation on desktop, tablet, and phone — freeing space in the PDF toolbar. In `minimal`, the Dark/Light pill appears inline beside the logo (collapsing to a `24×24` sun/moon circle on `≤ 440px` phones so the title never truncates).
- **Persistence & Config Backup (`js/state.js`, `js/config.js`):** Queued `.apkg` cards and compressed WebP/JPEG/PNG captures are stored locally in **IndexedDB** (`AnkiPdfCreatorExportDB`). Draft text, preferences, language, theme, Quick Edit state, PDF `Text` mode `Auto-exit`, and custom Front/Math shortcuts persist in `localStorage`. `js/config.js` exports and imports settings as a portable JSON backup.

## Anki Format Compatibility
- **Export (`js/export.js`):** Builds SQLite-backed `.apkg` archives and multi-deck Super `.apkg` bundles using `sql.js` and `JSZip`, with neutral card CSS so cards respect Anki's native Light and Dark modes.
- **Path Editor & Merger (`js/apkg-paths.js`):** Reads, rewrites, and merges both classic `collection.anki2` / `collection.anki21` archives and modern Anki `.anki21b` (Zstd-compressed SQLite + Protobuf) exports.

## Automated Testing (Playwright)
The repository includes a dev-only **29-test Playwright end-to-end suite** (`npm test`, ~20s across 5 workers) that runs against a local static server without affecting the zero-build app or offline ZIP releases (`node_modules/` and test reports are ignored in `.gitignore`):
- `tests/card-editor-and-export.spec.js` — Quick-insert chips, Front/Math shortcut customization & reset, Math Keyboard cursor detection & `"More"` drawer, LaTeX-only MathJax preview, draft auto-save, `Ctrl/Cmd+Enter` submit, daily counter, clipboard PNG paste/delete, nested decks & favorites, queue search/edit/delete/clear, Undo, and real `.apkg` / `.zip` downloads (`PK\x03\x04` verified).
- `tests/pdf-crop-and-occlusion.spec.js` — Multi-PDF tabs, direct page jump & compact switcher popover, zoom, clean close (`#mobile-pdf-badge` hidden), drag-to-crop, Quick Edit auto-open, red `?` occlusion split (**Masked Front + Revealed Back**), full Annotator toolset (pen, arrow, box, text, color, width, zoom, undo, clear, save), Touch mode toggle, and PDF `Text` mode (`→ Front`, `→ Back`, `Copy`, `Auto-exit` persistence).
- `tests/paths-and-modes.spec.js` — Importing **2 real `.apkg` files** into `.apkg Paths`, batch prefix & Find/Replace, Super `.apkg` merge, single download, clear, `.apkg` ↔ `Anki` mode switcher & status popover, and JSON config export/reset/import round-trip.
- `tests/ankiconnect-mock.spec.js` — Mocked AnkiConnect RPC flow (connect, deck tree sync, filter/select, `addNote`, and Undo `deleteNotes`).
- `tests/themes-tour-mobile.spec.js` — Top-left logo 5-theme cycle, Minimal Dark/Light persistence, EN/FR persistence, full Part 1 onboarding walkthrough, all Part 2 feature guide topics, `Text` OFF by default & clean exit restoration, and **`375×812` mobile** layout checks (zero header overflow/truncation across all 5 themes, icon-only PDF toolbar, wrapped bottom `#mobile-toast`, and zero `#tour-tooltip` horizontal overflow).

## Project Structure

```text
├── index.html                    # App shell, modals, & zero-flash theme/language boot
├── manifest.json / sw.js         # PWA manifest (any + maskable icons) & offline Service Worker
├── favicon.svg / apple-touch-icon.png / icon-192.png / icon-512.png
├── css/
│   ├── tailwind-offline.css      # Self-contained offline utility CSS
│   ├── base.css                  # Layout, LaTeX guide, dialogs, mobile toast, & container queries
│   └── themes.css                # 5 themes / 6 looks (with prefers-reduced-motion)
├── js/
│   ├── offline-loader.js         # Local-first loader with lazy .apkg engines & CDN fallback
│   ├── i18n.js                   # Auto-detected FR / EN dictionary & 1-click switcher
│   ├── state.js                  # Shared state, compression, favorites, & LaTeX-only MathJax preview
│   ├── themes.js                 # Top-left logo theme switcher, Minimal toggle, & ambient backdrops
│   ├── undo.js                   # Multi-step undo stack (including sent/queued cards)
│   ├── editor.js                 # Card editor, Quick Edit mode, LaTeX cursor detector, & shortcuts
│   ├── annotate.js               # Non-destructive canvas annotator & 1-click occlusion studio
│   ├── pdf-viewer.js             # Virtualized multi-tab PDF renderer, Text + Auto-exit, & cropper
│   ├── anki.js                   # AnkiConnect integration & collapsible deck tree
│   ├── export.js                 # IndexedDB queue, card editor, & .apkg / Super .apkg / .zip builder
│   ├── apkg-paths.js             # .apkg / .anki21b path editor & Super .apkg merger
│   ├── tour.js                   # Interactive spotlight tour (Part 1 + Part 2 hub) & sample PDF
│   ├── config.js                 # Portable JSON config export & import
│   └── main.js                   # App initialization, keyboard shortcuts, & responsive navigation
├── docs/
│   ├── ARCHITECTURE.md           # This file
│   └── screenshots/              # README demo GIF & showcase screenshots
├── lib/                          # Vendored third-party offline libraries
├── tests/                        # Dev-only Playwright E2E specs, helpers, & PDF fixtures
├── playwright.config.js          # Playwright configuration (local static server, 1280×800 / 375×812)
└── package.json                  # Dev-only scripts (`npm test`, `test:headed`, `test:ui`)
```
