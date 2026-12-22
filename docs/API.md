# PrinterDex data API (v1)

The archive is **data first**. The YAML under `brands/` is the source of truth; `tools/export.mjs` turns it into
a static JSON API, and every UI (the site in `ui/`, or anyone else's) reads only that API. Changing or replacing
a UI never touches the data, and reshaping the data never breaks a UI without a new API version.

```
brands/**/*.yaml ──validate──▶ tools/export.mjs ──contract check──▶ /api/v1/*.json ──▶ ui/ (or any client)
   (source of truth)                                (schema/api/v1)       (GitHub Pages)
```

## Where it lives

- Published: `<site>/api/v1/` on GitHub Pages (CORS open, so any origin can fetch it).
- Built locally: `npm run export` writes `build/api/v1/`.
- Every pull request gets the export as a CI artifact, plus a comment listing what changed in the data.

## Documents

| Path | What |
|---|---|
| `index.json` | Start here: counts, every brand and machine summary, field labels (`fields`), endpoints. |
| `brands/{brand}.json` | A brand: facts, story, links, `family` (every model, with `machine` keys for those with pages), `series` (the same models grouped into product lines, each sorted by year then name), `picture`, photos, machines, mirror, history. |
| `machines/{brand}/{machine}.json` | A machine as it shipped: specs, electronics, firmware, workflow, model (CAD), files, mods, photos, `picture`, sources, history, edit links. |
| `files.json` | Every archived file, flat, with licence, checksum and download URL. |
| `mods.json` | Every mod, flat. |
| `timeline.json` | Brand founded/closed and machine release events, sorted, each with its confidence. |
| `compare.json` | Every comparable field of every machine, for compare tables without N requests. |
| `search.json` | A compact index (brands, machines, files, mods) for client-side search. |
| `schema/` | The data schemas and the API contract schemas. |
| `assets/brands/...` | Copies of repo-stored files (firmware, manuals, drawings, CAD, photos). |

All paths inside documents (`url`, `download`, `drawing`, `thumbnail`, `model.preview`) are **relative to the API
root**. Absolute URLs (`download_url`, `model.open_url`, `model.embed_url`, `edit_url`, `history[].url`) are filled
when the export knows the site and repo URLs (it does on Pages).

## Pictures

Brand and machine summaries carry `picture`: `{src, alt, caption, licence, licence_url, credit, origin_url}` or
null. A machine's picture is its first stock photo with `background: plain` (a catalog-style shot or a cut-out; photos have `background` plain|scene and, when edited, `edit`). A brand's is its own photo, else its `cover` machine's, else the
first machine in family order that has one. Family and series entries carry the model's `picture` and `thumbnail`
(the page's catalog photo, else its model render, else its drawing). Anything that shows a picture must show its credit and licence.

## Series

`series[]` = `{id, name, group, summary, models[]}`, in the brand's chosen order. `group` joins related series under
one heading (Creality: Ender → Ender 2, Ender 3, Ender 5). `models` are family entries sorted by `year` (unknown
last), then by name with numbers in numeric order.

## Facts

Every fact has the same shape everywhere:

```json
{ "value": { "x": 200, "y": 150, "z": 200 }, "display": "200 × 150 × 200 mm usable", "unit": "mm",
  "confidence": "measured", "sources": ["stock-simple-pro", "g2core-dump"], "note": "…" }
```

- `confidence`: `measured` (read from a stock machine), `sourced`, `disputed`, `needs-source`. Labels and help text
  are in `index.json` → `fields.confidence`.
- A `disputed` fact has `values: [{value, display, sources}]` with every competing value.
- `sources` are ids into the same document's `sources` list (`{id, title, url, archived_url, kind, date}`).
- Show `display` when present; otherwise format `value` (+ `unit`).
- Field labels and order: `index.json` → `fields.specs` / `fields.electronics` / `fields.identity`. A UI should
  iterate those, not hard-code field names.

## SolidCraft models

`model.status` is `wanted`, `in-progress` or `done`. When done: `model.download` (the `.sc`), `model.preview`
(PNG rendered in CI), `model.exports.step`, `model.open_url` (opens the SolidCraft app with full history)
and `model.embed_url` (viewer for an iframe: lazy-load it, it boots a wasm app).

A machine can have several models. `model.versions[]` lists them, best first, each with `id`, `kind`, `name`,
`summary`, `licence`, its own `download`, `open_url`, `embed_url`, `preview` and `exports`, and optionally `credit`,
`based_on` (an id in `files`), `variants` (ids in `variants` that the file holds as configurations) and `assumed`
(what was not sourced or measured). `kind` is `factory` (the maker's CAD, untouched), `constrained` (the same, with
joints so the axes move), `complete` (also fasteners, belts, wiring and official variants) or `modelled` (drawn from
measurements). The links directly on `model` are those of the first version.

## Versioning rules

- `api_version` is in every document. v1's shape is fixed by `schema/api/v1/*.schema.json`; the export refuses
  to write output that breaks it, and CI runs that check on every PR.
- **Additive changes** (a new optional field, a new document) may land in v1.
- **Breaking changes** (renaming, removing or retyping a field) need `schema/api/v2/`, published alongside v1
  until UIs have moved.
- `generated` and `history` change on every build; diff tools ignore them.
