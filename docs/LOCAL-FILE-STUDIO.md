# Local File Studio

Local File Studio runs entirely in the browser and is compatible with the static GitHub Pages deployment.

## Create files

The creator can generate and download TXT, Markdown, JSON, CSV, and HTML files. JSON is validated and pretty-printed. CSV checks for unmatched quotation marks. HTML fragments are wrapped in a basic Arabic RTL HTML document.

Content is processed in memory and downloaded through a browser Blob. The editor does not upload content or persist drafts automatically. The maximum generated file size is 1 MB.

## Convert files

The existing converter supports browser-local conversions for PNG, JPEG, and WebP image output when the browser supports the requested encoder, plus text, Markdown, JSON, CSV, TSV, and HTML transformations.

Image conversion uses createImageBitmap and Canvas. Output support varies by browser.

## Explicit limitations

PDF conversion is intentionally unavailable in the GitHub Pages-only build because it previously depended on a remote /api/pdf/convert server route. The static version now rejects PDF files locally and does not upload them.

DOCX, XLSX, PPTX, and PDF generation or conversion need additional client-side libraries. They are not claimed as supported until a fully local implementation and its licensing, size, and browser compatibility have been checked.

## Privacy and security

- Selected input files are read in the browser.
- Generated content is downloaded locally.
- No file contents are sent to a remote API by this feature.
- HTML is downloaded as a file and is not previewed or injected into the Forge page.
