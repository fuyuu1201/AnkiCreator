# Architecture & Technical Details

AnkiCreator is a zero-build vanilla HTML, CSS, and JavaScript web application designed to run 100% offline on Desktop, iOS/iPadOS, and Android.

## Offline Libraries & Loading Strategy
- **Vendored in `lib/`:** `PDF.js` (viewer + worker), `JSZip`, `sql.js` (SQLite WASM + inline base64 fallback for `file://`), `fzstd` (Zstd decompression), `@jsquash/webp` (`webp_enc.js` + `webp_enc.wasm`, plus `webp_enc_classic.js` + `webp_enc_data.js` inline base64 fallback for `file://`), and `MathJax` (`tex-mml-svg.js`). All vendored libraries live in `lib/` so they are included automatically in offline ZIP releases.
- **Lazy loading:** `js/offline-loader.js` loads `PDF.js` and `MathJax` on startup (falling back to CDNs if `lib/` is omitted) and defers loading `JSZip`, `sql.js`, and `fzstd` until `.apkg` export or `Paths` import is used, saving ~15–20 MB of startup RAM on iPads. `js/state.js` lazy-loads `lib/webp_enc.js` + `lib/webp_enc.wasm` (or `lib/webp_enc_classic.js` + `lib/webp_enc_data.js` on `file://`) only when `canvas.toDataURL('image/webp')` is unsupported.
- **Service Worker (`sw.js`):** Network-first for app shell code (HTML/CSS/JS) with offline cache fallback; cache-first with background refresh for `lib/` and media assets. Precaches all core assets and vendored libraries (including all `webp_enc*` files) on install.
- **Service Worker (`sw.js`):** Network-first for app shell code (HTML/CSS/JS) with offline cache fallback; cache-first with background refresh for `lib/` and media assets. Precaches all core assets and vendored libraries on install.
- **Fonts:** Optional Google Fonts (`Inter`, `JetBrains Mono`, `Silkscreen`, `Pixelify Sans`) are requested only when online and fall back cleanly to local system fonts when offline.

## Image Compression, Capture Quality & SVG Overlays
Every PDF crop and pasted screenshot is compressed client-side in `js/state.js` (`compressCanvasToDataUrlAsync`) to keep Anki decks and sync payloads tiny with virtually no visible quality loss:
- **Capture quality presets:** Located in the collapsed `Note type · Quality` drawer inside Settings with 3 presets persisted in `localStorage` (`anki_capture_quality_v1`):
  - **Compact:** up to `1.8×` scale, `1000 × 2000 px`, `1.4 MP`, WebP `0.72` / JPEG `0.74`.
  - **Standard ★ (recommended default):** up to `2.4×` scale, `1400 × 2800 px`, `2.5 MP`, WebP `0.80` / JPEG `0.82`.
  - **High:** up to `3.5×` scale, `2400 × 4800 px`, `6.0 MP`, WebP `0.88` / JPEG `0.88`.
- **High-DPI re-rendering:** Even when viewing a PDF zoomed out, `js/pdf-viewer.js` re-renders the cropped region at up to the active preset's target scale so small math subscripts and handwritten ink stay sharp.
- **Universal WebP encoding (including Safari/iOS):** Chromium/Firefox/Edge use native `canvas.toDataURL('image/webp')`. Browsers without native WebP encoding (Safari/WebKit) lazily load the vendored `libwebp` WASM encoder (`lib/webp_enc.js` + `lib/webp_enc.wasm`) and produce genuine `RIFF/WEBP` images, keeping JPEG as a fallback if WASM fails to load.
- **Automatic lossless PNG for tiny crops:** For small captures (`≤ 220,000 px`, e.g. ~600 × 360), lossless PNG is also checked and kept whenever it is smaller than WebP.
- **Non-destructive inline SVG overlays & single-image occlusion:** Annotations and occlusion masks (`js/annotate.js`) are no longer flattened into pixels. `js/state.js` (`buildAnnotationSvg` / `buildAnnotatedImageHtml`) renders masks (opaque `fill-opacity="1"`), simplified pen strokes, arrows, rectangles, and XML-escaped text as an inline `<svg>` aligned over the `<img>` with `margin:0!important` CSS resets so Anki card styles cannot drift overlays. Split occlusion cards share **one** clean base image across Front (masked) and Back (revealed), deduplicated in both AnkiConnect (`picture[]`) and `.apkg` archives. Pure occlusion Back sides emit a plain `<img>` with no `<svg>`.
- **Real-world size:** Typical theorem/formula captures weigh **~15–40 KB** instead of 300 KB–1 MB+ raw PNGs (a ~80–90% reduction). Media records are also content-hashed on export to avoid duplicate files inside `.apkg` archives.

## Performance, Stylus Support & Storage
- **Virtualized PDF rendering (`js/pdf-viewer.js`):** Renders only pages near the viewport using an LRU canvas cache capped at **6 rendered pages on iPad/Android touch devices** (staying safely under WebKit's GPU canvas memory ceiling) and **12 pages on desktop**. Inactive PDF tabs automatically hibernate when opening large (20 MB+) scanned PDFs.
- **Cross-platform stylus support:** Both the PDF cropper (`js/pdf-viewer.js`) and Image Annotator (`js/annotate.js`) use W3C Pointer Events (`pointerType === 'pen'`), supporting **Android styluses (S Pen, USI, Lenovo, Xiaomi), Apple Pencil, and Windows/ChromeOS pens** directly in `Scroll` mode with palm rejection while cropping and pressure sensitivity in the annotator.
- **PDF `Text` Mode & `Auto-exit` (`js/pdf-viewer.js`):** Digital PDFs can toggle `Text` mode to render a PDF.js text layer and send highlighted prose straight to **→ Front**, **→ Back**, or **Copy** with zero crop conflict. The adjacent `Auto-exit` (`Auto-retour`) toggle defaults to ON and persists in `localStorage` (`anki_creator_text_auto_exit`) even when `Text` mode is off — automatically returning to Crop mode after sending text, or staying in `Text` mode for multiple selections. On narrow toolbars (`≤ 540px` while `Text` mode is open), button labels collapse to compact icons via `@container pdftoolbar`.
- **LaTeX-Only Live Preview (`js/state.js`):** `updateMathPreview` hides the Front/Back preview boxes on plain prose and reveals/typesets them with offline MathJax only when actual LaTeX delimiters (`\(`, `\[`, `$$`, `$...$`, or `\begin{...}`) are detected.
- **Unified Top-Left Logo Theme Switcher (`js/themes.js`):** Clicking the top-left app logo cycles all 5 themes (`forest`, `space`, `minimal`, `scrapbook`, `pastel`) with a spring animation on desktop, tablet, and phone — freeing space in the PDF toolbar. In `minimal`, the Dark/Light pill appears inline beside the logo (collapsing to a `24×24` sun/moon circle on `≤ 440px` phones so the title never truncates).
- **Persistence, Tags & Config Backup (`js/state.js`, `js/editor.js`, `js/config.js`):** Queued `.apkg` cards (including tags and SVG annotation specs) and compressed WebP/JPEG/PNG captures are stored locally in **IndexedDB** (`AnkiPdfCreatorExportDB`). Media records are stored as raw `Uint8Array` bytes + `mime` (avoiding WebKit/Safari's `Blob` IndexedDB `UnknownError`) while remaining backward-compatible with legacy `Blob` records. Real Anki note **Tags** support Enter/Space/comma entry, case-insensitive deduplication, starred quick-access saved tags (`anki_saved_tags_v1`), a sticky `Keep` toggle across cards (`anki_keep_tags_v1`), AnkiConnect `getTags` autocomplete, Undo support, `.apkg` SQLite `notes.tags` export, and queue search filtering. Draft text/tags, preferences, language, theme, Quick Edit state, capture quality (`anki_capture_quality_v1`), PDF `Text` mode `Auto-exit`, and custom Front/Math shortcuts persist in `localStorage`. `js/config.js` exports and imports settings (including `captureQuality`, `keepTags`, and `savedTags`) as a portable JSON backup.

## Anki Format Compatibility
- **Export (`js/export.js`):** Builds SQLite-backed `.apkg` archives and multi-deck Super `.apkg` bundles using `sql.js` and `JSZip`, with neutral card CSS so cards respect Anki's native Light and Dark modes.
- **Path Editor & Merger (`js/apkg-paths.js`):** Reads, rewrites, and merges both classic `collection.anki2` / `collection.anki21` archives and modern Anki `.anki21b` (Zstd-compressed SQLite + Protobuf) exports.

## Automated Testing (Playwright)
The repository includes a dev-only **Playwright end-to-end suite** (`npm test`) running across **both Chromium and WebKit** (Safari's engine) by default against a local static server without affecting the zero-build app or offline ZIP releases (`node_modules/` and test reports are ignored in `.gitignore`). Cross-port `127.0.0.1:8765` AnkiConnect route mocks run on Chromium (skipped on WebKit due to Playwright WebKit loopback route-interception limits):
- `tests/card-editor-and-export.spec.js` — Quick-insert chips, Front/Math shortcut customization & reset, Math Keyboard cursor detection & `"More"` drawer, LaTeX-only MathJax preview, draft auto-save, `Ctrl/Cmd+Enter` submit, daily counter, clipboard PNG paste/delete, nested decks & favorites, queue search/edit/delete/clear, Undo, and real `.apkg` / `.zip` downloads (`PK\x03\x04` verified).
- `tests/pdf-crop-and-occlusion.spec.js` — Multi-PDF tabs, direct page jump & compact switcher popover, zoom, clean close (`#mobile-pdf-badge` hidden), drag-to-crop, Quick Edit auto-open, red `?` occlusion split (**Masked Front + Revealed Back**), full Annotator toolset (pen, arrow, box, text, color, width, zoom, undo, clear, save), Touch mode toggle, and PDF `Text` mode (`→ Front`, `→ Back`, `Copy`, `Auto-exit` persistence).
- `tests/paths-and-modes.spec.js` — Importing **2 real `.apkg` files** into `.apkg Paths`, batch prefix & Find/Replace, Super `.apkg` merge, single download, clear, `.apkg` ↔ `Anki` mode switcher & status popover, and JSON config export/reset/import round-trip.
- `tests/ankiconnect-mock.spec.js` — Mocked AnkiConnect RPC flow (connect, deck tree sync, filter/select, `addNote`, and Undo `deleteNotes`).
- `tests/themes-tour-mobile.spec.js` — Top-left logo 5-theme cycle, Minimal Dark/Light persistence, EN/FR persistence, full Part 1 onboarding walkthrough, all Part 2 feature guide topics, `Text` OFF by default & clean exit restoration, and **`375×812` mobile** layout checks (zero header overflow/truncation across all 5 themes, icon-only PDF toolbar, wrapped bottom `#mobile-toast`, and zero `#tour-tooltip` horizontal overflow).
- `tests/storage-svg-and-tags.spec.js` — Non-destructive SVG split occlusion (2 masks + annotations + escaped XML + 1 shared media file in `.apkg` + `< 1px` alignment under Anki's default CSS at `900px` and `320px`), pure occlusion plain `<img>` Back side, degenerate/XSS-safe SVG ops, `libwebp` WASM encoding (`RIFF/WEBP` on `1×1` and `1400×900`, plus offline `file://` classic bundle test), capture resolution presets + drawer hint + config round-trip, full Tags workflow (entry, dedup, saved tags, sticky toggle, Undo, reload persistence, `.apkg` SQLite `notes.tags`, modal search, config round-trip), and AnkiConnect single-image deduplication + `note.tags` + `getTags` / `modelNames` autocomplete.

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
│   ├── state.js                  # Shared state, presets, WebP WASM, SVG overlays, tags, & MathJax preview
│   ├── themes.js                 # Top-left logo theme switcher, Minimal toggle, & ambient backdrops
│   ├── undo.js                   # Multi-step undo stack (including sent/queued cards)
│   ├── editor.js                 # Card editor, Quick Edit mode, LaTeX cursor detector, & shortcuts
│   ├── annotate.js               # Non-destructive SVG annotator & 1-click occlusion studio
│   ├── pdf-viewer.js             # Virtualized multi-tab PDF renderer, Text + Auto-exit, & cropper
│   ├── anki.js                   # AnkiConnect integration & collapsible deck tree
│   ├── export.js                 # IndexedDB (Uint8Array) queue, card editor, tags, & .apkg / .zip builder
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
