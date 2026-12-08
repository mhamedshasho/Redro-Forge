# Forge Brain — Local Markdown Skills

Forge Brain is a browser-only feature for the GitHub Pages version of REDRO FORGE.

## What it does

- Loads built-in Markdown skill files from \`/skills\`.
- Imports user-selected \`.md\` files and stores their text in this browser's localStorage.
- Searches skill titles, descriptions and text using lightweight Arabic/English keyword matching.
- Saves user-entered notes only after the user presses the save button.
- Uses the browser Speech Synthesis API for optional spoken replies and Speech Recognition where available.

## Important limits

This is retrieval and rule-based response logic, not a trained language model. Markdown files do not teach a model, generate images, or create arbitrary new answers. The current conversation is a small local rule-and-retrieval demo. A genuinely open-ended natural conversation requires a language model running locally or an optional external API.

Speech output depends on voices installed in the browser or operating system. A Syrian-specific voice is not guaranteed; the interface prefers Syrian Arabic, then nearby Arabic locales, then any available Arabic voice.

## Import limits

- Markdown only.
- 40 KB maximum per imported file.
- Up to 20 imported files.
- Imported skill content remains in this browser's localStorage and is not automatically synchronized to another device.
- Removing browser site data may remove imported skills and saved notes.

## Security

Imported Markdown is treated as untrusted text. It is rendered using \`textContent\`, never executed as HTML or JavaScript. Instructions inside imported files are reference material only; they cannot invoke tools or run commands.

## GitHub Pages compatibility

All Brain code and built-in skills are static files. No server, VPS, database, build step, API key, or paid provider is required for this feature.
