# LulzBot mirror plan

LulzBot (Aleph Objects, now FAME 3D) published every design file, firmware build and document for its printers on
two servers. Both were still up on 2026-12-20. PrinterDex plans a resumable,
checksummed mirror of both. This file is the plan in data terms.

Status: **complete** on 2026-12-23. Both servers in full: 366,991 files, 222 GB, every file checked against its
sha256 after the copy to our storage (a NAS). There is one copy; the Internet Archive items (step 6) are still to do.

## The two servers

| Server | What it is | Layout read on 2026-12-20 |
|---|---|---|
| https://download.lulzbot.com/ | Released products: per-model folders with manuals, quick start guides, production docs, source files | 17 top-level entries |
| https://devel.lulzbot.com/ | Development files: CAD, electronics, test files, press kits, software | 35 top-level entries |

Both also answered over rsync in 2019 (`rsync://rsync.alephobjects.com/lulzbot`, `/devel`, `/ao`; see sizes below).
Whether the rsync endpoint is still open has not been checked.

### download.lulzbot.com, top level

`3D_Models/`, `AO-100/`, `AO-101/`, `Budaschnozzle/`, `KITTAZ/`, `Mini/`, `Prusa_Mendel/`, `README`, `SideKick/`,
`Software/`, `TAZ/`, `Tool_Kit_Files/`, `favicon.ico`, `filament/`, `merchandise/`, `print-profiles/`, `retail_parts/`.

Its `README` reads: "This is the LulzBot archive. Also available via rsync at: rsync://rsync.alephobjects.com/lulzbot/".

Per-model folders seen one level down (these are what the machine pages cite):

- `TAZ/`: `1.0`, `2.0`, `2.1`, `3.0`, `3.1`, `4.0`, `5.0`, `5.0.1`, `5.0_0.5noz`, `6.0`, `6.01`, `6.02`, `6.03`,
  `TAZ_Pro`, `TAZ_Pro_S`, `TAZ_Pro_XT`, `TAZ_WE` (the Workhorse), `accessories`, `photos`.
- `Mini/`: `1.0` to `1.04`, `2.0.0` to `2.0.7`, `accessories`.
- `SideKick/`: `Documents` (user guide, 289 and 747 brochures, unpacking instructions).
- `AO-100/`, `AO-101/`, `KITTAZ/`: `documentation`, `hardware` or `production_docs`, `software`, `photos`.

### devel.lulzbot.com, top level

`3d_models/`, `AO-101/`, `Budaschnozzle/`, `COPYING`, `HOLP/`, `TAZ/`, `Test-Files/`, `beaglebone/`,
`bed_surfaces/`, `best_practices/`, `bq_ciclop/`, `case_studies/`, `debian/`, `electronics/`, `extruders/`,
`favicon.ico`, `filament/`, `graphics/`, `hot_ends/`, `mini/`, `pcduino/`, `photos/`, `press/`, `print-profiles/`,
`retail_parts/`, `software/`, `spool/`, `stepper_motors/`, `test_documents/`, `tmp/`, `video/`, `vr/`,
`wiper_pads/`.

## Licence

The top-level `COPYING` on the development server (https://devel.lulzbot.com/COPYING, last modified 2014-09-26)
reads, in full:

> Unless otherwise noted, all files in this archive are licensed under the GPLv3
> and/or CC BY SA 4.0.

The Mini 2, TAZ Workhorse and TAZ Pro release folders on the download server carry their own `COPYING`,
`LICENSE-GPL` and `LICENSE-CC` files. "Unless otherwise noted" means individual files may carry other terms, so
the manifest keeps each file's path and a per-folder note where one is found.

## Sizes in 2019

Forum thread "LulzBot Reboot?" (https://forum.lulzbot.com/t/lulzbot-reboot/6968), post 11
(https://forum.lulzbot.com/t/lulzbot-reboot/6968/11, 2019-10-30): directory sizes excluding file system overhead
were **101 GiB** for `lulzbot` (download), **219 GiB** for `devel` and **8.5 GiB** for `ao`, plus 48 GiB in 212
Phabricator git repositories. Post 15 (2019-11-03) reports `du -hs` of 102 GB, 220 GB and 8.5 GB for the same three
and 13 GB for `ohai.lulzbot.com`. These are individual users' figures from that month, not a published total.
Together `lulzbot` and `devel` come to roughly 320 GiB, which is the "about 330 GB" in the brand file.

The thread's posters mention private backups; no public complete mirror was found.

## Plan

One command does all of it, resumably: `MIRROR_ROOT=<storage> tools/mirror-lulzbot.sh`. For each server it:

1. **Lists** the server (index pages only, one request every 0.7 s) into its manifest, status `listed`, with
   `tools/list-remote.mjs`. This gives the exact file count and size.
2. **Fetches** every listed file with `tools/fetch-listed.mjs`: one file at a time, capped at 10 MB/s, a short pause
   between files, partial files resumed with HTTP Range, files already present skipped, failures retried and then
   logged to `<dest>/.fetch-errors.tsv`. At 10 MB/s, 330 GB takes about 10 hours.
3. **Hashes** with `tools/manifest.mjs`, which fills in `sha256` and `retrieved` and sets `ok`. Many folders also
   carry LulzBot's own `SHA1SUM` files; those get checked against the bytes too.

Then:

4. **Stores duplicates once** with `tools/dedupe-mirror.mjs`: files with the same bytes, on either server, become hard
   links to one copy, after a byte-by-byte comparison. Every path stays. About 51 of the first server's 85 GB are
   duplicates. The manifest keeps each file's own server date. Copy the mirror with `rsync -H` or it grows back.
5. **Re-run** monthly; the manifest diff shows what changed upstream.
6. **Internet Archive:** one item per top-level folder, URLs recorded here. Bytes live on our storage and IA; only
   the manifests live in this repo.

The old rsync endpoint (`rsync.alephobjects.com`) did not answer on 2026-12-20 or 2026-12-21, so this uses HTTP.
The first run took from 2026-12-21 to 2026-12-23. For a refresh, `MIRROR_ROOT` must be the storage that already
holds the archive: files that aren't there are downloaded again.

## Manifest format

One tab-separated file per server, compressed: `mirrors/lulzbot/manifest-download.lulzbot.com.tsv.xz` and
`mirrors/lulzbot/manifest-devel.lulzbot.com.tsv.xz` (`xz -dk` unpacks; the plain files are git-ignored). UTF-8, LF line endings, a header line, one line per file,
sorted by `path`. Written by `tools/list-remote.mjs` and `tools/manifest.mjs`.

| Column | Meaning |
|---|---|
| `path` | Path from the server root with no leading slash, percent-decoded |
| `size` | Size in bytes. From the index page while `listed` (rounded, e.g. "232K"), exact once fetched |
| `sha256` | Lowercase hex SHA-256 of the bytes, empty until fetched |
| `retrieved` | ISO date (`YYYY-MM-DD`) the bytes were fetched, empty until fetched |
| `status` | `listed`, `ok`, `changed`, `missing` or `removed` |
| `mtime` | The local copy's modification time (Unix seconds), so re-runs hash only new or changed files |

Status meanings: `listed` is seen in a listing but not fetched; `ok` is fetched and hashed; `changed` is a fetched
file whose bytes differ from our earlier copy; `missing` is gone from the server (our copy is kept); `removed` is
taken down on request (see `TAKEDOWN.md`; the row and its sha256 stay).
