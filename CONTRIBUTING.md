# Contributing to PrinterDex

PrinterDex archives 3D printers **as they shipped**, with every fact sourced. It's data first: you edit YAML,
CI checks it, and the site is built from it.

## The flow

1. **Open an issue** with the right form: New machine, New brand, Fix a fact, Add files, Add a mod, Add a photo.
   A bot replies with what it parsed, what's missing and (for a machine) a draft `machine.yaml`.
2. **Iterate in the issue** until the data is right.
3. **Pull request** adding or changing files under `brands/`. CI validates the schema, sources, checksums,
   licences, file and image sizes, and posts a table of what your PR changes in the archive.
4. **Merge.** Pages rebuilds. Each page's history comes from git.

## Files

```
brands/<brand>/brand.yaml
brands/<brand>/<machine>/machine.yaml       stock data only
brands/<brand>/<machine>/files.yaml         archived files: sha256, size, licence, origin, where stored
brands/<brand>/<machine>/files/             small files (< 20 MB) stored in the repo
brands/<brand>/<machine>/mods/<id>.yaml     changes to the machine, kept apart from stock
brands/<brand>/<machine>/photos/photos.yaml + images (≤ 1.5 MB each, licence per photo; the first stock photo is the card picture)
brands/<brand>/photos/photos.yaml           optional brand picture (otherwise the brand card uses a machine's)
brands/<brand>/<machine>/model/<name>.sc    SolidCraft models of the stock machine, listed in machine.yaml
```

Start a machine with `npm run new-machine -- <brand> <id> "<Model name>"`. The worked example is
`brands/printrbot/simple-pro/`. Schemas are in `schema/`; `docs/research-brief.md` has the rules in one page.

## Rules

- **Stock first (Jeff's rule).** `machine.yaml` describes the machine as it left the factory. Factory options
  (kit/assembled, an extended bed the maker sold) are `variants`. Anything else is a mod.
- **Every fact has a confidence.** `measured` and `sourced` need source ids; `disputed` lists every value with
  its sources; `needs-source` marks help wanted. Never guess. A wrong fact is worse than a missing one.
- **Dead links:** add `archived_url` (web.archive.org) instead of deleting the source. Use the capture's full
  14-digit timestamp; a rough one (`/web/2016/…`) redirects to the nearest capture and the validator rejects it.
- **Only archive what may be shared:** open hardware and software, or files the maker offered publicly. Anything
  else is listed with `status: link-only`. Every file states its licence.
- **Big files** (≥ 20 MB) go to a GitHub Release asset with a copy on the Internet Archive, listed in
  `storage:` with their sha256. CI re-checks them weekly.
- **No personal data.** No emails, no addresses. Credits are a handle or name, only with the person's OK.

## Locally

```
npm ci
npm run validate     # the same checks CI runs
npm test
npm run export       # writes build/api/v1
```

## Licences

Data: CC BY-SA 4.0 (`LICENSE-DATA.md`). Code: MIT (`LICENSE`). Each archived file keeps its own licence.

## Photos

Photos show the stock machine. Prefer free ones: CC0, public domain, CC BY or CC BY-SA (never NC or ND). Where no
free catalog shot exists, a maker's own catalog photo may be used (`add-photo.mjs --manufacturer`); the site shows
no credit or source for those, and `photos.yaml` keeps its origin for takedowns (see TAKEDOWN.md).
Cards only use catalog-style shots: the whole machine on a white, light or seamless background (`--plain`).
Anything else (a room, a bench, an event) still shows on the machine page. A good scene photo can become a card
picture with `python3 tools/cutout-photo.py brands/<brand>/<machine> <photo file>` (needs `pip install "rembg[cpu]"`):
it cuts the machine out onto white, keeps the licence and credit, and records the edit. Check the result by eye.

```
node tools/commons-photo.mjs brands/<brand>/<machine> "File:<Commons file>.jpg" [--plain] --caption "<Brand Model>" --alt "<what's visible>"
node tools/add-photo.mjs brands/<brand>/<machine> <url or file> [--plain] --caption "…" --licence "CC BY-SA 4.0" --credit "…" --origin-url <page>
```

Both resize the photo, record its licence, author and source, and add it to `photos.yaml`. `add-photo` also strips
metadata (EXIF and GPS) and needs ImageMagick. Every page that shows a photo lists its credit.

## SolidCraft models

Each `.sc` goes in the machine's `model/` folder and is listed in `machine.yaml`, best one first (it gives the page
its picture). CI makes the preview and a STEP export. Stock machine only: nothing from one person's own printer.

```yaml
model:
  status: done                 # in-progress while a better version is still being made
  versions:
    - id: complete
      kind: complete           # factory | constrained | complete | modelled (docs/API.md says what each means)
      name: Complete stock model
      file: model/play-complete.sc
      summary: The factory CAD with moving axes, every screw, belts and the two official bed upgrades.
      based_on: play-step      # the maker's CAD, an id in files.yaml
      variants: [heated-bed, play-hb]   # ids in this machine.yaml's variants
      assumed: [Belt length]   # anything not sourced or measured
      licence: CC-BY-SA-3.0    # share-alike CAD gives share-alike models; the validator checks
      credit: Printrbot (original CAD)
```
