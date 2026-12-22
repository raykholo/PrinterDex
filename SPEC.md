# PrinterDex: 3D Printer Archives (spec)

Name (Ray, 2026-12-20): site title **PrinterDex: 3D Printer Archives**, GitHub repo **`PrinterDex`** (local folder
`~/Documents/GitHub/printerdex`). Session: **printer archives**. GitHub repo `raykholo/PrinterDex`, public
with its Pages site since 2026-12-21 (Ray's go, to use the free Actions minutes).
Started 2026-12-20 from Ray's request in the 3d-printers session. Prototype machine page: `prototype/printrbot-simple-pro.html`.

## 1. What it is

A shiny, fast, structured website (not a plaintext wiki) built from a GitHub repo. It holds everything known about
3D printers, starting with old and dead brands, and modern ones later.

- **Whole brands:** Printrbot, MakerBot, Creality, LulzBot, wooden printers (Jeff), and more.
- **Stock first (Jeff):** every machine page describes the machine **as it shipped**. Changes go in a separate
  **Mods** section with their own author, files and reversibility.
- **Structured data:** every fact is a field in a data file, with a source and a confidence. Pages, search, comparisons
  and timelines are built from the data. Nobody hand-writes HTML pages.
- **Data and UI are decoupled (Ray, 2026-12-20: "the data should be separate from the ui… so we can change the ui
  without touching the backend data").** The YAML is exported as a versioned JSON API (`/api/v1/`, contract in
  `schema/api/v1/`, see `docs/API.md`). The UI reads only that API, never the YAML. Data comes first; the UI waits.
- **Full CAD in SolidCraft** whenever possible: a `.sc` model of the stock machine, a live preview on the page, and a link
  that opens it in the SolidCraft viewer.
- **The files themselves:** firmware images, source, board files, manuals and slicer profiles, each with a checksum,
  its licence and where it came from.
- **Not a replacement for RailCore's docs.** RailCore gets a normal brand page that links railcore.org. The archive also
  keeps a backup mirror of the RailCore docs in case that site goes away. The RailCore session owns RailCore itself.

## 2. Contribution flow (Ray: "a new printer starts as an issue or PR; we iterate until it's good, then merge")

1. **Issue forms** (`.github/ISSUE_TEMPLATE/*.yml`), structured and not free text:
   - **New machine:** brand, model, years, links, photos, files you have.
   - **New brand.**
   - **Fix a fact:** page, field, new value, source.
   - **Add files:** what, licence, where from.
   - **Add a mod.**
2. **Iterate in the issue** until the data is right. A bot comment shows the parsed fields and what's still missing.
3. **Pull request** adds or changes files under `brands/`. CI runs schema validation, the link check, checksum
   verification of every listed file, licence presence, an image-size check, and a **preview deploy** of the changed
   pages (a PR preview URL).
4. **Merge** → GitHub Pages rebuilds. Every page shows its history from git: who added what, and when.

Reviewers: Ray, and invited maintainers per brand (Jeff for wooden printers). `CODEOWNERS` per brand folder.

## 3. Repo layout

```
brands/
  printrbot/
    brand.yaml                 # name, country, years, founders, status (active/closed/acquired), logo, links, story
    simple-pro/
      machine.yaml             # the stock machine: specs, electronics, firmware, workflow, sources
      model/*.sc               # SolidCraft models of the stock machine, one per version (previews rendered in CI)
      files.yaml               # archived files: path or release asset, sha256, size, licence, origin URL, mirrors
      mods/klipper-on-g2.yaml  # one file per mod: author, type, reversible, files, steps
      photos/                  # stock photos, licence per photo in photos.yaml
  lulzbot/ …
schema/                        # JSON Schema for brand, machine, files, unit, mod, photos; fields.yaml (labels)
schema/api/v1/                 # the API contract: what every UI may rely on
ui/                            # the UI: reads only /api/v1/ (replaceable without touching data)
mirrors/                       # mirror manifests (LulzBot, RailCore docs, …) — the bytes live elsewhere (§6)
tools/                         # validate, export, issue-check, api-diff, check-links, verify-remote,
                               # render-cad, manifest, mirror, new-machine; tests in tools/test
docs/                          # API.md (the contract), research-brief.md (data rules on one page)
.github/                       # issue forms, PR template, CI workflows, CODEOWNERS, labels
```

## 4. Data model (main fields)

- **Source:** `{id, title, url, archived_url, kind: manufacturer|review|listing|measured|community|archive, date}`.
- **Fact:** `{value, unit?, confidence: measured|sourced|disputed|needs-source, sources: [source ids], note?}`.
  A disputed fact lists every competing value with its source; the prototype's launch price is the example.
- **Brand:** name, aliases, country, city, founded, closed, founders, status, successor/acquirer, logo,
  story (Markdown), links, community repos.
- **Machine:**
  - Identity and context: id, brand, name, aliases, variants (e.g. Play vs Play HB), released, discontinued,
    price (fact), predecessor/successor, kinematics, frame material.
  - Specs: build volume (fact), bed (heated, size, sensor), nozzle, filament, extruder type, hotend, probe.
  - Electronics: board, MCU, drivers soldered/stepstick, display, connectivity, PSU.
  - Firmware: name, version, config file, rollback image link.
  - Software workflow: steps, each marked alive/dead.
  - Status flags: open hardware, cloud dead. Plus a model ref.
  - **Everything is stock.** Mods never change these fields.
- **Variant:** the same machine with factory options (kit/assembled, extended bed). Variants are stock, not mods.
- **Mod:** id, title, author, type (hardware/firmware/software), reversible, needs parts, files, instructions.
- **No per-unit records (Ray, 2026-12-21):** the site is about the stock machine and its possible mods, never one
  owner's machine and its state. A reading from a stock machine is cited as a `measured` source; serial numbers,
  board IDs, condition and live readings stay out. The validator rejects a `units/` folder.
- **File:** name, kind (firmware/source/hardware/docs/profile/cad/manual), sha256, size, licence, origin URL,
  retrieved date, storage (repo/LFS/release asset/IA), mirrors.
- **Unit:** serial, board revision, firmware found, condition, photos, contributed by (handle or name, opt-in).

## 5. Site

**One repo, two halves (decided 2026-12-20).** Data (`brands/`, `schema/`, `mirrors/`) and UI (`ui/`) share a repo
so a contributor's issue → PR flow stays in one place, but the boundary is enforced: the export is checked against
the API contract on every PR, and the UI may only fetch `/api/v1/`. A UI in another repo works the same way, from
the published API. Splitting into two repos later costs nothing because of that boundary.

The UI below is the target; it is rebuilt on the API when the data is in place.

- **Static, on GitHub Pages** (originally planned in Astro; the framework is the UI's choice now). Pages are built from the API. Search is client-side, from `search.json`.
- **Pages:** home (featured, newest, "dead clouds" list), brands index, brand page (family, timeline from sourced
  years), machine page (prototype), compare (pick 2-4 machines; table built from the facts), timeline of all
  brands, files index, mods index, contribute guide, per-page history.
- **The look:** prototype = white, ink and one brand accent per brand page (Printrbot red), Space Grotesk + Inter,
  a big drawing or the CAD preview in the hero, confidence marks on every fact. Both themes, phone-first.
- **3D:** `model/*.sc` → CI renders `preview.png` (+ a small GLB/STEP export, if SolidCraft can do it headless) for an
  inline viewer. The "Open in SolidCraft" button links to the SolidCraft viewer with the model URL. Answered by
  solidcraft (2026-12-20): open link `https://docs.solidcraft.io/app/?open=<encoded https URL>`, embed
  `…/app/?embed&open=<url>` (lazy-load it). Headless: `solidcraft-cli snapshot --in m.sc --out preview.png` and
  `solidcraft-cli run --in m.sc --out m.step` (no GLB; a 3MF of a whole printer is about 90 MB, so none). CI pins solidcraft-cli 0.69.1 by sha256.

## 6. Big files and mirrors

GitHub repos hit limits at about 1 GB soft, 5 GB hard, and 100 MB per file. GitHub Pages does not serve LFS.
- **Small files** (< 20 MB: configs, docs, small firmware) go in the repo. SolidCraft models may be up to 50 MB.
- **Large files** go as **GitHub Release assets** (2 GB per file), with a second copy on the **Internet Archive**.
  Each file's `files.yaml` lists every place it lives, plus its sha256. CI verifies the checksums.
- **Whole-site mirrors (LulzBot, RailCore docs):** the bytes live on our own storage plus Internet Archive items.
  The repo holds only the manifest (path, size, sha256, date) and the curated subset each machine page links to.

## 7. LulzBot (Ray: "is there a backup of the LulzBot dev server?")

- **Both LulzBot servers are still up today** (checked 2026-12-20): `devel.lulzbot.com` (development files,
  folders `TAZ/`, `mini/`, `electronics/`, `extruders/`, `hot_ends/`, `software/` …) and `download.lulzbot.com`
  (released products: `TAZ/`, `Mini/`, `KITTAZ/`, `SideKick/`, `AO-100/`, `AO-101/`, `Prusa_Mendel/`, `Budaschnozzle/` …).
- **Licence:** devel's top-level `COPYING`: "all files in this archive are licensed under the GPLv3 and/or
  CC BY SA 4.0". So we may mirror it.
- **No complete public backup found.**
  - Forum users mirrored it in 2019 when the company nearly closed, and planned a torrent. A later forum post put
    the rsync sizes at about 101 GiB (lulzbot), 219 GiB (devel) and 8.5 GiB (ao).
  - Archive.org has single Thingiverse items and partial Wayback captures, but no full mirror.
  - The old `rsync.alephobjects.com` didn't answer today.
- **Plan:** a polite, resumable mirror of both servers with `wget --mirror` (rate-limited), then a manifest with
  checksums, a copy on our storage, and Internet Archive items.
  - Expect around 330 GB.
  - Stored on a dedicated 1 TB drive on the archive host (Ray, 2026-12-21); running since then.
  - Then a machine page for every LulzBot model: AO-100/101, TAZ 1-6, Workhorse, Pro, Mini 1/2, SideKick, KITTAZ.

## 8. Jeff's wooden printers

Jeff has many wooden printer models to contribute.
- He works through issues and PRs like everyone else, as CODEOWNER of `brands/*` for the wooden makers.
- Machines appear **stock** (his rule).
- Related, already in our archive: the wooden E3D BigBox (`jeottesen/e3d-big-box-manual-rebuild`, mirrored to
  Forgejo) and Ray's wooden BigBox bring-up. It's a likely first wooden page.

## 9. Licences and rules

- **Site data:** CC BY-SA 4.0. **Site code:** MIT. **Each archived file keeps its original licence,** stated per file.
- **Only archive what may be shared:** open hardware/software, or manufacturer downloads that are publicly offered.
  Anything else is listed as a source link, not re-hosted.
- **No personal data.** Units credit a handle only if the owner opts in. No home addresses, no full emails.
  Ray is "ray".
- **Takedown:** a `TAKEDOWN.md` process. Remove fast, keep the manifest entry marked removed.

## 10. First milestones

1. **Repo skeleton:** schema, validation, JSON API export, issue forms and bot, CI (data diff on PRs),
   Pages deploy. **Done 2026-12-20; on GitHub, public with Pages, 2026-12-21.**
2. **Printrbot brand + Simple Pro page.** All the data is in the 3d-printers repo, `printers/printrbot-simple-pro-2/`.
   Then the Play (Play #3 Extended is a variant: the official extended heated bed).
3. **LulzBot mirror:** running (see mirrors/lulzbot/README.md). Then LulzBot machine pages.
4. **RailCore brand page** linking railcore.org, plus a docs backup mirror. Coordinate with the RailCore session.
5. **Onboard Jeff:** a contributor guide and the first wooden printer through the full issue → PR → merge flow.
6. MakerBot, Creality, and Ray's other machines from Cobblr (stock data only).

## 11. Status and open decisions (2026-12-20)

- **Data in the repo:** Printrbot (brand + Simple Pro in full, more models in progress), MakerBot (14 machines),
  Creality (10 machines, 41-model family), LulzBot (in progress), RailCore stub.
- **Silent revisions** (a board changed mid-production without a new model name, e.g. Ender 3 Pro) are recorded
  as `disputed` with every board and its source for now. A first-class `revisions` list may replace that.
- **Waiting on Ray:** nothing.
