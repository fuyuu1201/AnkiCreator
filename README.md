<div align="center">

<img src="favicon.svg" alt="AnkiCreator logo" width="72" height="72" />

# AnkiCreator

**Crop any PDF into Anki cards in seconds — manual control, no AI-generated cards, no account, works offline.**  
*Textbooks · lecture slides · scanned sheets · handwritten notes · Desktop, iOS/iPadOS & Android · EN / FR*

[![License: AGPL v3](https://img.shields.io/badge/License-AGPLv3-blue.svg)](LICENSE)
[![Offline Capable](https://img.shields.io/badge/Offline-100%25%20Capable-2ea043.svg)](#offline-zip--platforms)
[![Platforms](https://img.shields.io/badge/Platforms-Desktop%20%C2%B7%20iOS%2FiPadOS%20%C2%B7%20Android-6e40c9.svg)](#offline-zip--platforms)

<p>
  <a href="https://fuyuu1201.github.io/AnkiCreator/">
    <img src="https://img.shields.io/badge/Open%20Web%20App-GitHub%20Pages-0969da?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Open Web App" />
  </a>
  &nbsp;
  <a href="https://github.com/fuyuu1201/AnkiCreator/releases/latest">
    <img src="https://img.shields.io/badge/Download%20Offline%20ZIP-Ready%20to%20Use-2ea043?style=for-the-badge&logo=github" alt="Download Offline ZIP" />
  </a>
</p>

[Try it](#use-in-the-browser) • [Features](#features) • [Themes](#5-themes) • [Setup](#offline-zip--platforms) • [Shortcuts](#shortcuts--gestures)

</div>

<p align="center">
  <img src="docs/screenshots/demo.gif" alt="Demo of AnkiCreator in Scrapbook theme: opening Settings to select the Pharm favorite deck (MedSchool::Cardio::Pharm) and closing Settings, clicking the Pharm Front chip, selecting ACE Inhibitors from a lecture handout PDF with Text mode, enabling Quick edit and cropping the RAAS cascade diagram, placing 2 red question-mark image occlusion masks, splitting Masked Front + Revealed Back, switching to the Med_Notes tab to crop handwritten ACE Inhibitors notes into Back, scrolling smoothly through the full card, adding it to the batch, and opening Manage / Export for Super .apkg" width="100%" />
</p>

---

## Use in the browser

Open **[fuyuu1201.github.io/AnkiCreator](https://fuyuu1201.github.io/AnkiCreator/)** — nothing to install and no account needed. First-time visitors get a quick **interactive guided tour** with a built-in sample PDF (re-playable anytime from `?`). Language switches automatically to **English** or **French** based on your browser (and you can flip it anytime in **Settings**). Add it to your Home Screen to use it completely offline on the train, in class, or in airplane mode.

1. **Open your PDFs** — Drop one or several PDFs (textbooks, slides, scanned handwritten notebooks, or password-protected PDFs) into tabs.
2. **Drag to crop** — Draw a box over any theorem, formula, or diagram (or paste with `⌘/Ctrl + V`). Add red `?` occlusion masks or a LaTeX prompt if you want.
3. **Send to Anki** — Export a **Super `.apkg`** right away with zero setup (a single `.apkg` file holding multiple nested decks, so one import files every card into the right sub-deck automatically), or optionally switch to **Anki** mode in **Settings** to push straight into **Anki Desktop** via AnkiConnect.

---

## Features

### Crop anything — or select text on real PDFs
Because AnkiCreator crops straight from the page image, selectable text is never needed for scanned sheets or handwritten notes. Working with a digital PDF? Toggle **`Text`** in the PDF toolbar to highlight prose and drop it straight into **→ Front** or **→ Back** in one click — with zero conflict with cropping (don't use text mode on math formulas). The remembered **`Auto-exit`** toggle right beside it (ON by default) jumps straight back to Crop mode after sending text, or turn it off to grab multiple passages in a row.

| Scanned & handwritten notes (crop, no OCR) | Digital PDFs (`Text` mode → 1-click Front / Back) |
| :---: | :---: |
| <img src="docs/screenshots/scanned-notes-space.png" alt="Scanned handwritten Cauchy–Schwarz proof cropped directly into the Back field without OCR" width="100%" /> | <img src="docs/screenshots/text-selection-mode.png" alt="PDF Text selection mode with Auto-exit active, highlighting Cauchy–Schwarz Inequality with the floating Send to Front, Send to Back, and Copy pill" width="100%" /> |

### 1-click image occlusion & Quick edit
Click any capture to draw, point with arrows, add boxes or text labels, or place movable red **`?` occlusion masks** — or turn on **Quick edit** next to Back so the editor pops open automatically right after every crop. Your original crop is always kept: annotations and occlusions are stored as crisp non-destructive **SVG overlays** over **one shared base image** (halving occlusion storage), and **Masked Front + Revealed Back** (`⌘/Ctrl + Enter`) splits an occluded recall card in one step.

### Guided LaTeX keyboard & custom Front shortcuts
Write formulas with live offline MathJax previews on both Front and Back (auto-hidden on plain prose). The collapsible Math Keyboard detects whether your cursor is inside `\( … \)` / `\[ … \]` and switches to `✓ Inside LaTeX` once you're inside. The calmed sidebar keeps the first 5 quick-insert Front chips (`Proof`, `Def`, `Thm`, `Prop`, `Rel`) visible with the rest expandable via `+4`, and all chips can be edited or reordered anytime via `✎`.

<p align="center">
  <img src="docs/screenshots/latex-keyboard.png" alt="Collapsible LaTeX Math Keyboard in Space theme showing the Inside LaTeX indicator, symbol grid, More toggle, and live MathJax preview of the Cauchy–Schwarz inequality" width="90%" />
</p>

### Sync straight to Anki Desktop or export offline `.apkg`
* **`Anki` mode (AnkiConnect):** Connect directly to Anki Desktop (`127.0.0.1:8765`), pick any deck from a searchable collapsible tree, create cards with `⌘/Ctrl + Enter`, and undo with `⌘/Ctrl + Z` (even removing the last sent card).
* **`.apkg` mode (iPad, phone & offline):** Queue cards across nested decks (`Course::Maths::Linear Algebra`), save favorites, edit queued cards anytime, and export **1 Super `.apkg`** or separate files in a **`.zip`** (with native iOS Share Sheet support and dark-mode-friendly cards).
* **Tags, presets & universal WebP:** Tag cards with real **Anki tags** (plus starred quick-access chips, a sticky **Keep** toggle, and AnkiConnect `getTags` autocomplete). Choose **Image quality** (`Compact / Standard ★ / High`) inside the collapsed `Note type · Quality` drawer — and enjoy **WebP compression everywhere**, including Safari/iOS and offline `file://` via a bundled `libwebp` WASM encoder.
* **`Paths` editor & phone layout:** Reorganize or merge existing `.apkg` files (including modern Zstd `.anki21b` exports) into 1 Super `.apkg` with batch prefixes and find/replace, plus a dedicated **Card / PDF** mobile tab bar on phones.
* **Config backup:** **Settings** is organized into two tabs (**General** and **Sync & Backup**). Export your settings, favorites, saved tags, quality preset, and custom shortcuts as a `.json` file from **Settings → Sync & Backup**, and import it on another device.
* **Optional Cloud Sync (web version):** Using AnkiCreator on multiple devices? You can optionally sign in with **Google** or **GitHub** in **Settings → Sync & Backup** (EU Firestore, **zero analytics/tracking**).
  * **Zero-knowledge E2EE:** All synced state (preferences, theme, language, favorite deck paths, saved tags, custom Front/LaTeX shortcuts, daily card counter, and text-only drafts) is encrypted on your device before upload using a **separate AnkiCreator passphrase** (`PBKDF2-SHA256`, 600,000 iterations + `AES-256-GCM` + `gzip`, `schemaVersion: 2`). Google/GitHub login is used solely to identify your sync slot in Firebase Auth — all synced app data in Firestore is unreadable ciphertext even to the project admin.
  * **Password manager auto-save & Recovery Key:** Uses a distinct `AnkiCreator — <email>` autofill entry so **Chrome, Safari, and Apple Passwords** save it separately from FocusBoard. The unlocked key is persisted locally in `IndexedDB` as a non-extractable `CryptoKey` (wiped on sign-out), paired with a one-time printable/downloadable **Recovery Key**.
  * **GDPR deletion & local-only boundaries:** Settings includes two-step buttons to delete either AnkiCreator's cloud data or your entire cloud account (both apps + Firebase Auth account) without touching local data. **PDFs, cropped images, `.apkg` files, and `anki_connect_api_key_v1` always stay 100% local**, anonymous/offline boots make zero requests to Google/Firebase, and opening the Offline ZIP via `file://` cleanly disables Cloud Sync.

| Direct Anki Desktop sync (AnkiConnect) | `.apkg` Path Editor & Super `.apkg` merger |
| :---: | :---: |
| <img src="docs/screenshots/ankiconnect-connected.png" alt="Anki Direct Sync mode showing green AnkiConnect Connected popover, live MathJax preview, cropped theorem, tag, and Create card button" width="100%" /> | <img src="docs/screenshots/apkg-paths.png" alt="Edit & Merge Decks (.apkg) modal in Scrapbook theme showing two imported single-deck files renamed with a Semester 1 batch prefix, Before and After paths, and Merge into 1 Super .apkg button" width="100%" /> |

<details>
<summary><strong>More screenshots (Anki deck tree & mobile view)</strong></summary>
<br />

<p align="center">
  <img src="docs/screenshots/ankiconnect-deck-tree.png" alt="Searchable collapsible Anki deck tree with nested Course, Chemistry, English, Maths, and Physics decks" width="85%" />
</p>

<p align="center">
  <img src="docs/screenshots/mobile-view.png" alt="Responsive phone layout with Card / PDF bottom tab bar, live MathJax preview, cropped theorem on Back, and tags" width="280" />
</p>

</details>

---

## 5 Themes

Switch themes anytime by clicking the **top-left logo icon** (with a crisp pop animation on desktop, tablet, and phone) or via the visual **mini-world theme picker** in **Settings → General** (**Forest**, **Space**, **Minimal**, **Scrapbook**, and **Pastel**):

<p align="center">
  <img src="docs/screenshots/themes-cycle.gif" alt="Clicking the top-left logo icon to cycle through all 5 AnkiCreator themes: Forest, Space, Minimal, Scrapbook, and Pastel" width="90%" />
</p>

| Forest | Minimal | Space |
| :---: | :---: | :---: |
| <img src="docs/screenshots/theme-forest.png" alt="Forest theme showing Minkowski inequality and queued cards" width="100%" /> | <img src="docs/screenshots/theme-minimal-dark.png" alt="Minimal theme showing the Nephron blood flow anatomy diagram cropped into Back" width="100%" /> | <img src="docs/screenshots/theme-space.png" alt="Space theme with handwritten Cauchy–Schwarz proof" width="100%" /> |

| Pastel | Scrapbook |
| :---: | :---: |
| <img src="docs/screenshots/theme-pastel.png" alt="Pastel theme showing antihypertensive drug classes comparison table" width="100%" /> | <img src="docs/screenshots/theme-scrapbook.png" alt="Scrapbook theme with handwritten ACE Inhibitors pharmacology notes" width="100%" /> |

---

## Offline ZIP & Platforms

Prefer running from a local folder instead of the hosted browser app?

1. **[Download the Offline ZIP](https://github.com/fuyuu1201/AnkiCreator/releases/latest)** and unzip it.
2. **Desktop (macOS / Windows / Linux):** Open `index.html` in your browser (or run `python3 -m http.server 8000` and open `http://localhost:8000`).
3. **Android:** Open the unzipped folder with any local HTML viewer app, then open exported `.apkg` files in **AnkiDroid**.
4. **iOS / iPadOS:**
   > [!IMPORTANT]
   > Safari doesn't let multi-file web apps run directly from the **Files** app. To use the ZIP locally offline instead of the browser app above, import the unzipped folder into an App Store HTML viewer (personally, on iPad I use [**HTML Local Library**](https://apps.apple.com/fr/app/html-local-library-for-safari/id6785046088)) and open `index.html`. Exported `.apkg` files open in **AnkiMobile** via **Share → Open in AnkiMobile**.

### Optional: Connect Anki Desktop (AnkiConnect)
1. Install [AnkiConnect](https://ankiweb.net/shared/info/2055492159) (`2055492159`) in Anki Desktop.
2. In Anki, open **Tools → Add-ons → AnkiConnect → Config**, add `"https://fuyuu1201.github.io"` and/or `"http://localhost:8000"` (when serving locally with `python3 -m http.server 8000`) to `webCorsOriginList`, and restart Anki.
   > [!TIP]
   > For extra protection, you can set an optional `"apiKey"` in AnkiConnect's config and enter the same key in **Settings → General → AnkiConnect API key**. Because `webCorsOriginList` applies to the entire origin (every site hosted under `https://fuyuu1201.github.io`), using an `apiKey` prevents other pages on the same origin from calling AnkiConnect without it. The key is kept in local browser storage only and is never included in `.json` config exports.
   > [!WARNING]
   > Never add `"null"` to `webCorsOriginList` — any website using a sandboxed iframe sends `Origin: null` and could access your local Anki collection. If opening `index.html` directly via `file://`, use **`.apkg` mode** or run `python3 -m http.server 8000` for AnkiConnect.
3. Open **Settings → General** (gear icon) and switch the export mode to **Anki (AnkiConnect)**.

---

## Shortcuts & Gestures

| Shortcut / Gesture | Action |
| :--- | :--- |
| `⌘/Ctrl + Enter` | Create / queue card (or save / split occlusion in the Annotator) |
| `⌘/Ctrl + Z` | Undo (including reverting the last sent or queued card) |
| `⌘/Ctrl + V` | Paste screenshot from clipboard |
| `⌘/Ctrl + +` / `-` or `Ctrl + Wheel` | Zoom PDF in / out |
| `←` / `→` or `PageUp` / `PageDown` | Previous / next PDF page |
| `Space + Drag` | Pan zoomed image in the Annotator |
| **Apple Pencil / Stylus** | Crop directly even in `Scroll` mode |
| **Finger hold `0.3s` + drag** | Crop in `Scroll` mode (or toggle `Capture` for 1-finger crop) |
| **2-finger pinch** | Zoom & pan PDFs or images in the Annotator |

---

## License & Credits

Licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)** — see [LICENSE](LICENSE). For technical architecture, offline caching, and project layout, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

Full disclosure, I'm a student and not a developer, so I built it with the help of Gemini.
