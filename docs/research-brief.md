# Research brief: adding a brand's machines as data

PrinterDex is an archive of 3D printers kept as **structured YAML data** in this repo. A UI is built from it later;
your job is data only. Never write HTML.

## Read first (5 minutes)

1. `SPEC.md` §1 and §4 (data model) and §9 (rules).
2. `schema/common.schema.json` (facts, sources), `schema/brand.schema.json`, `schema/machine.schema.json`.
3. The worked example: `brands/printrbot/brand.yaml` and `brands/printrbot/simple-pro/machine.yaml`.

## Rules

- **Stock only.** Every machine is described as it shipped from the factory. Upgrades, kits and mods are not
  stock. A factory option (kit vs assembled, a dual-extruder version, an extended bed sold by the maker) is a
  `variants` entry. A separately sold model with its own name gets its own machine folder.
- **Every fact carries its confidence and sources.** `confidence: sourced` needs at least one source id that the
  machine's `sources:` list defines, with a real `url` you actually opened and that says the value. If you could
  not confirm a value from a page you read, use `confidence: needs-source` (keep the value with a `note`
  saying where it came from, or leave the value out). If sources disagree, use `confidence: disputed` with
  `values:` listing each value and its sources. Never invent a value, a URL, a date or a price. A wrong fact
  is worse than a missing one.
- Good sources: manufacturer pages and manuals (use a `web.archive.org` URL for dead sites, in `url` or
  `archived_url`; always the full 14-digit capture timestamp of the copy you read, since a rough one like
  `/web/2016/` redirects to whichever capture is nearest), official GitHub repos, Wikipedia (as `kind: community`, and better with the reference it cites),
  RepRap wiki, reviews from Make, Hackaday, All3DP, Tom's Hardware, 3D Hubs, Fabbaloo, 3DPrintingIndustry.
- `build_volume.value` is `{x, y, z}` in mm with a `display` string. `nozzle` and `filament` values are mm numbers.
  `released` / `discontinued` values are a year (number) or a quoted `"YYYY-MM"` / `"YYYY-MM-DD"` string.
  `price.value` is a number in the currency named in `display` (say "US$" etc.).
- `kinematics` is one of the enum values in the schema. `frame` is short free text ("laser-cut plywood").
- Keep `summary` to 2-3 plain sentences: what it is and why it matters. No marketing language.
- `key_facts`: up to 3 short hero numbers, only from facts you sourced.
- `model: { status: wanted }` unless told otherwise. No `drawing`, no files, units or mods unless you have them.
- No personal data (no emails, no private people). Founders and public figures by name are fine.
- Folder and `id` names: lowercase slugs, e.g. `brands/makerbot/replicator-2/machine.yaml`, id `replicator-2`.
- Update the brand's `family:` list so it names every model in release order, with `machine: <id>` for each one
  that has a folder and `years: "2012"` or `"2012–2014"` (en dash) when sourced.
- Brand facts (`founded`, `closed`, `city`, `founders`, `successor`) follow the same fact rules, with the brand's
  own `sources:` list.

## Check your work

Run `node tools/validate.mjs` from the repo root. It must report **0 errors** for your brand before you finish
(warnings about unsourced facts are fine). Do not edit `schema/`, `tools/`, other brands' folders, or
`brands/printrbot/simple-pro/`. Do not commit; the session that sent you commits.

## Report back

A short list: machines added (folder names), how many facts are sourced vs needs-source, and any open
questions (disputed facts, models you were unsure counted as separate machines).
