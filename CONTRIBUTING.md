# Contributing to PrinterDex

PrinterDex archives 3D printers **as they shipped**, with every fact sourced. It's data first: you edit YAML,
CI checks it, and the site is built from it.

## The flow

1. **Open an issue** with the right form: New machine, New brand, Fix a fact, Add files, Add your unit, Add a mod.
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
brands/<brand>/<machine>/units/<id>.yaml    real units: the evidence behind "measured"
brands/<brand>/<machine>/mods/<id>.yaml     changes to the machine, kept apart from stock
brands/<brand>/<machine>/photos/photos.yaml + images (≤ 1.5 MB each, licence per photo)
brands/<brand>/<machine>/model/<id>.sc      SolidCraft model of the stock machine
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
