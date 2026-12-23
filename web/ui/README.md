# Gauze dashboard (web/ui)

The parents' web interface: one page (`index.html`), one stylesheet (`app.css`), one script
(`app.js`), and the icons: `favicon.svg`, `apple-touch-icon.png`, `chev.svg` and
`written-in-blood.svg` (the Blood credit in the nav footer). The mark and wordmark are drawn in
`app.js` (`mark()`, `wordmark()`); the brand files are in `docs/brand/`. Vanilla JS with hash routing, no framework, no build step, no
external requests (works under `default-src 'self'`: no inline scripts or `style=""`).
It speaks the JSON contract in `web/API.md`.

Pages: setup wizard (`#/setup/...`), Home, Family (and `#/family/<profile>` rules), Devices,
Activity (polls `/api/queries?after=` every 2 s), My house ("What is my house sending?"),
Weekly report, Settings, sign-in.

## Embedding

    python3 web/ui/embed.py          # regenerate web/assets.blood after any change here
    python3 web/ui/embed.py --check  # fail if web/assets.blood is stale

`embed.py` strips indentation and whole-line comments from `.js`/`.css`, gzips every file
(keeps gzip when it saves 10% or more) and writes each one as a `[u8; N]` byte-literal constant
behind `gauze.web.asset(path)`. About 199 KB of source becomes about 55 KB embedded.

## Developing

    python3 web/ui/dev/mock_server.py --port 8642   # http://127.0.0.1:8642/  (password gauze-demo)
        --setup          start in first-run mode
        --signed-out     show the sign-in page
        --protection paused|off
        --log-mode off|memory|anonymous|full
    node web/ui/dev/smoke.mjs                       # clicks through every page in headless Chrome
    node web/ui/dev/shoot.mjs [--only home,house] [--full] [--out DIR]   # every page, both sizes
    node web/ui/dev/shoot.mjs --base http://127.0.0.1:PORT/ --out DIR --prefix real-   # a running Gauze
        --password-reset (mock) / `gauze reset-password` (real) for the new-password page

`docs/screenshots/` keeps a curated set only (palette-compressed with ffmpeg's
`palettegen`/`paletteuse`); shoot into a temp folder and copy over the ones that changed.
`real-*` shots come from the real binary on loopback, the rest from the mock.
Mock-only test hooks: `GET /api/dev/conflict?n=2` makes the next changes answer 409.

The mock household is made up (Kid's iPad, Teen's phone, Living room TV, ...). Both Chrome
scripts use a throwaway profile and loopback only.
