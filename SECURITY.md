# Security Policy

## Local-First Privacy Architecture

CleanScan (`净扫台`) is engineered so that **zero user documents, images, or OCR/scan pixels ever leave the user's device**:

- **Web Studio**: All computer-vision pipelines (`src/engine/*`), canvas rendering, and PDF generation execute strictly in browser memory with zero third-party network uploads and zero external font/analytics beacons.
- **CLI & Local Server**: `cleanscan serve` binds to `127.0.0.1` by default, enforces strict root-directory path containment (`403` on traversal attempts), and makes zero outbound requests.

## Supported Versions

| Version | Supported |
| ------- | --------- |
| `0.1.x` | Yes       |

## Reporting a Vulnerability

If you discover a security issue (for example, path traversal in `cleanscan serve`, malicious image parsing crash, or an unexpected network request):

1. Please **do not** disclose it publicly in an issue before we can coordinate a fix.
2. Open a private GitHub Security Advisory via **Security → Advisories → Report a vulnerability** on `xixihhhh/cleanscan`.
3. Include reproduction steps, Node.js/browser version, and sample input if applicable. We aim to respond within 48 hours.
