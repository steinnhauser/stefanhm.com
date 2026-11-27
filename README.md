# stefanhm.com

Portfolio of Stefán Hauser Magnússon, electrical designer (rafiðnfræðingur
and master electrician), served at <https://stefanhm.com>. The site is in
Icelandic.

It is plain HTML and CSS with no build step and no dependencies, so there
is nothing to install or upgrade. What is in [`site/`](site/) is exactly
what gets published.

## Layout

| Path                           | What it is                                              |
| ------------------------------ | ------------------------------------------------------- |
| `site/index.html`              | The page.                                               |
| `site/404.html`                | Shown by GitHub Pages for any unknown address.          |
| `site/style.css`               | The only stylesheet.                                    |
| `site/main.js`                 | Isolux plot in the hero, timeline wire, scroll reveals. |
| `site/fonts/`                  | IBM Plex Sans and Mono, self-hosted (SIL OFL 1.1).      |
| `site/favicon.svg`             | The browser tab icon.                                   |
| `scripts/serve.py`             | Local preview server with live reload.                  |
| `site/CNAME`                   | Tells GitHub Pages to serve the site at `stefanhm.com`. |
| `.github/workflows/deploy.yml` | Publishes `site/` to the `gh-pages` branch.             |
| `.github/dependabot.yml`       | Monthly update PR for the workflow's actions.           |

## Running locally

Requires Python 3 and `make`.

```sh
make run    # http://localhost:8000, opens a browser tab
```

The preview server serves `site/` the way GitHub Pages does (clean URLs,
`404.html` for unknown paths) and reloads the browser tab whenever a file
under `site/` is saved. It uses only the Python standard library.

## Deployment

Every push to `main` runs the Deploy workflow, which copies `site/` to the
`gh-pages` branch. GitHub Pages serves that branch at `stefanhm.com`.

One-time setup on GitHub and at the domain registrar:

1. After the first deploy, open **Settings → Pages**, set the source to
   **Deploy from a branch**, branch `gh-pages`, folder `/ (root)`.
2. Set the custom domain to `stefanhm.com` and tick **Enforce HTTPS** once
   the certificate is issued.
3. At the registrar, point the apex domain at GitHub Pages with `A`
   records to `185.199.108.153`, `185.199.109.153`, `185.199.110.153` and
   `185.199.111.153` (and optionally `AAAA` records to
   `2606:50c0:8000::153` to `2606:50c0:8003::153`), plus a `CNAME` record
   for `www` pointing to `steinnhauser.github.io`.
