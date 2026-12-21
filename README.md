<div align="center">

<img src="favicon.svg" alt="AnkiCreator logo" width="76" height="76" />

# AnkiCreator

**Turn any PDF — textbooks, slides, scanned sheets, or handwritten notes — into Anki flashcards in seconds.**  
*Works offline · no account · Desktop, iOS/iPadOS & Android · FR / EN*

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)
[![Offline First](https://img.shields.io/badge/Offline-100%25%20Capable-2ea043.svg)](#quick-start--platforms)
[![Platforms](https://img.shields.io/badge/Platforms-Desktop%20%C2%B7%20iOS%2FiPadOS%20%C2%B7%20Android-6e40c9.svg)](#quick-start--platforms)

<p>
  <a href="https://fuyuu1201.github.io/AnkiCreator/">
    <img src="https://img.shields.io/badge/Open%20Web%20App-GitHub%20Pages-0969da?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Open Web App" />
  </a>
  &nbsp;
  <a href="https://github.com/fuyuu1201/AnkiCreator/archive/refs/heads/main.zip">
    <img src="https://img.shields.io/badge/Download%20Offline%20ZIP-Ready%20to%20Use-2ea043?style=for-the-badge&logo=github" alt="Download Offline ZIP" />
  </a>
</p>

[How it works](#how-it-works) • [Features](#features) • [Themes](#5-built-in-themes-6-looks) • [Setup](#quick-start--platforms) • [Shortcuts](#shortcuts--gestures) • [Architecture](#under-the-hood)

</div>

<p align="center">
  <img src="docs/screenshots/hero-live.png" alt="AnkiCreator Space theme workspace with a loaded analysis PDF, live MathJax preview on Front, cropped Taylor theorem on Back, and 3 queued cards across 2 decks" width="100%" />
</p>

---

## How it works

1. **Open your PDFs** — Drop one or several course PDFs (printed textbooks, lecture slides, or scanned handwritten notebooks) into tabs.
2. **Drag to crop** — Draw a box over any theorem, diagram, or passage (or paste a screenshot with `⌘/Ctrl + V`). Add a quick LaTeX prompt or red `?` occlusion masks if you want.
3. **Send to Anki** — Push cards straight into **Anki Desktop** via AnkiConnect, or queue them across multiple decks and export a **Super `.apkg`** (a single `.apkg` file holding multiple nested decks, so one import files every card into the right sub-deck automatically).

<p align="center">
  <img src="docs/screenshots/demo.gif" alt="Demo of Quick edit mode: cropping Bolzano-Weierstrass theorem from a PDF, auto-opening the occlusion editor, masking the statement, clicking Masked Front + Revealed Back, and adding the card to the batch" width="95%" />
</p>

---

## Features

### Works on scanned sheets & handwritten notes (no OCR)
Because AnkiCreator crops straight from the page image, selectable text is never required. Open multiple heavy PDFs side-by-side in tabs — inactive tabs automatically sleep in the background so it stays fast on iPads and laptops.

<p align="center">
  <img src="docs/screenshots/scanned-notes-space.png" alt="Scanned handwritten notes cropped directly into the Back field without OCR" width="90%" />
</p>

### Built-in image annotator & 1-click occlusion
Click any capture to draw, point with arrows, add labels, or place movable red **`?` occlusion masks** — or turn on **Quick edit** next to Back so the editor pops open automatically right after every crop. Your original crop is always kept so you can reopen and edit anytime, and **Masked Front + Revealed Back** splits an occluded recall card in one click (or `⌘/Ctrl + Enter`).

<p align="center">
  <img src="docs/screenshots/annotator-occlusion.png" alt="Image Annotator masking the integral remainder of Taylor's theorem with a red question-mark occlusion box and arrow" width="90%" />
</p>

### Guided LaTeX keyboard & custom Front shortcuts
Type formulas with live offline MathJax previews on both Front and Back. The collapsible Math Keyboard highlights `\( … \)` / `\[ … \]` with a clickable `1. Open \( … \) first ?` reminder whenever your cursor is outside a math block, then switches to `✓ Inside LaTeX` as soon as you're inside. Right below it, quick-insert Front chips (`Proof`, `Def`, `Thm`, `Prop`, `Form`, etc.) can be edited, reordered, or replaced anytime via the inline `✎` button.

<p align="center">
  <img src="docs/screenshots/math-keyboard-space.png" alt="Collapsible LaTeX Math Keyboard showing the Step 1 open-math indicator, concise explanation tip, symbol grid, and live MathJax preview" width="90%" />
</p>

### Direct sync with Anki Desktop (AnkiConnect)
Toggle to **`Anki`** mode to connect directly to Anki Desktop (`127.0.0.1:8765`). Browse your full deck hierarchy with a searchable collapsible deck tree, pick any note type, create cards in one shortcut (`⌘/Ctrl + Enter`), and undo with `⌘/Ctrl + Z` (even removing the last card just sent to Anki).

| Live connection & 1-click creation | Searchable collapsible deck tree |
| :---: | :---: |
| <img src="docs/screenshots/ankiconnect-connected.png" alt="Anki Direct Sync mode showing green AnkiConnect Connected popover, selected Analysis deck, and Create card button" width="100%" /> | <img src="docs/screenshots/ankiconnect-deck-tree.png" alt="Searchable collapsible Anki deck tree with nested Course, Maths, Physics, and Chemistry decks" width="100%" /> |

### Offline multi-deck `.apkg` & Super `.apkg` export
Toggle to **`.apkg`** mode on an iPad, phone, or offline laptop. Build nested deck paths (`Course::Maths::Analysis` with `::` or `Enter`), save favorite paths (`★`), and switch between decks with `+ Deck`. Your batch is saved locally across refreshes — open **Export** to search cards, edit any queued card, rename decks, and download either **1 Super `.apkg`** or separate files in a **`.zip`** (with native iOS Share Sheet support). Exported cards omit forced colors so they automatically follow Anki's light and dark themes.

<p align="center">
  <img src="docs/screenshots/export-modal.png" alt="Export modal showing 3 queued cards across 2 nested decks, inline card editing, and 1 Super .apkg vs Separate .zip options" width="90%" />
</p>

### Edit paths & merge existing `.apkg` files (`Paths`)
Already have `.apkg` files from Anki or AnkiCreator (including the latest Anki exports)? Open **Paths** to drop in one or several decks, edit deck levels inline, batch-apply favorites or find-and-replace paths while keeping chapter names, or combine everything into **1 Super `.apkg`**.

<p align="center">
  <img src="docs/screenshots/apkg-paths-modal.png" alt="Edit & Merge Decks modal with two imported .apkg files, editable deck levels, batch rename tools, and Merge into 1 Super .apkg button" width="90%" />
</p>

### Built for iPad & phones too
On phones and narrow screens, AnkiCreator switches to a dedicated **Card / PDF** bottom tab bar with live capture and page badges. Drafts auto-save locally, a daily counter tracks your session (`3 today`), and you can switch between **French and English** live from the `?` Help menu.

<p align="center">
  <img src="docs/screenshots/mobile-view.png" alt="Responsive phone layout with Card / PDF bottom tab bar, live capture badge, and vertical card editor" width="320" />
</p>

---

## 5 Built-in Themes (6 Looks)

Cycle through all 5 themes from the toolbar icon (plus a Dark / Light toggle inside **Minimal**). **Space** is shown at the top; here are the other five looks:

| Forest | Pastel |
| :---: | :---: |
| <img src="docs/screenshots/theme-forest.png" alt="Forest theme with pixel woodland backdrop and analysis PDF" width="100%" /> | <img src="docs/screenshots/theme-pastel.png" alt="Pastel theme with pixel grid backdrop and analysis PDF" width="100%" /> |
| **Minimal (Dark)** | **Minimal (Light)** |
| <img src="docs/screenshots/theme-minimal-dark.png" alt="Minimal dark theme with clean monochrome workspace" width="100%" /> | <img src="docs/screenshots/theme-minimal-light.png" alt="Minimal light theme with crisp porcelain workspace" width="100%" /> |

<p align="center">
  <strong>Scrapbook</strong><br />
  <img src="docs/screenshots/theme-scrapbook.png" alt="Scrapbook theme with graph paper, blue ink accents, stamps, and handwritten notes" width="75%" />
</p>

---

## Quick Start & Platforms

No account, no subscription, and nothing to install — everything runs right in your browser and stays on your device.

### Use in the browser (recommended)
Open **[fuyuu1201.github.io/AnkiCreator](https://fuyuu1201.github.io/AnkiCreator/)** and add it to your Home Screen (Safari on iOS/iPadOS via **Share → Add to Home Screen**, or Chrome/Edge/Firefox on Android & desktop). After the first load, everything is saved on your device so it works completely offline — in class, on the train, or in airplane mode.

### Run locally from the downloaded ZIP
1. **[Download the Offline ZIP](https://github.com/fuyuu1201/AnkiCreator/archive/refs/heads/main.zip)** and unzip it.
2. **Desktop (macOS / Windows / Linux):** Open `index.html` directly in your browser (or optionally run `python3 -m http.server 8000` and open `http://localhost:8000`).
3. **Android:** Open the unzipped folder with any local HTML viewer app, then open exported `.apkg` files in **AnkiDroid**.
4. **iOS / iPadOS:**
   > [!IMPORTANT]
   > Safari on iOS/iPadOS doesn't let multi-file web apps run directly from the **Files** app. To use the ZIP locally offline without the browser version above, import the unzipped folder into a local HTML viewer app from the App Store (e.g. **HTML Local Library**) and launch `index.html`. Exported `.apkg` files open in **AnkiMobile** via **Share → Open in AnkiMobile**.

### Optional: Connect Anki Desktop (AnkiConnect)
1. Install [AnkiConnect](https://ankiweb.net/shared/info/2055492159) (`2055492159`) in Anki Desktop.
2. Open **Tools → Add-ons → AnkiConnect → Config**, add your origin (`"https://fuyuu1201.github.io"`, `"http://localhost:8000"`, or `"null"` for local `file://`) to `webCorsOriginList`, and restart Anki.
3. Switch AnkiCreator's top toggle to **Anki** mode.

---

## Shortcuts & Gestures

| Shortcut / Gesture | Action |
| :--- | :--- |
| `⌘/Ctrl + Enter` | Create / queue card (or save in the Image Annotator) |
| `⌘/Ctrl + Z` | Undo (including reverting the last sent or queued card) |
| `⌘/Ctrl + V` | Paste screenshot from clipboard |
| `⌘/Ctrl + +` / `-` or `Ctrl + Wheel` | Zoom PDF in / out |
| `←` / `→` or `PageUp` / `PageDown` | Previous / next PDF page |
| `Space + Drag` | Pan zoomed image in the Image Annotator |
| `↑` / `↓` + `Enter` | Navigate and pick a deck in AnkiConnect mode |
| **Apple Pencil / Stylus** | Crop directly even in `Scroll` mode |
| **Finger hold `0.3s` + drag** | Crop in `Scroll` mode (or switch to `Capture` for 1-finger crop) |
| **2-finger pinch** | Zoom & pan PDFs or images in the annotator |

---

## Under the Hood

<details>
<summary><strong>Architecture, offline details & project structure</strong></summary>

- **Offline libraries:** `PDF.js`, `JSZip`, `sql.js`, `fzstd`, and `MathJax` are vendored in `lib/` and precached by `sw.js`. `JSZip`, `sql.js`, and `fzstd` lazy-load on demand to save startup RAM on iPads. Note: optional Google Fonts are requested when online for display typography and fall back cleanly to local system fonts when offline.
- **Performance & storage:** Virtualized PDF rendering uses an LRU canvas cache (capped at 6 rendered pages on iPad/touch, 12 on desktop) with automatic inactive-tab hibernation for large scanned PDFs. Queued cards and compressed WebP/JPEG/PNG captures persist in IndexedDB. Tap the header logo **5 times** to open the built-in FPS / canvas VRAM / storage diagnostic overlay.
- **Anki format support:** `js/apkg-paths.js` reads and rewrites both classic `collection.anki2` / `collection.anki21` decks and modern `.anki21b` (Zstd + Protobuf) exports.

```text
├── index.html                    # App shell, modals, & zero-flash theme boot
├── manifest.json / sw.js         # PWA manifest & offline-first Service Worker
├── favicon.svg / apple-touch-icon.png / icon-192.png / icon-512.png
├── installer-hors-ligne.command  # Optional macOS script to refresh vendored libs
├── css/
│   ├── tailwind-offline.css      # Self-contained offline utility CSS
│   ├── base.css                  # Layout, LaTeX guide, dialogs, & mobile shell
│   └── themes.css                # 5 themes / 6 looks (with prefers-reduced-motion)
├── js/
│   ├── offline-loader.js         # Local-first loader with lazy .apkg engines & CDN fallback
│   ├── i18n.js                   # FR / EN dictionary & live language switcher
│   ├── state.js                  # Shared state, image compression, favorites, & MathJax preview
│   ├── themes.js                 # Theme manager & ambient backdrops (auto-paused when PDF open)
│   ├── editor.js                 # Card editor, live LaTeX cursor detector, captures, & shortcuts
│   ├── annotate.js               # Non-destructive canvas annotator & occlusion studio
│   ├── pdf-viewer.js             # Virtualized multi-tab PDF renderer & touch cropper
│   ├── anki.js                   # AnkiConnect integration & collapsible deck tree
│   ├── export.js                 # IndexedDB queue, card editor, & .apkg / Super .apkg builder
│   ├── apkg-paths.js             # .apkg / .anki21b path editor & Super .apkg merger
│   ├── undo.js                   # Multi-step undo stack
│   ├── perf-monitor.js           # Hidden 5-tap FPS / VRAM / storage monitor
│   └── main.js                   # Initialization, shortcuts, & responsive navigation
├── docs/screenshots/             # README showcase screenshots
└── lib/                          # Vendored offline libraries
```

</details>

---

## License & Credits

Licensed under the **GNU General Public License v3.0 (GPL-3.0)** — see [LICENSE](LICENSE). Bundled third-party libraries in `lib/` retain their respective licenses.

This website wouldn't really exist without Gemini
