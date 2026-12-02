# FormSarthi — Exam & Scholarship Document Assistant

Zero-knowledge encrypted document vault, precision KB/pixel resizer (images & multi-page PDFs), local file converter, and multilingual (English, मराठी, हिंदी) voice/text Form Q&A assistant.

## Key Capabilities
- **Encrypted Vault & Cloud Sync**: Client-side **AES-256-GCM** encryption per user (`MVK` wrapped with password PBKDF2, WebAuthn biometrics, or offline Recovery Key), local IndexedDB isolation, and end-to-end encrypted Phone ↔ Web sync (`/api/vault/sync`) plus portable `.fsbackup` export/restore.
- **Precision Resizer Studio**: Crop images and multi-page PDFs to portal presets (MPSC, SSC/IBPS, MahaDBT, NSP, or Custom px/cm) and solve exact Min–Max KB ranges locally.
- **Universal File Converter**: Convert PDF ↔ JPG/PNG/WebP/TXT, merge PDFs, Images → PDF, JSON ↔ CSV, Markdown → HTML, HTML → TXT, SVG → PNG, ICO, and Unicode/Devanagari Text → PDF in the browser.
- **Form Q&A Assistant**: Local & Gemini-backed field extraction and lookup with 1-click copy and expired-document guardrails.
- **Installable PWA**: Standalone Android/iOS/desktop app support via `manifest.webmanifest` and offline-capable service worker (`sw.js`).

## Local Development
Requires **Node.js >= 24.0.0** (uses built-in `node:sqlite`).

```bash
npm install
cp .env.example .env.local   # set GEMINI_API_KEY
npm run dev:server           # backend API on http://127.0.0.1:8787
npm run dev                  # Vite dev server on http://localhost:5173
```

## Verification & Production
```bash
npm run lint                 # oxlint
npm test                     # unit + backend isolation tests
npm run build                # TypeScript check + Vite bundle (dist/)
npm start                    # serves dist/ + /api/* on PORT (default 8787)
```

Production environment variables: `NODE_ENV=production`, `HOST=0.0.0.0`, `DATA_DIR=/var/data/formsarthi`, `PUBLIC_ORIGIN=https://<your-domain>`, `SERVER_WRAP_SECRET`, `GEMINI_API_KEY`, `TRUST_PROXY=1`.
