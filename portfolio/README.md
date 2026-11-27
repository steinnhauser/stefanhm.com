# Portfolio: drawings and publishing rules

The manifests (`*/project.toml`) and this file are in git. The PDFs are
not: they are the drawings as received, with the clients' addresses and
the hönnunarstjóri's kennitala in the title blocks, and only the
blacked-out copies the build makes in `site/verkefni/` are published. The
complete originals are kept outside the repository.

## Rules

1. **Only lighting plans (lampaplön).** `make portfolio` refuses any sheet
   whose title block does not say LAMPAPLAN, whatever its manifest says.
2. **Homes stay anonymous.** `private = true` projects get a general title
   (building type, plus town or region when known) and a neutral `slug`.
   The build removes the title block's project and file name fields, the
   street name and any `redact` words, and stops if one is still readable.
3. **No personal data.** Every kennitala is removed (here: the
   hönnunarstjóri's, printed on every sheet), and published PDFs are
   scrubbed of metadata, annotations, links, attachments and hidden text.
4. **Credits as drawn.** Hönnun, Teiknað and Yfirfarið are shown exactly as
   the title block states them.

## Scan of 27 November 2026

Received: 7 projects, 22 PDFs, 89 pages.

| Project (folder) | Received | Kept | Why |
| --- | --- | --- | --- |
| Five houses in a row (not kept) | 10 pages (5 houses x 2) | 0 | Every sheet combines lighting with power and low voltage; no stand-alone lighting plan. |
| `ibudarhus-snaefellsnesi` | 15 | 2 | 00_15_01, 01_15_01. Dropped: 2 marked Í VINNSLU, 1 model-space print, older revisions, other disciplines. |
| `veidihus-hofsa` | 38 | 5 | All five lighting plans. Dropped: foundations, floor runs, power, low voltage, security systems (never to be shown), fire alarm, single-line diagrams. |
| `sumarbustadur-selfossi` | 5 | 1 | 01_15_01. |
| `einbylishus-laugardal` | 7 | 2 | 01_15_01, 01_15_02. |
| `ibud-gardabae` | 5 | 1 | 01_15_01. |
| `einbylishus-hafnarfirdi` | 9 | 2 | 01_15_01, 02_15_01. |

Checks on the 13 published sheets:

- Text layer: no street names, house numbers, apartment numbers, postcodes
  or kennitala. What remains is LX teiknistofa's public business details
  (Skipholt 37, 568 8388, lumex.is; one sheet has the typo "108 Reykjavík"
  in that address), room names and lighting terms.
- Drawings: each sheet looked at by eye for names drawn as line work rather
  than text; none found. Plans show rooms, garden and terrain only.
- Files: no annotations, links, attachments, XMP metadata or layers.
- Every title block reads LAMPAPLAN.

## TODO

Search for `TODO` here and in `*/project.toml`; `make portfolio` lists them.

- TODO(leyfi): get LX teiknistofa's agreement to publish its drawings (its
  name and logo are in every title block), and for Hofsá the client's, as
  it is named. The drawings are live since 28 November 2026; if the answer
  is no, unpublish the sheets and run `make portfolio`.
