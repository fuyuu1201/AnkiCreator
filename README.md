<div align="center">

<img src="favicon.svg" alt="AnkiCreator logo" width="76" height="76" />

# AnkiCreator

**Turn any PDF — including scanned documents & handwritten notes — into Anki flashcards in seconds. 100% offline, zero build step, works on Desktop, iOS/iPadOS & Android.**

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)
[![Offline First](https://img.shields.io/badge/Offline-100%25%20Capable-2ea043.svg)](#-quick-start--download)
[![Platforms](https://img.shields.io/badge/Platforms-Desktop%20%C2%B7%20iOS%2FiPadOS%20%C2%B7%20Android-6e40c9.svg)](#-platform-setup-guides)
[![Languages](https://img.shields.io/badge/UI-FR%20%2F%20EN-f59e0b.svg)](#-key-features)

<p>
  <a href="https://github.com/fuyuu1201/AnkiCreator/archive/refs/heads/main.zip">
    <img src="https://img.shields.io/badge/Download%20Offline%20ZIP-Ready%20to%20Use-2ea043?style=for-the-badge&logo=github" alt="Download Offline ZIP" />
  </a>
  &nbsp;
  <a href="https://fuyuu1201.github.io/AnkiCreator/">
    <img src="https://img.shields.io/badge/Open%20Web%20App-GitHub%20Pages-0969da?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Open Web App" />
  </a>
</p>

[Features](#-key-features) • [Download & Setup](#-quick-start--download) • [iOS / Android / Desktop](#-platform-setup-guides) • [Themes](#-5-built-in-themes) • [Shortcuts](#%EF%B8%8F-keyboard-shortcuts)

</div>

<p align="center">
  <img src="docs/screenshots/hero-live.png" alt="AnkiCreator Space theme workspace showing 3 open PDF tabs, live LaTeX preview, and a cropped Vandermonde formula in the Back field" width="100%" />
</p>

---

## ✨ Key Features

- **📑 Multi-PDF Tabbed Viewer** — Open or drag-and-drop several PDFs at once (even hundreds-of-pages textbooks and heavy scanned PDFs). Virtualized page rendering and automatic inactive-tab hibernation keep memory usage low on both desktops and mobile devices.
- **📷 Built for Scanned Documents & Handwritten Notes** — Because you crop directly from the rendered page canvas, **no selectable text or OCR is required**. Works seamlessly on scanned course sheets, handwritten notebooks, diagrams, and printed textbooks.
- **✂️ Instant Cropping & Clipboard Paste** — Drag directly over any PDF page with a mouse, Apple Pencil, stylus, or finger (`Scroll` / `Capture` toggle), or paste any screenshot with `⌘/Ctrl + V`.
- **🎨 Built-in Image Annotator & 1-Click Occlusion** — Click any captured image to draw, add arrows, rectangles, text labels, or red **`?` occlusion masks**, then generate a **Masked Front + Revealed Back** card in one click.
- **∑ LaTeX Math Keyboard & Live Preview** — Expandable LaTeX toolbar targeting either Front or Back, with real-time offline MathJax rendering.
- **⚡ Customizable Front Shortcuts** — Quick-insert prefix buttons (`Def`, `Thm`, `Proof`, `Form`, etc.) that you can edit, add, reorder, or reset anytime via the inline `✎` button (saved locally in your browser).
- **📦 Two Flexible Export Modes**
  - **Offline `.apkg` / Super `.apkg`:** Queue cards across multiple hierarchical decks (`Course::Maths::Calculus`) safely stored in IndexedDB, edit queued cards anytime, and export as **1 Super `.apkg`** or a `.zip` of separate `.apkg` files for **Anki Desktop, AnkiMobile, or AnkiDroid**.
  - **Direct Desktop Sync (AnkiConnect):** Send cards straight into Anki Desktop (`127.0.0.1:8765`) with a searchable collapsible deck tree and automatic note-field detection.
- **🗂️ `.apkg` Path Editor & Merger (`Paths`)** — Import existing `.apkg` decks (including modern Anki `.anki21b` / Zstd exports), batch-rename deck hierarchies, or merge multiple `.apkg` files into a single Super `.apkg`.
- **🌍 Bilingual Interface (FR / EN)** — Switch between French and English live from the `?` Help menu.

---

## 📸 Feature Highlights

### Built-in Image Annotator & Occlusion Studio
Click any cropped capture to annotate it non-destructively (the original capture is always preserved). Place occlusion masks over labels or formulas and click **Masked Front + Revealed Back** to turn any formula, diagram, or handwritten excerpt into an instant recall card.

<p align="center">
  <img src="docs/screenshots/annotator-occlusion.png" alt="AnkiCreator Image Annotator in Space theme showing a red occlusion mask and arrow drawn over a cropped Vandermonde formula" width="90%" />
</p>

### Works Great on Scanned Documents & Handwritten Notes
Crop any passage, sketch, or quote straight from scanned pages — no OCR or selectable text needed.

<p align="center">
  <img src="docs/screenshots/scanned-notes-space.png" alt="AnkiCreator Space theme showing scanned handwritten notes cropped directly into the Back field" width="90%" />
</p>

### LaTeX Math Keyboard & Customizable Front Shortcuts

| LaTeX Math Keyboard & Live Preview | Customizable Front Shortcuts (`✎`) |
| :---: | :---: |
| <img src="docs/screenshots/math-keyboard-space.png" alt="Collapsible LaTeX Math Keyboard with live MathJax preview in Space theme" width="100%" /> | <img src="docs/screenshots/shortcuts-modal.png" alt="Front Shortcuts editor modal in Space theme for customizing quick-insert buttons" width="100%" /> |

---

## 🚀 Quick Start & Download

AnkiCreator is built with vanilla HTML, CSS, and JavaScript — **no build step, no account, and no server required**. All offline libraries (`PDF.js`, `JSZip`, `sql.js`, `fzstd`, and `MathJax`) are already bundled inside `lib/`.

### Option 1: One-Click Offline Download
1. **[Download AnkiCreator (.zip)](https://github.com/fuyuu1201/AnkiCreator/archive/refs/heads/main.zip)** directly from GitHub.
2. Unzip the folder anywhere on your device.
3. Follow the platform instructions below to launch it offline.

### Option 2: Use Directly in the Browser (PWA)
Open the hosted web app at **[fuyuu1201.github.io/AnkiCreator](https://fuyuu1201.github.io/AnkiCreator/)** and install it to your Home Screen (iOS/iPadOS/Android) or open it from any desktop browser. Once loaded, its Service Worker caches the app for offline use.

> [!NOTE]
> If the hosted link isn't active yet, the repository owner can enable it in **Settings → Pages → Deploy from branch (`main` / `/ (root)`)**.

---

## 📱 Platform Setup Guides

AnkiCreator works across **Desktop (macOS, Windows, Linux)**, **iOS / iPadOS (iPhone & iPad)**, and **Android**.

### 💻 Desktop (macOS, Windows, Linux)
1. Download and unzip the [Offline ZIP](https://github.com/fuyuu1201/AnkiCreator/archive/refs/heads/main.zip) (or `git clone https://github.com/fuyuu1201/AnkiCreator.git`).
2. Open `index.html` directly in your browser — or run a local static server from the folder for the smoothest experience:
   ```bash
   python3 -m http.server 8000
   ```
   Then open `http://localhost:8000`.
3. Import exported `.apkg` files into **Anki Desktop**, or set up **AnkiConnect** below for direct 1-click syncing.

### 🍎 iOS & iPadOS (iPhone & iPad)

> [!IMPORTANT]
> **Running locally on iOS / iPadOS requires an external local HTML app.**
> Safari on iOS and iPadOS blocks multi-file local JavaScript apps opened directly from the built-in **Files** app (`file://` security restrictions).

You have two easy ways to use AnkiCreator on iPhone or iPad:

- **100% Local Offline (from the downloaded ZIP):**
  1. Download and unzip AnkiCreator on your iPhone/iPad.
  2. Install a local HTML viewer / offline web-app runner from the App Store such as **HTML Local Library** (or any similar local HTML server/viewer app).
  3. Import the unzipped `AnkiCreator` folder into that app and launch `index.html`.
- **Browser / PWA (no extra app needed):**
  1. Open the hosted web app URL in Safari.
  2. Tap **Share → Add to Home Screen** to use it full-screen like a native app (cached offline via Service Worker).
- **Importing into Anki:** Export your batch as `.apkg` or **Super `.apkg`** and tap **Share → Open in AnkiMobile**.

### 🤖 Android (Phones & Tablets)
- **Browser / PWA (Recommended):** Open the hosted web app URL in Chrome (or Firefox / Edge) and tap **Install app** / **Add to Home Screen** for full-screen offline use.
- **100% Local Offline (from the downloaded ZIP):** Unzip the archive and open the folder with any local HTML viewer or lightweight local HTTP server app on Android.
- **Importing into Anki:** Export your `.apkg` or **Super `.apkg`** file and open it directly in **AnkiDroid**.

### 🔗 Optional: Direct Sync with AnkiConnect (Desktop)
To send cards straight into Anki Desktop without exporting `.apkg` files:
1. Install the [AnkiConnect](https://ankiweb.net/shared/info/2055492159) add-on (`2055492159`) in Anki Desktop.
2. In Anki Desktop, open **Tools → Add-ons → AnkiConnect → Config**, add your origin (e.g. `"http://localhost:8000"`, `"https://fuyuu1201.github.io"`, or `"null"` for local `file://`) to `webCorsOriginList`, and restart Anki.
3. Toggle the top switcher in AnkiCreator to **Anki** mode.

---

## 🎨 5 Built-in Themes

Cycle through all **5 built-in themes** right from the toolbar icon (plus a Dark / Light switch inside **Minimal**). **Space** is shown at the top of this page; here are the other four:

| Forest | Minimal (Light & Dark) |
| :---: | :---: |
| <img src="docs/screenshots/theme-forest.png" alt="Forest theme with math course PDF loaded" width="100%" /> | <img src="docs/screenshots/theme-minimal-light.png" alt="Minimal light theme with math textbook PDF loaded" width="100%" /> |
| **Scrapbook** | **Pastel** |
| <img src="docs/screenshots/theme-scrapbook.png" alt="Scrapbook theme with scanned handwritten notes loaded" width="100%" /> | <img src="docs/screenshots/theme-pastel.png" alt="Pastel theme with math course PDF loaded" width="100%" /> |

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `⌘/Ctrl + Enter` | Create / queue card (or save inside the Image Annotator) |
| `⌘/Ctrl + Z` | Undo last action (including removing the last sent/queued card) |
| `⌘/Ctrl + V` | Paste screenshot directly from clipboard |
| `⌘/Ctrl + +` / `-` | Zoom PDF in / out |
| `←` / `→` or `PageUp` / `PageDown` | Previous / next PDF page |
| `Space + Drag` | Pan zoomed image inside the Image Annotator |

---

<details>
<summary><strong>📁 Project Structure (click to expand)</strong></summary>

```text
├── index.html                    # Main app shell & modals
├── manifest.json                 # PWA manifest
├── sw.js                         # Offline Service Worker
├── favicon.svg / apple-touch-icon.png
├── installer-hors-ligne.command  # Optional macOS script to refresh offline libs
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
│   ├── annotate.js               # Canvas annotator & image occlusion studio
│   ├── pdf-viewer.js             # Virtualized multi-tab PDF renderer & cropper
│   ├── anki.js                   # AnkiConnect integration & deck picker
│   ├── export.js                 # IndexedDB queue & .apkg / Super .apkg builder
│   ├── apkg-paths.js             # .apkg / .anki21b (Zstd/Protobuf) path editor & merger
│   ├── undo.js                   # Multi-step undo stack
│   └── main.js                   # App initialization, shortcuts, & responsive nav
├── docs/
│   └── screenshots/              # README showcase screenshots
└── lib/                          # Vendored third-party offline libraries
```

</details>

---

## 📄 License

This project is licensed under the **GNU General Public License v3.0 (GPL-3.0)** — see the [LICENSE](LICENSE) file for details.

Third-party libraries bundled in `lib/` (`PDF.js`, `JSZip`, `sql.js`, `fzstd`, `MathJax`) retain their respective original licenses.
