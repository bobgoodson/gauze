# gauze.dev

The static landing page for Gauze: plain HTML and CSS, one tiny script (copy buttons), no build
step, no fonts, trackers or anything loaded from elsewhere. Not deployed yet.

| File | What it is |
|---|---|
| `index.html`, `site.css`, `site.js` | the page |
| `404.html` | Cloudflare Pages serves it for unknown paths |
| `install.sh` | a copy of `packaging/install.sh`, so `curl -fsSL https://gauze.dev/install.sh \| sh` works (CI fails if they differ: after changing it, run `cp packaging/install.sh site/install.sh`) |
| `_headers` | strict CSP and security headers; `install.sh` served as text/plain |
| `img/` | dashboard screenshots (WebP, from the mock household) |
| `og.png`, `apple-touch-icon.png`, `favicon.*`, `gauze.svg` | social preview, icons and logo, copied from `docs/brand/` by `scripts/site/render.sh` |
| `written-in-blood.svg` | the “Written in Blood” badge (same file as the dashboard's) |

## Look at it locally

    python3 -m http.server 8000 --directory site     # http://localhost:8000/
    sh scripts/site/render.sh     # copy og.png and the icons from docs/brand/, screenshot the page into docs/launch/

## Deploy on Cloudflare Pages (when Bob says go)

1. **Cloudflare account.** Sign in at dash.cloudflare.com (free plan is enough).
2. **Move gauze.dev's DNS to Cloudflare.** Dashboard › Add a domain › `gauze.dev` › Free.
   Cloudflare lists two nameservers. At GoDaddy: My Products › gauze.dev › DNS › Nameservers ›
   Change › "I'll use my own nameservers" › paste Cloudflare's two. It can take from minutes to
   a few hours; Cloudflare emails when the domain is active. (`.dev` is HTTPS-only by design;
   Cloudflare's certificate covers that.)
3. **Create the Pages project.** Workers & Pages › Create › Pages › Connect to Git › GitHub ›
   allow access to `bobgoodson/gauze` only › select it.
   - Production branch: `main`
   - Framework preset: None
   - Build command: *(leave empty)*
   - Build output directory: `site`
   Save and deploy. It goes live at `<project>.pages.dev` first: check it there.
4. **Custom domain.** In the Pages project › Custom domains › Set up a domain › `gauze.dev`
   (and `www.gauze.dev`, which Cloudflare can redirect to the bare domain). Because the DNS is
   already on Cloudflare, it adds the records itself.
5. **Check:** `curl -sI https://gauze.dev/ | grep -i content-security` shows the CSP, and
   `curl -fsSL https://gauze.dev/install.sh | head -3` shows the script.

Every push to `main` that touches `site/` redeploys. Previews are built for other branches; to
keep only `main`, set Settings › Builds › Branch deployments to "None".

## Before going public

- The GitHub links (code, README sections, BENCHMARKS.md, the raw `install.sh` URL) only work
  once `bobgoodson/gauze` is public.
- `install.sh` downloads from GitHub releases, so a release must exist first.
- The Docker line assumes `ghcr.io/bobgoodson/gauze` is published.
