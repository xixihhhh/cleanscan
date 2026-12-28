<div align="center">

<img src="docs/assets/social-preview.png" alt="CleanScan Archival Lightbox Studio" width="100%" />

# CleanScan · 净扫台

**100% Local-First Offline PWA Document Scanner — Erase Exam Handwriting, Auto-Detect Document Corners, Flatten Shadowed Contracts & Preserve Red Official Seals.**

*Zero cloud upload · Zero watermark · Installable Offline PWA · Free open-source alternative to CamScanner / 扫描全能王 / 试卷宝*

[![Live Offline Studio](https://img.shields.io/badge/Live_Offline_PWA-xixihhhh.github.io%2Fcleanscan-0C0C0E?style=flat-square)](https://xixihhhh.github.io/cleanscan/)
[![CI](https://img.shields.io/github/actions/workflow/status/xixihhhh/cleanscan/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/xixihhhh/cleanscan/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/xixihhhh/cleanscan?style=flat-square&color=DC2626)](https://github.com/xixihhhh/cleanscan/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-53514B?style=flat-square)](LICENSE)

[**Launch Installable Offline PWA →**](https://xixihhhh.github.io/cleanscan/) · [**简体中文文档**](README.zh-CN.md) · [**CLI Quickstart**](#cli--local-server)

<br />

<img src="docs/assets/demo.gif" alt="CleanScan Interactive Demo — Split Curtain, Manual Brush Undo/Redo, Sobel Auto-Detect Corners & Red Seal Protection" width="100%" />

*Live interactive recording: sliding the archival split curtain across a shadowed math exam → manual `Erase Mark` retouch brush with Undo/Redo → 1-click Sobel `Auto-Detect Corners` on a skewed contract → Obsidian Dark Mode with automatic red official seal protection.*

</div>

---

## Why CleanScan?

Scanning a child's exam paper to print a blank re-test sheet, or photographing a stamped business contract at home, shouldn't force you to upload private documents to commercial clouds, sit through ads, or pay subscriptions just to remove watermarks.

**Browser PWA** — Open the studio online once and let it finish caching. You can then scan and export fully offline while the cache is available. Images stay in your browser and are never sent to third parties.

**Node.js CLI** — Batch processing runs locally after installation. The CLI uses JavaScript dependencies and needs no native compilation.

---

## Studio Previews

### 1. Real-Time Split Curtain — Exam Handwriting & Shadow Removal (Warm Alabaster Lightbox)

![CleanScan Light Studio — Math Exam Handwriting Eraser](docs/assets/studio-light-exam.png)

*Left: smartphone-captured exam with diagonal phone shadow, warm yellow cast, blue ballpoint solutions, graphite pencil notes, and red teacher grading marks. Right: spotless 300DPI blank archival sheet.*

### 2. Red Official Seal Protection — Stamped Contract in Obsidian Dark Mode

![CleanScan Dark Studio — Red Official Seal Protection](docs/assets/studio-dark-contract.png)

*Blue margin notes, red reviewer checkmarks, desk skew, and corner lamp shadow vanish — while the crimson circular official seal (`★ 净扫台数字档案演示专用章`) is automatically detected by spatial ring geometry and preserved sharp and vivid.*

### 3. Mistake-Problem Region Cropper & 300DPI A4 Worksheet Composer

![CleanScan Mistake A4 Composer](docs/assets/studio-composer-a4.png)

*Drag-select wrong questions across multi-page exams to auto-compose crisp numbered printable A4 worksheets (1-column or 2-column, 150/300 DPI) with re-working space and instant PDF export.*

---

## Deterministic Computer-Vision Engine

No fake CSS filters. Every stage operates directly on raw `Uint8ClampedArray` RGBA pixels in `src/engine/` and is backed by pixel-level Vitest assertions:

| Module | Algorithm | What It Solves |
| --- | --- | --- |
| **`src/engine/illumination.ts`** | Multi-scale whiteness-maximizing morphological dilation (`lum - 0.65 * chroma`) + 2-pass separable box blur + division normalization `255 * src / bg` | Eliminates harsh diagonal smartphone shadows, fold creases & yellow lamp cast without washing out crimson seals |
| **`src/engine/handwriting.ts`** | HSV + perceptual luminance/chroma ink separation + 2px dilated `blackPrintHalo` + connected-component circular ring detector (4-quadrant balance + 12-sector perimeter test) | Independently erases **Blue Pen**, **Red Grading Marks**, and **Light Graphite Pencil** while preserving crisp black print AND **Official Red Seals** |
| **`src/engine/quad-detect.ts`** | Multi-channel 3×3 Sobel gradient edge map + convex hull + exact $O(k^2)$ max-area inscribed quadrilateral corner finder + edge-normal support scoring | 1-click **Auto-Detect Corners** locates skewed document sheets on dark, wooden, or isoluminant colored desks with live confidence readout |
| **`src/engine/brush-history.ts`** | Immutable Undo/Redo stroke stack (`Erase Mark` & `Protect Seal/Text`) | Real interactive manual canvas retouching with `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z` and live brush radius preview |
| **`src/engine/perspective.ts`** | Exact 3×3 planar homography solver via partial-pivoting Gaussian elimination + bilinear backward pixel warp | Flattens skewed photos into razor-straight `Auto`, `A4 Portrait`, `A4 Landscape`, or `US Letter` documents |
| **`src/engine/composer.ts`** | Multi-crop 2D flow composer with embedded pure-TS 5×7 archival bitmap renderer | Lays out selected mistake regions with `A4 / B5 / 16K` paper presets, `0% / 30% / 50%` dot-grid, ruled or blank answer space, `NAME / DATE / SCORE` header bar & `01 / 02 / 03` badges |
| **`src/engine/pdf.ts`** | Pure-JS `%PDF-1.4` writer with local Flate compression (`/DCTDecode` JPEG & lossless `/DeviceRGB`, exact `xref` offsets) | Exports watermark-free multi-page PDFs sized to exact `A4` (`595.28 × 841.89 pt`), `B5` (`498.90 × 708.66 pt`), or `16K` (`524.41 × 737.01 pt`) |
| **`src/engine/zip-export.ts`** | Zero-dependency PKZIP 2.0 packager (STORE + pure-TS RFC 1951 DEFLATE, CRC-32, UTF-8) + side-by-side comparison card renderer | Packages all cleaned pages (`01_page.png` / `.jpg`) plus optional Before/After comparison cards into 1 print-shop-ready `.zip` archive |
| **`src/engine/heic.ts`** | Lazy-loaded local `libheif-js` WASM decoder (split chunk, zero external CDN) | Decodes iPhone AirDrop `.HEIC` / `.HEIF` exam & contract photos 100% locally in browser RAM |
| **`src/engine/pdf-import.ts`** | Locally bundled `pdfjs-dist` Web Worker (zero external CDN, precached in `sw.js`) + 2× high-DPI white-backdrop page rasterizer | Drop any multi-page scanned exam booklet or contract `.pdf` directly into the Document Queue for full-booklet handwriting erasure & clean PDF re-export |

---

## Desktop & Mobile Web Studio Features (v0.5.0)

- **Pure-Local Batch ZIP Export (Print-Shop Ready)**: Export every cleaned page in one click as a `.zip` archive (`01_page.png` / `.jpg` with UTF-8 filenames and optional side-by-side Before/After comparison card PNGs) directly from the toolbar, inspector, or CLI (`--zip <out.zip> --compare-card`).
- **Re-Practice Exam Sheet Mode**: In the Mistake/Exam Composer, choose **`A4` / `B5` / `16K`** paper presets, add **`0% / 30% / 50%`** **Dot grid**, **Ruled** or **Blank** answer workspace beneath each question, and enable the printable **`NAME / DATE / SCORE`** exam header bar — reflected live in preview and exported PDFs.
- **iPhone `.HEIC` WASM + Multi-Page `.pdf` Input (100% Offline Local)**: Drop AirDrop iPhone `.HEIC`/`.HEIF` photos (lazy-loaded local `libheif-js` WASM chunk) or multi-page scanned `.pdf` booklets (locally bundled `pdfjs-dist` worker at **2× scale**, precached in `sw.js`) directly into the queue — zero external CDN.
- **In-App WebView Guard & OS File Handling**: Automatically detects WeChat / XHS / QQ / Weibo / Lark embedded browsers with a 1-click Copy Link guide, registers PWA `file_handlers` via `window.launchQueue`, and supports notched mobile safe areas (`viewport-fit=cover`).
- The network panel counts cross-origin resources observed by the browser. It cannot measure upload bytes. Files are processed locally.
- **Automatic Browser Language Detection**: Automatically resolves `URL ?lang=zh|en` → `localStorage` → `navigator.language`, greeting Chinese users in Simplified Chinese and global users in English on first paint.
- **Dedicated Mobile (`390×844`) Responsive Studio**: Below `900px`, switches cleanly to a fixed bottom segmented bar (**Canvas** | **Controls** | **Pages**) with touch-friendly split curtain dragging and a persistent top PDF export CTA.
- **True Offline Installable PWA**: Open [xixihhhh.github.io/cleanscan](https://xixihhhh.github.io/cleanscan/) and click **Install Offline App** (`manifest.webmanifest` + cache-first `sw.js` Service Worker), or download the standalone offline ZIP from Releases. Launches cleanly even in Airplane Mode.
- **Automatic Sobel 4-Corner Edge Detection**: 1-click **Auto-Detect Corners** in 4-Corner Unwarp finds skewed sheet corners via multi-channel Sobel contours and displays live confidence telemetry before applying 3×3 homography unwarp.
- **Multi-Page Batch Filmstrip**: Drag-and-drop multiple PNG/JPG/WebP scans or multi-page PDFs, paste screenshots directly with `Ctrl/Cmd + V`, reorder, rotate 90°, duplicate, or **Sync Settings to All Pages** in one click.
- **Interactive Manual Retouch Brush Studio**: Paint directly on the canvas with **Erase Mark** (clean stray smudges/pencil to pure paper white), **Protect Seal/Text** (lock arbitrary crimson stamps, signatures, or fine printed text against erasure), or **Restore Raw**, backed by full **Undo (`Ctrl/Cmd + Z`) & Redo (`Ctrl/Cmd + Shift + Z`)** history.
- **4 Archival Presets + Custom Presets**: Built-in `Blank Exam`, `Contract + Seal`, `Notes Shadow Fix`, `Archival B&W`, plus `localStorage`-persisted custom presets and JSON scan recipe export/import (compatible with CLI `--config`).
- **Full Bilingual UI (`简体中文` / `English`)** + **Warm Alabaster / Pure Obsidian Theme** + **Keyboard Shortcuts Modal (`?`)**.
- **Built-In Procedural Demo Documents**: Test Math Exam, Stamped Contract, and Physics Notes in 1 click without uploading your own files first.

---

## Booklets and answer templates

Drop a folder or select **Choose a folder**. CleanScan walks subfolders in natural order, so page 2 comes before page 10. The first import removes the two welcome examples. Drag thumbnails, press **Alt + ↑/↓** on a focused page, or use the arrow buttons. **Delete** removes the focused page from the queue. Choose a preset, sync all pages, and export one A4 PDF. The PDF embeds the cleaned pixels losslessly. The browser fits large photo imports to a 2200 px long edge.

For worksheets choose blank, a 5 mm dot grid or 8 mm rules. Change the pitch from 2 to 12 mm. The preview, PNG and PDF use the same page images at 150 or 300 DPI.

```sh
# Reorder a folder containing three PNG/JPEG pages
cleanscan scan ./exam --order 3,1,2 --preset exam --pdf exam.pdf -o ./clean
cleanscan compose ./questions --answer-style dot-grid --answer-spacing 6 --answer-space 50 --dpi 300 --png-dir ./sheets -o practice.pdf
```

## CLI & Local Server

Use Node.js 20 or later. Installing from source or a GitHub Release `.tgz` requires npm to resolve three runtime dependencies, `fflate`, `jpeg-js` and `pngjs`. A fresh `npx` run downloads the archive from GitHub and normally fetches dependencies from the npm registry or your configured mirror. For offline work, install the CLI and its dependencies in advance, then run `cleanscan` locally.

```bash
# Run built-in realistic demo (generates before/after PNGs + 2-page A4 PDF + optional ZIP)
npx -y --package https://github.com/xixihhhh/cleanscan/releases/download/v0.5.0/cleanscan-cli-v0.5.0.tgz cleanscan demo -o ./demo-out --pdf ./demo-out/demo.pdf --zip ./demo-out/demo.zip

# Batch-clean a folder of shadowed exam sheets into a blank A4 PDF + print-shop ZIP with comparison cards
npx -y --package https://github.com/xixihhhh/cleanscan/releases/download/v0.5.0/cleanscan-cli-v0.5.0.tgz cleanscan scan ./raw-exams -o ./clean-exams --preset exam --pdf blank-exam.pdf --zip cleaned-pages.zip --compare-card

# Clean photographed contracts while protecting red official seals & auto-unwarping
npx -y --package https://github.com/xixihhhh/cleanscan/releases/download/v0.5.0/cleanscan-cli-v0.5.0.tgz cleanscan scan ./contracts -o ./clean-contracts \
  --preset contract --protect-seal --auto-unwarp --pdf archive.pdf

# Compose cropped mistake screenshots onto a B5 / 16K / A4 re-practice exam sheet with 30% lined answer space & header bar
npx -y --package https://github.com/xixihhhh/cleanscan/releases/download/v0.5.0/cleanscan-cli-v0.5.0.tgz cleanscan compose q1.png q2.png q3.png -o practice-b5.pdf \
  --paper B5 --dpi 300 --columns 1 --answer-space 30 --answer-style lined --header-bar --title "MATH REVIEW"

# Self-host the 100% offline Web Studio locally on 127.0.0.1
npx -y --package https://github.com/xixihhhh/cleanscan/releases/download/v0.5.0/cleanscan-cli-v0.5.0.tgz cleanscan serve --port 4173
```

### Using Studio Recipes in CLI

Export `cleanscan-recipe.json` from the Web Studio inspector and replay the exact same deterministic pixel pipeline across hundreds of files:

```bash
npx -y --package https://github.com/xixihhhh/cleanscan/releases/download/v0.5.0/cleanscan-cli-v0.5.0.tgz cleanscan scan ./folder -o ./out --config ./cleanscan-recipe.json --pdf batch.pdf --zip batch.zip --json
```

---

## Development & Verification

```bash
git clone https://github.com/xixihhhh/cleanscan.git
cd cleanscan
npm install

npm run dev        # Local Vite dev studio
npm run typecheck  # Strict TypeScript (Web + CLI)
npm test           # Deterministic pixel-level CV, PDF import, privacy audit, language & CLI tests
npm run build      # Build dist/ CLI + docs/ offline Web Studio (with local pdf.js worker & PWA sw.js)
```

## Privacy Guarantee

CleanScan makes **zero external network requests**. There are no remote font CDNs, no telemetry endpoints, no cloud OCR APIs, and no tracking scripts. Every scan happens strictly in local RAM.

## License

MIT © [xixihhhh](https://github.com/xixihhhh)
