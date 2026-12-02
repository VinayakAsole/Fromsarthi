# FormSarthi — Exam & Scholarship Document Assistant

**FormSarthi** is a zero-knowledge, privacy-first web and installable mobile PWA built to help students and job applicants store documents securely, resize photos/signatures/PDFs to strict portal KB limits, convert formats locally, and look up verified certificate details in **English**, **मराठी (Marathi)**, and **हिंदी (Hindi)**.

---

## Screenshots

### 1. Zero-Knowledge Vault Sign-In & Biometrics
![FormSarthi AuthGate Sign-In](docs/screenshots/auth.png)

### 2. Encrypted Document Vault & Expiry Guardrails
![FormSarthi Document Vault](docs/screenshots/vault.png)

### 3. Precision Resizer Studio (Images & Multi-Page PDFs)
![FormSarthi Precision Resizer Studio](docs/screenshots/resizer.png)

### 4. Universal Local File Converter
![FormSarthi Universal File Converter](docs/screenshots/converter.png)

### 5. Multilingual Form Q&A Assistant (Voice & Text)
![FormSarthi Form Q&A Assistant](docs/screenshots/assistant.png)

---

## Core Features

- **Zero-Knowledge Document Vault**:
  - Documents are encrypted client-side with **AES-256-GCM** using a per-user Master Vault Key (`MVK`) before writing to browser IndexedDB (`ownerId`-isolated) or syncing encrypted blobs (`GET`/`PUT`/`DELETE /api/vault/sync`) between Phone and Website.
  - Supports **Password unlock**, **Biometric WebAuthn Passkeys** (with hardware PRF upgrade), **Offline Recovery Key** (`FS-XXXX-XXXX-XXXX-XXXX`), portable **`.fsbackup`** export/restore, and **15-minute inactivity auto-lock**.
  - SHA-256 duplicate-upload detection and Indian Financial Year expiry checks (blocks expired certificate export/copy and surfaces cautions/errors in Notifications).
- **Precision Resizer Studio**:
  - Presets for **MPSC Photo**, **MPSC Signature**, **SSC / IBPS Photo**, **MahaDBT Certificate**, **NSP Document**, and **Custom** (`px` or `cm` with DPI).
  - Supports cropping both images and **multi-page PDFs** (`pdfjs-dist`), plus binary-search JPEG/PDF KB fitting (with EXIF COM padding when portals require a minimum KB size).
- **Universal Browser File Converter**:
  - Converts **PDF → JPG / PNG / WebP / TXT**, **Merge PDFs**, **Images → PDF**, **PNG/JPG/WebP/SVG conversions**, **Image → `.ico`**, **Unicode/Devanagari Text/Markdown → PDF**, **JSON ↔ CSV**, **Markdown → HTML**, and **HTML → TXT** — 100% locally in your browser.
- **Form Q&A Assistant**:
  - Voice and text search across Vault fields in English, Marathi, and Hindi, highlighting the direct answer with 1-click copy and expired-document protection.

---

## Download & Install Application

### Live App (Web & Installable Android/iOS PWA)
- **Open Live App**: **[https://fromsarthi-production.up.railway.app](https://fromsarthi-production.up.railway.app/)**

### Option 1: Install as an App on Android / iOS / Desktop (PWA)
1. Open **[https://fromsarthi-production.up.railway.app](https://fromsarthi-production.up.railway.app/)** in **Chrome** (Android/Desktop) or **Safari** (iOS).
2. Tap **Install App** inside FormSarthi (or Chrome's **Add to Home screen / Install app**).
3. FormSarthi installs as a standalone app (`display: standalone` via [manifest.webmanifest](public/manifest.webmanifest) and [sw.js](public/sw.js)) with **no browser URL bar** and offline support for Vault, Resizer, Converter, and local Q&A.

### Option 2: Download Source Code
- **Download ZIP**: [Fromsarthi-main.zip](https://github.com/VinayakAsole/Fromsarthi/archive/refs/heads/main.zip)
- **Clone with Git**:
  ```bash
  git clone https://github.com/VinayakAsole/Fromsarthi.git
  cd Fromsarthi
  ```

---

## Local Development & Running

Requires **Node.js >= 24.0.0** (uses built-in `node:sqlite`).

```bash
npm install
cp .env.example .env.local   # Add your GEMINI_API_KEY
npm run dev:server           # Starts security/sync backend on http://127.0.0.1:8787
npm run dev                  # Starts Vite dev server on http://localhost:5173
```

---

## Verification & Production Deployment

```bash
npm run lint                 # Oxlint check
npm test                     # Unit crypto/domain tests + backend isolation tests
npm run build                # TypeScript check + production Vite bundle (dist/)
npm start                    # Serves built dist/ + /api/* on PORT (default 8787)
```

Set these environment variables on your production host (Render / Railway / Fly.io / VPS):
- `NODE_ENV=production`
- `HOST=0.0.0.0`
- `DATA_DIR=/var/data/formsarthi` *(mount a persistent disk here for SQLite)*
- `PUBLIC_ORIGIN=https://<your-domain>`
- `SERVER_WRAP_SECRET=<random 64-char hex secret>`
- `GEMINI_API_KEY=<your Gemini API key>`
- `TRUST_PROXY=1`

---

## License

Licensed under the [MIT License](LICENSE) © 2026 **Vinayak Asole**.
