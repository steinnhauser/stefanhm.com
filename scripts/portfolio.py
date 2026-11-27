# /// script
# requires-python = ">=3.11"
# dependencies = ["pymupdf==2.2", "pillow==12.3.0"]
# ///
"""Portfolio import: from drawing PDFs to pages on the site.

The drawings live in portfolio/ (kept out of git), one folder per project:

    portfolio/<slug>/project.toml     what the project is, and every sheet
    portfolio/<slug>/*.pdf            the PDFs as received, unchanged

Commands (run through uv, which installs the two pinned libraries):

    uv run scripts/portfolio.py scan    draft or extend each project.toml
    uv run scripts/portfolio.py build   publish the sheets marked publish = true

scan reads the title block of every page (drawing number, sheet title,
scale, date, who designed, drew and checked it) and writes one [[sheets]]
entry per page. Nothing is published by default: each entry starts with
publish = false, and pages that should not be shown get a note saying why
(work-in-progress watermark, not a drawing sheet, superseded revision).
Existing entries are never changed, so hand edits survive a re-scan.

build regenerates site/verkefni/ from scratch. For each published sheet it
extracts the page into its own PDF, removes every kennitala (Icelandic
national ID number) and the document metadata, renders WebP previews, and
writes the project page. For projects marked private = true (people's
homes) it also removes what identifies the place: the project and file
name fields of the title block, the street name, and any `redact` terms.
It then rewrites the front page's drawing reel and project index between
the verkefni:start and verkefni:end markers. It fails if a kennitala or
a private term is still readable in any published PDF.
"""

import html
import re
import shutil
import sys
import tomllib
from collections import Counter
from datetime import date
from pathlib import Path

import pymupdf
from PIL import Image

# The site's publishing rule: only lighting plans. A sheet is a lighting
# plan when its title block's sheet title (Verkhluti) says so.
REQUIRED_IN_TITLE = "lampaplan"

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "portfolio"
SITE = ROOT / "site"
OUT = SITE / "verkefni"
INDEX = SITE / "index.html"

KENNITALA = re.compile(r"\b\d{6}-?\d{4}\b")
PREVIEW_WIDTHS = (800, 1600, 3200)  # px; the page picks one through srcset
WEBP_QUALITY = 86

# The middle pair of a drawing number (floor_discipline_sheet) names the
# discipline. Used for a readable label when the title block says little.
DISCIPLINES = {
    "11": "Einlína og afstaða",
    "12": "Sökklar",
    "13": "Lagnir í gólfi",
    "15": "Lampaplan",
    "16": "Raflagnir",
    "31": "Smáspenna",
    "32": "Öryggiskerfi",
    "34": "Brunakerfi",
}


# Title blocks ---------------------------------------------------------------


def title_block_lines(page: pymupdf.Page) -> list[str]:
    """Text lines of the title block, top to bottom.

    The title block sits in the bottom right corner of the sheet as seen.
    Word positions come in the page's unrotated space, so they are turned
    with the page first. Words less than 3 pt apart vertically share a line.
    """
    w, h = page.rect.width, page.rect.height
    words = []
    for wd in page.get_text("words"):
        r = pymupdf.Rect(wd[:4]) * page.rotation_matrix
        if r.x0 > w * 0.86 and r.y0 > h * 0.72:
            words.append((r.y0, r.x0, wd[4]))
    lines: list[list] = []
    for y, x, text in sorted(words):
        if lines and y - lines[-1][0][0] < 3:
            lines[-1].append((y, x, text))
        else:
            lines.append([(y, x, text)])
    out = [" ".join(t for _, _, t in sorted(ln, key=lambda wd: wd[1])) for ln in lines]
    # Drop the sheet grid labels (single letters and column numbers).
    return [ln for ln in out if not re.fullmatch(r"[A-Z]|[\d ]{1,8}", ln)]


def field(lines: list[str], label: str) -> str:
    for ln in lines:
        if ln.startswith(label):
            return ln[len(label) :].strip()
    return ""


def sentence_case(text: str) -> str:
    """'GRUNNMYND 2. HÆÐ' -> 'Grunnmynd 2. hæð'; tokens with digits keep case."""
    words = [w if any(c.isdigit() for c in w) else w.lower() for w in text.split()]
    out = " ".join(words)
    return out[:1].upper() + out[1:]


def read_sheet(page: pymupdf.Page) -> dict:
    lines = title_block_lines(page)
    text = page.get_text()

    # Drawing numbers are usually floor_discipline_sheet (01_15_01), but
    # some projects use their own scheme (LX_RAF_01).
    number = ""
    for i, ln in enumerate(lines):
        if ln.startswith("Teikning blað"):
            rest = ln.split(":", 1)[-1].strip() or (lines[i + 1] if i + 1 < len(lines) else "")
            m = re.search(r"[A-Z0-9]+(?:_[A-Z0-9]+)+", rest)
            number = m.group(0) if m else ""
    if not number:
        m = re.search(r"\b[0-9X]{2}_\d{2}_\d{2}\b", text)
        number = m.group(0) if m else ""

    # "Verkhluti:" holds the first line of the sheet title; the next lines,
    # up to "Teikning blað:", continue it.
    parts = []
    collecting = False
    for ln in lines:
        if ln.startswith("Verkhluti:"):
            collecting = True
            ln = ln[len("Verkhluti:") :].strip()
        elif ln.startswith("Teikning blað"):
            collecting = False
        if collecting and ln:
            parts.append(sentence_case(ln))
    title = ", ".join(parts)
    if not title and re.fullmatch(r"[0-9X]{2}_\d{2}_\d{2}", number):
        title = DISCIPLINES.get(number[3:5], "")

    scale = re.search(r"1:\d+(?:\s*-\s*1:\d+)?", field(lines, "Mvk.:"))
    when = re.search(r"(\d{2})\.(\d{2})\.(\d{4})", field(lines, "Dags.:")) or re.search(
        r"(\d{2})\.(\d{2})\.(\d{4})", " ".join(lines)
    )

    return {
        "number": number,
        "title": title,
        "scale": scale.group(0).replace(" ", "") if scale else "",
        "date": f"{when[3]}-{when[2]}-{when[1]}" if when else "",
        "project": field(lines, "Verkefni:"),
        "file": field(lines, "Tölvuheiti:"),
        "design": field(lines, "Hönnun:"),
        "drawn": field(lines, "Teiknað:"),
        "checked": field(lines, "Yfirfarið:"),
        "_text": text,
        "_size": (page.rect.width, page.rect.height),
    }


def problems(sheet: dict) -> str:
    """Reasons a page should not be published, empty when there are none."""
    # The watermark reads as one word, or as single letters in some files.
    single = Counter(w for w in sheet["_text"].split() if len(w) == 1)
    if re.search(r"\bVINNSLU\b", sheet["_text"]) or not Counter("ÍVINNSLU") - single:
        return "Merkt Í VINNSLU (teikning í vinnslu)."
    w, h = sheet["_size"]
    if max(w, h) < 1000:
        return "Ekki teikningablað (prentun úr líkani)."
    if not sheet["number"]:
        return "Titilreitur fannst ekki."
    if REQUIRED_IN_TITLE not in sheet["title"].lower():
        return "Ekki lampaplan; aðeins lampaplön eru birt."
    return ""


# scan -------------------------------------------------------------------------


def toml_str(value: str) -> str:
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def scan() -> None:
    for folder in sorted(p for p in SOURCE.iterdir() if p.is_dir()):
        manifest = folder / "project.toml"
        existing = tomllib.loads(manifest.read_text()) if manifest.exists() else {}
        known = {(s["source"], s["page"]) for s in existing.get("sheets", [])}

        found = []
        for pdf in sorted(folder.glob("*.pdf")):
            with pymupdf.open(pdf) as doc:
                for i, page in enumerate(doc, start=1):
                    sheet = read_sheet(page)
                    sheet.update(source=pdf.name, page=i, note=problems(sheet))
                    found.append(sheet)

        # The same drawing number in several files: keep the newest date,
        # note the older ones as superseded.
        newest: dict[str, dict] = {}
        for s in found:
            if s["number"] and s["date"] and (s["number"] not in newest or s["date"] > newest[s["number"]]["date"]):
                newest[s["number"]] = s
        for s in found:
            best = newest.get(s["number"])
            if best is not None and s["date"] and s["date"] < best["date"] and not s["note"]:
                s["note"] = f"Eldri útgáfa; nýrri í {best['source']}, bls. {best['page']}."

        new = [s for s in found if (s["source"], s["page"]) not in known]
        if not new:
            print(f"{folder.name}: up to date ({len(known)} sheets)")
            continue

        out = manifest.read_text().rstrip() + "\n" if manifest.exists() else draft_header(found)
        for s in new:
            out += "\n[[sheets]]\n"
            for key in ("number", "title", "scale", "date", "design", "drawn", "checked", "source"):
                out += f"{key} = {toml_str(s[key])}\n"
            out += f"page = {s['page']}\npublish = false\n"
            out += f"note = {toml_str(s['note'])}\n"
        manifest.write_text(out)
        print(f"{folder.name}: added {len(new)} sheets to {manifest.relative_to(ROOT)}")


def draft_header(sheets: list[dict]) -> str:
    # The title block's project name is often the address, so it is not
    # used: every new project starts private, untitled and with TODOs.
    return (
        "# Eitt verkefni í safninu. Aðeins lampaplön eru birt.\n"
        "# make portfolio birtir blöð með publish = true; make scan bætir nýjum blöðum við.\n"
        '# TODO(titill): almennt heiti án heimilisfangs, t.d. "Einbýlishús í Hafnarfirði".\n'
        "# TODO(slóð): slug, nafn í vefslóð, t.d. einbylishus-hafnarfirdi (aldrei heimilisfangið).\n\n"
        'title = ""\n'
        'kind = ""      # t.d. "Íbúðarhús", "Veiðihús"\n'
        'place = ""     # bær eða landshluti, ef heitið nefnir hann\n'
        'summary = ""   # ein eða tvær setningar á verkefnasíðunni\n'
        "private = true # heimili: heimilisfangið er fjarlægt af birtum blöðum\n"
        'slug = ""\n'
        'cover = ""     # teikningarnúmer blaðsins sem birtist á forsíðunni\n'
        "redact = []    # fleiri orð sem á að fjarlægja af birtum blöðum\n"
    )


# build ------------------------------------------------------------------------


def build() -> None:
    projects = []
    for manifest in sorted(SOURCE.glob("*/project.toml")):
        data = tomllib.loads(manifest.read_text())
        sheets = sorted((s for s in data.get("sheets", []) if s.get("publish")), key=lambda s: s["number"])
        if not sheets:
            continue
        # The public name in the URL. Folder names are often addresses, so a
        # private project must set its own.
        if data.get("private") and not data.get("slug"):
            sys.exit(f"error: {manifest.relative_to(ROOT)} is private and needs a slug (its URL name)")
        if not data.get("title"):
            sys.exit(f"error: {manifest.relative_to(ROOT)} has no title")
        data["slug"] = data.get("slug") or manifest.parent.name
        projects.append((manifest.parent, data, sheets))

    if OUT.exists():
        shutil.rmtree(OUT)  # generated output only; rebuilt below
    for folder, data, sheets in projects:
        target = OUT / data["slug"]
        target.mkdir(parents=True)
        for s in sheets:
            s["size"] = publish_sheet(folder / s["source"], s["page"], target, s["number"], data)
        (target / "index.html").write_text(project_page(data["slug"], data, sheets))
        print(f"{folder.name} -> /verkefni/{data['slug']}/: published {len(sheets)} sheets" + (" (private: address removed)" if data.get("private") else ""))

    projects.sort(key=lambda p: max(s["date"] for s in p[2]), reverse=True)
    write_index(projects)

    todos = [
        f"  {m.relative_to(ROOT)}: {line.strip().lstrip('# ')}"
        for m in sorted([*SOURCE.glob("*.md"), *SOURCE.glob("*/project.toml")])
        for line in m.read_text().splitlines()
        if "TODO(" in line
    ]
    if todos:
        print(f"{len(todos)} TODO left in portfolio/ (search for TODO):", *todos, sep="\n")


def redact(page: pymupdf.Page, terms: set[str]) -> None:
    """Black out every occurrence of each term and remove its text. The bar
    is visible on purpose: it shows that something was taken out.

    Terms go in sorted order: sets iterate in a different order in every
    Python process, and the order shapes the bytes of the saved PDF."""
    for term in sorted(terms):
        for variant in sorted({term, term.upper(), term.lower(), term.title()}):
            for rect in page.search_for(variant):
                page.add_redact_annot(rect, fill=(0, 0, 0))
    page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE, graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)


def private_terms(page: pymupdf.Page, data: dict) -> set[str]:
    """What identifies a private project on its sheets: the project and
    file name fields of the title block, the street name on its own, and
    anything listed under `redact` in project.toml."""
    sheet = read_sheet(page)
    terms = {t for t in (sheet["project"], sheet["file"], *data.get("redact", [])) if t}
    terms |= {t.split()[0].rstrip(",") for t in list(terms) if len(t.split()[0]) > 3}
    return terms


def publish_sheet(pdf: Path, page_no: int, target: Path, number: str, data: dict) -> tuple[int, int]:
    """Write the sheet's PDF and previews; return the preview size."""
    with pymupdf.open(pdf) as src, pymupdf.open() as doc:
        doc.insert_pdf(src, from_page=page_no - 1, to_page=page_no - 1)
        page = doc[0]

        # The publishing rule, checked on the drawing itself, not the manifest.
        if REQUIRED_IN_TITLE not in read_sheet(page)["title"].lower():
            sys.exit(f"error: {pdf.name}, page {page_no} is not a lighting plan; only lighting plans are published")

        # Every kennitala, with the "KT." label in front of it when there is one.
        ids = {m.group(0) for m in KENNITALA.finditer(page.get_text())}
        redact(page, {f"KT. {i}" for i in ids} | ids)
        if KENNITALA.search(page.get_text()):
            sys.exit(f"error: a kennitala is still readable in {pdf.name}, page {page_no}")

        if data.get("private"):
            terms = private_terms(page, data)
            redact(page, terms)
            text = page.get_text().lower()
            left = [t for t in terms if t.lower() in text]
            if left:
                sys.exit(f"error: {left} still readable in {pdf.name}, page {page_no}")

        # Nothing but the drawing: no annotations, links, attachments,
        # scripts, hidden text, thumbnails or metadata (scrub also removes
        # the XMP metadata that set_metadata does not reach). No fresh file
        # ID either: the same drawing always gives the same bytes, so a
        # rebuild does not churn the files in git.
        doc.scrub()
        doc.set_metadata({})
        doc.save(target / f"{number}.pdf", garbage=4, deflate=True, clean=True, no_new_id=True)

        # page.rect is the page as seen (rotation applied), so portrait
        # sheets come out portrait.
        size = (0, 0)
        for width in PREVIEW_WIDTHS:
            zoom = width / page.rect.width
            pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
            img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            img.save(target / f"{number}-{width}.webp", quality=WEBP_QUALITY, method=6)
            if width == PREVIEW_WIDTHS[0]:
                size = (pix.width, pix.height)
        return size


# HTML -------------------------------------------------------------------------

e = html.escape


def show_date(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f"{d.day:02d}.{d.month:02d}.{d.year}"


def preview(slug: str, s: dict, sizes: str, eager: bool = False) -> str:
    base = f"/verkefni/{slug}/{s['number']}"
    srcset = ", ".join(f"{base}-{w}.webp {w}w" for w in PREVIEW_WIDTHS)
    w, h = s["size"]
    return (
        f'<img src="{base}-{PREVIEW_WIDTHS[0]}.webp" srcset="{srcset}" sizes="{sizes}" '
        f'width="{w}" height="{h}" loading="{"eager" if eager else "lazy"}" decoding="async" '
        f'alt="{e(s["number"])}: {e(s["title"])}" />'
    )


def credits(sheets: list[dict]) -> list[tuple[str, str]]:
    def joined(key: str) -> str:
        seen = []
        for s in sheets:
            for who in re.split(r"\s*,\s*", s.get(key, "")):
                if who and who not in seen:
                    seen.append(who)
        return ", ".join(seen)

    rows = [("Hönnun", joined("design")), ("Teiknað", joined("drawn")), ("Yfirfarið", joined("checked"))]
    return [(k, v) for k, v in rows if v]


def years(sheets: list[dict]) -> str:
    ys = sorted({s["date"][:4] for s in sheets})
    return ys[0] if len(ys) == 1 else f"{ys[0]} – {ys[-1]}"


def count(n: int) -> str:
    return "1 blað" if n == 1 else f"{n} blöð"


HEADER = """    <header class="top">
      <div class="wrap top-inner">
        <a class="mark" href="/">Stefán Hauser Magnússon</a>
        <nav aria-label="Efnisyfirlit">
          <a href="/#verkefni">Verkefni</a>
          <a href="/#ferill">Ferill</a>
          <a href="/#menntun">Menntun</a>
          <a href="/#samband">Samband</a>
        </nav>
      </div>
    </header>"""


def project_page(slug: str, data: dict, sheets: list[dict]) -> str:
    # Sheets shown, out of the drawing set (pages flagged with a note are
    # not part of the set: superseded, unfinished or not drawing sheets).
    in_set = sum(1 for s in data.get("sheets", []) if not s.get("note"))
    shown = str(len(sheets)) if in_set <= len(sheets) else f"{len(sheets)} af {in_set}"
    facts = [("Ár", years(sheets)), ("Blöð", shown)] + credits(sheets)
    facts_html = "\n".join(f"          <div><dt>{e(k)}</dt><dd>{e(v)}</dd></div>" for k, v in facts)

    figures = []
    for i, s in enumerate(sheets):
        pdf = f"/verkefni/{slug}/{s['number']}.pdf"
        shape = "portrait" if s["size"][1] > s["size"][0] else "landscape"
        figures.append(f"""        <figure class="sheet {shape}" id="{e(s['number'])}">
          <a class="sheet-frame" href="{pdf}" aria-label="Opna {e(s['number'])} sem PDF">
            {preview(slug, s, "(max-width: 72rem) 100vw, 72rem", eager=i == 0)}
          </a>
          <figcaption>
            <span class="sheet-number">{e(s['number'])}</span>
            <span class="sheet-title">{e(s['title'])}</span>
            <span class="sheet-meta">Mvk. {e(s['scale'])}<span class="sep">/</span>{show_date(s['date'])}</span>
            <a class="sheet-pdf" href="{pdf}">PDF</a>
          </figcaption>
        </figure>""")

    summary = f'\n        <p class="lede">{e(data["summary"])}</p>' if data.get("summary") else ""
    eyebrow = e(data.get("kind", "")) or "Verkefni"
    return f"""<!doctype html>
<html lang="is">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{e(data['title'])} · Stefán Hauser Magnússon</title>
    <meta name="description" content="{e(data.get('summary') or data['title'])}" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <link rel="preload" href="/fonts/plex-sans.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="stylesheet" href="/style.css" />
  </head>
  <body>
    <!-- Generated by scripts/portfolio.py from portfolio/{slug}/project.toml. Do not edit. -->
{HEADER}

    <main class="wrap">
      <section class="project-intro">
        <a class="back" href="/#verkefni">Öll verkefni</a>
        <p class="eyebrow">{eyebrow}</p>
        <h1>{e(data['title'])}</h1>{summary}
        <dl class="facts">
{facts_html}
        </dl>
      </section>

      <section class="sheets" aria-label="Teikningar">
{chr(10).join(figures)}
      </section>

      <p class="credit">Teikningar unnar hjá LX teiknistofu. Smelltu á blað til að opna það í fullri upplausn.</p>
    </main>

    <footer class="wrap">
      <div class="foot">
        <span>© 2026 Stefán Hauser Magnússon</span>
        <span>stefanhm.com</span>
      </div>
    </footer>
  </body>
</html>
"""


def write_index(projects: list) -> None:
    if projects:
        cards = []
        for i, (_, data, sheets) in enumerate(projects):
            cover = next((s for s in sheets if s["number"] == data.get("cover")), sheets[0])
            cards.append(f"""            <li class="reel-item">
              <a href="/verkefni/{data['slug']}/" draggable="false">
                <span class="sheet-frame">{preview(data['slug'], cover, "(max-width: 52rem) 70vw, 24rem", eager=i < 3)}</span>
                <span class="reel-caption">
                  <span class="reel-title">{e(data['title'])}</span>
                  <span class="reel-year">{years(sheets)}</span>
                </span>
              </a>
            </li>""")
        block = f"""<div class="reel" aria-roledescription="hringekja" aria-label="Verkefni">
          <ul class="reel-track">
{chr(10).join(cards)}
          </ul>
        </div>
        <div class="reel-ticks" hidden></div>"""
    else:
        block = """<div class="section-body">
          <p class="empty">Teikningasafn er í vinnslu og birtist hér innan skamms.</p>
        </div>"""

    text = INDEX.read_text()
    pattern = re.compile(r"(<!-- verkefni:start -->).*?(<!-- verkefni:end -->)", re.S)
    if not pattern.search(text):
        sys.exit("error: verkefni markers not found in site/index.html")
    INDEX.write_text(pattern.sub(lambda m: f"{m[1]}\n        {block}\n        {m[2]}", text))


if __name__ == "__main__":
    commands = {"scan": scan, "build": build}
    if len(sys.argv) != 2 or sys.argv[1] not in commands:
        sys.exit(f"usage: {sys.argv[0]} {{{','.join(commands)}}}")
    commands[sys.argv[1]]()
