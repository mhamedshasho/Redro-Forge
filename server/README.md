# REDRO FORGE — Local AI Bridge

This is a personal local backend. It is not a hosted service and does not use Cloudflare, Supabase, or a database.

## Requirements

- Node.js 20.6 or newer
- npm
- At least one configured provider: Gemini API, Groq API, OpenRouter API, Cerebras API, or Ollama running locally.

The hosted adapters are pinned in code to the free-tier model routes: Gemini 2.5 Flash free tier, Groq developer free tier model, OpenRouter free router, and Cerebras developer free tier model. Ollama runs locally. No paid model selector or paid provider is included. Free quotas, account eligibility, and model availability can change. There is no way for a client application to guarantee that a third-party account will never charge if the account has billing enabled; use provider accounts without paid billing and monitor their usage pages. The bridge never attempts to bypass quotas.

## Setup

From the `server` folder, run:

```bash
npm run bootstrap
```

The bootstrap command installs dependencies, creates a local Ed25519 signing keypair, creates the owner's perpetual `forge,pdf` license, downloads Arabic and English OCR language data, and creates `.env` with a random local access token. It asks for the owner's license name. It does not configure hosted AI providers; add optional free-tier API keys to `.env` or install Ollama for local inference.

To issue a separate license for your uncle:

```bash
npm run license:issue -- --licensee="Uncle" --days=never --features=pdf
```

The resulting `license-*.txt` file is the license to share. Use `--features=forge,pdf` if that person should also use the personal AI builder. The signing private key stays in `license-private.pem`; never share it or commit it.

The licensee installs the project, runs `npm install`, then runs `npm run setup:licensee -- --public-key=ISSUER_PUBLIC_KEY` using the `FORGE_LICENSE_PUBLIC_KEY` value from the owner’s `.env`. This configures the same verification key without giving away the private signing key. The licensee then starts the local server and enters their own local access token plus the license file they received.

Start the local engine with:

```bash
npm start
```

The server binds to `127.0.0.1` by default and accepts only configured browser origins. Do not change the host to `0.0.0.0` unless you understand and intentionally configure LAN exposure.

## Multi-provider workflow

- The local Ollama model is preferred in the first batch when enabled, then up to FORGE_MAX_PARALLEL providers run in parallel. The router targets two successful independent answers and only moves to the next provider batch when the first batch does not produce enough usable answers.
- When Ollama is available, it is preferred as the synthesis model so cloud API quota is conserved.
- Providers that report daily quota exhaustion are paused for 24 hours; rate-limit responses use a cooldown, and other transient failures use a short cooldown. Other providers continue independently.
- If every provider is paused, the server returns a waiting state and the PWA keeps the task in local storage, then retries automatically. A saved task is resumed when the PWA is opened again and the local engine is available.
- A local Ollama provider can continue work without cloud API quotas when installed, enabled, and supplied with a suitable model.
- Successful independent answers are passed to one configured synthesis provider.
- If synthesis fails, the bridge returns the successful provider answers separately.
- A provider error does not cancel successful responses from other providers.
- The server does not store prompts or model responses. A pending prompt is retained in this browser's local storage until it succeeds or is manually cleared.

## Security and privacy

- Provider API keys stay in the local .env file and are sent only from this local server to the selected provider.
- The browser talks to 127.0.0.1; provider keys are never sent to the browser.
- /api/chat and /api/pdf/convert require both FORGE_ACCESS_TOKEN and a valid signed license.
- License signatures use Ed25519. The private signing key remains on the license issuer’s computer; the server stores only the public verification key.
- A license includes the licensee name, features, issue date, and optional expiry. Features are `forge` and `pdf`.
- The local server has a request-size limit, a timeout, an origin allowlist, and a basic per-minute request limit.
- Prompts are sent to every enabled provider. Do not include passwords, private keys, or sensitive personal information.
- Free API providers are third parties. Their own privacy and retention policies apply.
- No local AI model is downloaded automatically. Ollama must be installed separately and the configured model must already be available.

## API

- GET /api/health — provider availability metadata, no keys.
- POST /api/chat — authenticated JSON body: { "prompt": "..." }.
- GET /api/license/verify — validates the signed license in the `X-Forge-License` header.
- POST /api/pdf/convert?format=docx|txt&ocr=auto — converts PDF text to editable DOCX or TXT. It uses embedded text when available and Arabic/English OCR on scanned pages. Upload the raw PDF as `application/pdf`; include `Authorization` and `X-Forge-License` headers.

This bridge is an early development component. Review the code and provider terms before using it with private project material.

## PDF conversion behavior

- Text-based PDF pages use PDF.js text extraction. The output is editable text, not screenshots.
- Scanned/image-only pages are rendered locally and processed with Tesseract OCR using Arabic and English language data.
- DOCX output is built from recognized text paragraphs. It does not embed page screenshots.
- Layout, columns, tables, unusual fonts, handwriting, and complex RTL formatting may not reproduce perfectly. OCR accuracy depends on scan quality.
- The OCR language data is downloaded once from the open-source Tesseract tessdata_fast project. PDF files themselves stay on the local computer and are not uploaded to an AI API.
- PDF conversion is limited to 50 MB and 500 pages per request.
