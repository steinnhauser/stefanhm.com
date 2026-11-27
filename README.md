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
| `scripts/portfolio.py`         | Imports drawings from `portfolio/` into `site/verkefni/`. |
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

## Portfolio drawings

The drawings come as PDFs, which stay out of git in `portfolio/`, one
folder per project:

```text
portfolio/<slug>/project.toml   the project, and one [[sheets]] entry per page
portfolio/<slug>/*.pdf          the PDFs as received, unchanged
```

```sh
make scan        # draft or extend each project.toml from the title blocks
make portfolio   # publish the sheets marked publish = true
```

`make scan` reads each page's title block (drawing number, title, scale,
date, who designed, drew and checked it). Every page starts unpublished,
and pages that should not be shown get a note with the reason: marked
"Í VINNSLU", not a drawing sheet, or superseded by a newer revision. Edit
`project.toml` to fill in the project's title, type and summary and to set
`publish = true` on the chosen sheets.

`make portfolio` regenerates `site/verkefni/`: one PDF per published
sheet, with every kennitala and the document metadata removed, WebP
previews, and a page per project. It also rewrites the front page's
drawing reel (every published sheet, one project after another) and the
project index below it.

Most projects are people's homes. Their manifests set `private = true`
and a neutral `slug` for the URL (the folder name is often the address).
For those, the build also removes the title block's project and file
name fields, the street name, and any words listed under `redact`. The
build stops if a kennitala or any of those words is still readable in a
published PDF.

Only lighting plans (lampaplön) are published. `make scan` notes every
other page as unpublishable, and `make portfolio` refuses a sheet whose
title block does not say LAMPAPLAN, whatever its manifest says. Published
PDFs are also scrubbed of annotations, links, attachments, hidden text
and metadata, and the build is reproducible: unchanged drawings give
byte-identical files. It ends by listing the open `TODO(...)` items in
`portfolio/`. Both commands need [uv](https://docs.astral.sh/uv/), which
installs the two pinned libraries (PyMuPDF and Pillow) on first use. The
deployed site does not need them.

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
