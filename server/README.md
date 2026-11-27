# REDRO FORGE — Local AI Bridge

This is a personal local backend. It is not a hosted service and does not use Cloudflare, Supabase, or a database.

## Requirements

- Node.js 20.6 or newer
- npm
- At least one configured provider: Gemini API, Groq API, OpenRouter API, Cerebras API, or Ollama running locally.

The hosted adapters are pinned in code to the free-tier model routes: Gemini 2.5 Flash free tier, Groq developer free tier model, OpenRouter free router, and Cerebras developer free tier model. Ollama runs locally. No paid model selector or paid provider is included. Free quotas, account eligibility, and model availability can change. There is no way for a client application to guarantee that a third-party account will never charge if the account has billing enabled; use provider accounts without paid billing and monitor their usage pages. The bridge never attempts to bypass quotas.

## Setup

1. Copy .env.example to .env.
2. Add only the provider keys you have chosen to use.
3. Set FORGE_ACCESS_TOKEN to a long random secret.
4. Keep .env private and never commit it.
5. Run `npm install` from this directory.\n6. Run `npm run license:keys` once. Copy the printed `FORGE_LICENSE_PUBLIC_KEY=...` line into `.env`. Keep `license-private.pem` offline; never commit it.\n7. Run `npm run license:issue -- --licensee="Your Name" --days=never` to create your own license file. Repeat with your uncle’s name to create his separate license.\n8. Run `npm run ocr:download` once to download the open Arabic and English OCR language data to this computer.\n9. Run `npm start`.

The server binds to 127.0.0.1 by default and accepts only configured browser origins. Do not change the host to 0.0.0.0 unless you understand and intentionally configure LAN exposure.

## Multi-provider workflow

- All configured providers are queried in parallel, up to FORGE_MAX_PARALLEL.
- Successful independent answers are passed to one configured synthesis provider.
- If synthesis fails, the bridge returns the successful provider answers separately.
- A provider error does not cancel successful responses from other providers.
- The server does not store prompts or model responses.

## Security and privacy

- Provider API keys stay in the local .env file and are sent only from this local server to the selected provider.
- The browser talks to 127.0.0.1; provider keys are never sent to the browser.
- /api/chat and /api/pdf/convert require both FORGE_ACCESS_TOKEN and a valid signed license.\n- License signatures use Ed25519. The private signing key remains on the license issuer’s computer; the server stores only the public verification key.\n- A license includes the licensee name, features, issue date, and optional expiry. Features are `forge` and `pdf`.
- The local server has a request-size limit, a timeout, an origin allowlist, and a basic per-minute request limit.
- Prompts are sent to every enabled provider. Do not include passwords, private keys, or sensitive personal information.
- Free API providers are third parties. Their own privacy and retention policies apply.
- No local AI model is downloaded automatically. Ollama must be installed separately and the configured model must already be available.

## API

- GET /api/health — provider availability metadata, no keys.
- POST /api/chat — authenticated JSON body: { "prompt": "..." }.\n- GET /api/license/verify — validates the signed license in the `X-Forge-License` header.\n- POST /api/pdf/convert?format=docx|txt&ocr=auto — converts PDF text to editable DOCX or TXT. It uses embedded text when available and Arabic/English OCR on scanned pages. Upload the raw PDF as `application/pdf`; include `Authorization` and `X-Forge-License` headers.

This bridge is an early development component. Review the code and provider terms before using it with private project material.

## PDF conversion behavior

- Text-based PDF pages use PDF.js text extraction. The output is editable text, not screenshots.
- Scanned/image-only pages are rendered locally and processed with Tesseract OCR using Arabic and English language data.
- DOCX output is built from recognized text paragraphs. It does not embed page screenshots.
- Layout, columns, tables, unusual fonts, handwriting, and complex RTL formatting may not reproduce perfectly. OCR accuracy depends on scan quality.
- The OCR language data is downloaded once from the open-source Tesseract tessdata_fast project. PDF files themselves stay on the local computer and are not uploaded to an AI API.
- PDF conversion is limited to 50 MB and 500 pages per request.
