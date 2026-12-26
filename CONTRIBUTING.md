# Contributing to CleanScan (`净扫台`)

Thank you for helping make local-first document scanning free, private, and watermark-free!

## Development Setup

Requirements: **Node.js >= 20** and **npm >= 10**.

```bash
git clone https://github.com/xixihhhh/cleanscan.git
cd cleanscan
npm install
```

### Common Commands

```bash
npm run dev         # Start local Vite dev server for Web Studio
npm run typecheck   # Strict TypeScript check (Web + CLI)
npm test            # Run full Vitest pixel-level CV & CLI test suite
npm run build       # Build CLI (dist/) + Offline Web Studio (docs/)
```

## Architecture Guidelines

- **Pure Engine (`src/engine/`)**: Keep every CV algorithm (`color.ts`, `illumination.ts`, `handwriting.ts`, `perspective.ts`, `composer.ts`, `pdf.ts`, `pipeline.ts`) pure TypeScript operating on `RGBAImage` so the exact same pixel math runs in Browser RAM and Node CLI.
- **Zero Cloud / Zero Network Beacons**: Never introduce external CDN font loads, telemetry, or upload endpoints.
- **Bilingual Parity**: Every UI string added to `src/web/i18n.ts` must be translated cleanly in both `zh` (简体中文) and `en` (English).
- **Tests First**: Every new algorithm or flag should ship with deterministic pixel-level Vitest coverage in `test/`.

## Pull Request Checklist

- [ ] `npm run typecheck` passes with 0 errors
- [ ] `npm test` passes completely
- [ ] `npm run build` updates `docs/` cleanly when Web Studio changes
- [ ] PR description explains user-facing impact and verification steps
