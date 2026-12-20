# AnkiCreator

A fast, **100% offline-capable** web app for creating Anki flashcards directly from PDFs — built with vanilla HTML, CSS, and JavaScript (no build step, works on Desktop & iPad).

## Features

- **Multi-PDF Tabbed Viewer:** Open or drag-and-drop multiple PDFs (including large scanned files). Virtualized page rendering and automatic inactive-tab hibernation keep RAM usage low on iPad and desktop.
- **Instant PDF Cropping & Clipboard Paste:** Drag directly over any PDF page with a mouse, Apple Pencil, or touch (`Scroll` / `Capture` toggle), or paste screenshots with `⌘/Ctrl + V`.
- **Built-in Image Annotator & Occlusion:** Click any captured image to draw, add arrows, boxes, typed text, or occlusion masks — with 1-click **Masked Front + Revealed Back** generation.
- **LaTeX Math Keyboard & Live Preview:** Collapsible LaTeX toolbar with live MathJax rendering for both Front and Back fields.
- **Customizable Front Shortcuts:** Quick-insert prefix buttons on the Front field that can be edited, added, reordered, or reset via the inline pencil (`✎`) editor and saved locally.
- **Two Export Modes:**
  - **Direct (AnkiConnect):** Send cards straight to desktop Anki (`127.0.0.1:8765`) with collapsible deck tree search and automatic note field detection.
  - **Offline `.apkg` / Super `.apkg`:** Queue cards across multiple hierarchical decks (`Folder::Subfolder`) persisted in IndexedDB, edit queued cards, and export as **1 Super `.apkg`** or separate `.apkg` files in a `.zip`.
- **`.apkg` Path Editor & Merger (`Paths`):** Import existing `.apkg` files (including modern Anki `.anki21b` / Zstd exports), batch-rename deck paths, or merge multiple decks into a single Super `.apkg`.
- **5 Built-in Themes:** **Forest**, **Space**, **Minimal** (with Dark/Light toggle), **Scrapbook**, and **Pastel**.
- **Bilingual UI (FR / EN):** Switch between French and English live from the `?` Help menu.

## Getting Started

### Option 1: Host on GitHub Pages or Local Server
No build tools or dependencies required — serve the repository root directly:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

### Option 2: 100% Offline Mode (Mac & iPad)
1. If `lib/` is not already populated, run `installer-hors-ligne.command` once on macOS while connected to the internet to download local copies of PDF.js, JSZip, sql.js, fzstd, and MathJax.
2. Open `index.html` directly (or copy the folder to your iPad). When online, `js/offline-loader.js` automatically falls back to CDNs if any local library is missing.

### Optional: AnkiConnect (Direct Desktop Sync)
To send cards directly into Anki instead of exporting `.apkg` files:
1. Install the [AnkiConnect](https://ankiweb.net/shared/info/2055492159) add-on in Anki Desktop.
2. In AnkiConnect's config, add your origin (e.g. `"http://localhost:8000"` or `"null"` for `file://`) to `webCorsOriginList` and restart Anki.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `⌘/Ctrl + Enter` | Create / queue card (or save annotation) |
| `⌘/Ctrl + Z` | Undo last action (even removes last sent/queued card) |
| `⌘/Ctrl + V` | Paste screenshot from clipboard |
| `⌘/Ctrl + +` / `-` | Zoom PDF in / out |
| `←` / `→` or `PageUp` / `PageDown` | Previous / next PDF page |
| `Space + Drag` | Pan zoomed image in the Annotator |

## Project Structure

```text
├── index.html                    # Main app shell & modals
├── manifest.json                 # PWA manifest
├── sw.js                         # Offline Service Worker
├── favicon.svg / apple-touch-icon.png
├── css/
│   ├── tailwind-offline.css      # Self-contained utility CSS bundle
│   ├── base.css                  # Layout, responsive rules, & dialogs
│   └── themes.css                # 5 themes (Forest, Space, Minimal, Scrapbook, Pastel)
├── js/
│   ├── offline-loader.js         # Local-first library loader with CDN fallback
│   ├── i18n.js                   # Offline FR / EN dictionary & switcher
│   ├── state.js                  # Shared state, favorites, & utilities
│   ├── themes.js                 # Theme manager & backdrop animations
│   ├── editor.js                 # Front/Back editor, captures, & customizable shortcuts
│   ├── annotate.js               # Canvas annotator & image occlusion
│   ├── pdf-viewer.js             # Virtualized multi-tab PDF renderer & cropper
│   ├── anki.js                   # AnkiConnect integration & deck picker
│   ├── export.js                 # IndexedDB queue & .apkg / Super .apkg builder
│   ├── apkg-paths.js             # .apkg / .anki21b (Zstd/Protobuf) path editor & merger
│   ├── undo.js                   # Multi-step undo stack
│   └── main.js                   # App initialization, shortcuts, & responsive nav
└── lib/                          # Vendored third-party offline libraries
```

## License

This project is licensed under the **GNU General Public License v3.0 (GPL-3.0)** — see the [LICENSE](LICENSE) file for details.

Third-party libraries bundled in `lib/` (PDF.js, JSZip, sql.js, fzstd, MathJax) retain their respective original licenses.
