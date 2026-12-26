# Changelog

All notable changes to **CleanScan (净扫台)** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- **Pure-Local Lazy-Loaded `.HEIC` / `.HEIF` Decoding**: Added `libheif-js` local WASM bundle split into a lazy Vite chunk (`src/engine/heic.ts`) so iPhone AirDrop exam/contract `.HEIC` photos decode 100% locally in desktop Chrome/Edge without enlarging the initial JS bundle or touching external CDNs.
- **In-App WebView Guard Banner**: Detects WeChat, Xiaohongshu (XHS), QQ, Weibo, and Lark embedded WebViews (plus `?webview=1` verification flag), showing a dismissible bilingual bar guiding users to tap `···` → "Open in Browser / 在浏览器打开" with 1-click Copy Link.
- **PWA `file_handlers` + `launchQueue` Integration**: Registered `image/*`, `.heic`, `.heif`, and `application/pdf` handlers in `manifest.webmanifest` and wired `window.launchQueue?.setConsumer(...)` so OS-launched files open directly in the studio.
- **iPhone Safe-Area Support (`viewport-fit=cover`)**: Enabled full notched iPhone safe-area insets for the mobile bottom navigation bar and viewport shell.
- **Security Audit Workflow & Branded 404**: Added `.github/workflows/security.yml` (`npm ci && npm audit --audit-level=high`), enabled GitHub Vulnerability Alerts & Automated Security Fixes, and added branded `docs/404.html`.

### Security & Fixes
- Upgraded `vitest` to `^5.1.2` and `vite` to `^6.4.6`, resolving all critical/high `npm audit` findings (`tinypool` / `@vitest/mocker`) with 0 vulnerabilities.
- Aligned `@types/react` and `@types/react-dom` to `^18.3.x` and regenerated `package-lock.json` so strict `npm ci` passes cleanly without `--legacy-peer-deps`.

## [0.3.0] - 2026-12-26

### Added
- **Multi-Page Local PDF Input**: Rasterizes multi-page PDF documents locally at crisp 2× scale via locally bundled `pdfjs-dist` worker (zero external CDN) with live page progress bar and 300DPI A4 PDF re-export.
- **Live Zero-Upload Privacy Audit Popover**: Backed by `PerformanceObserver`, displaying real-time uploaded bytes (`0 B`), external request counter (`0`), same-origin asset count, Service Worker status, and Airplane Mode verification guidance.
- **Automatic Browser Language Detection**: Deterministic initial locale selection (`?lang=zh|en` → `localStorage` → `navigator.language`).
- **390px Mobile Studio UX**: Dedicated mobile bottom segmented navigation (`Canvas` / `Controls` / `Pages`), compact mode switcher, and 2-column visual page grid.

### Changed
- Replaced bare `npx` instructions across docs and UI with zero-404 GitHub Release tarball `npx -y --package <release-tgz> cleanscan` commands.

## [0.2.0] - 2026-12-26

### Added
- **Offline Installable PWA**: Cache-first Service Worker (`docs/sw.js`), Web App Manifest, standalone icons, and cross-platform install modal.
- **Sobel Auto-Corner Detector**: Contour-based automatic 4-corner document quad detection with confidence scoring.
- **Manual Retouch Brushes with Undo/Redo**: Interactive Protect Seal/Text, Erase Mark, and Restore Raw brushes backed by full `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z` history.
- **SEO & Discovery Assets**: Added `robots.txt`, `sitemap.xml`, `llms.txt`, OpenGraph/Twitter social preview, and animated demo GIF.

## [0.1.0] - 2026-12-26

### Added
- Initial release of CleanScan offline document scanner, pure-TypeScript computer-vision engine (shadow removal, handwriting ink separation, circular crimson official seal protection, 3×3 homography perspective unwarp, 300DPI A4 mistake worksheet composer, zero-dependency multi-page PDF writer), Web Studio, and cross-platform CLI.
